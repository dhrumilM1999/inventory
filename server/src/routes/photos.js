// Order photos (optional feature): reference design + final product.
// Files live in the private "order-photos" bucket; the app only gets
// short-lived signed URLs.
const express = require("express");
const crypto = require("crypto");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const { logActivity } = require("../lib/activity");

const BUCKET = "order-photos";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PER_ORDER = 12;
const URL_SECONDS = 60 * 60;
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const KIND_LABEL = { reference: "reference photo", final: "final product photo" };

const router = express.Router({ mergeParams: true });

async function ownedOrder(userId, orderId) {
  const { data, error } = await db.from("orders").select("id, product_name")
    .eq("id", orderId).eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Order not found.");
  return data;
}

async function photoPaths(userId, orderId) {
  const { data, error } = await db.from("order_photos").select("path")
    .eq("order_id", orderId).eq("user_id", userId);
  if (error) return [];
  return data.map(p => p.path);
}

// Best effort: a leftover file must never fail the request.
async function removeFiles(paths) {
  if (!paths.length) return;
  const { error } = await db.storage.from(BUCKET).remove(paths);
  if (error) console.error("Photo file delete failed:", error.message);
}

async function listPhotos(userId, orderId) {
  const { data, error } = await db.from("order_photos").select("id, kind, path, created_at")
    .eq("order_id", orderId).eq("user_id", userId).order("created_at");
  check(error);
  if (!data.length) return [];
  const { data: signed, error: signError } = await db.storage.from(BUCKET)
    .createSignedUrls(data.map(p => p.path), URL_SECONDS);
  if (signError) throw Object.assign(new HttpError(500, "Could not load photos."), { cause: signError });
  const urls = new Map(signed.map(s => [s.path, s.signedUrl]));
  return data.map(({ path, ...photo }) => ({ ...photo, url: urls.get(path) || null }));
}

router.get("/", asyncRoute(async (req, res) => {
  await ownedOrder(req.user.id, req.params.orderId);
  res.json(await listPhotos(req.user.id, req.params.orderId));
}));

// Body: { kind: "reference" | "final", image: "data:image/jpeg;base64,..." }
router.post("/", asyncRoute(async (req, res) => {
  const order = await ownedOrder(req.user.id, req.params.orderId);
  const kind = req.body.kind === "final" ? "final" : "reference";
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s.exec(String(req.body.image || ""));
  if (!match) throw new HttpError(400, "Send a JPG, PNG or WebP image.");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length) throw new HttpError(400, "The image is empty.");
  if (bytes.length > MAX_BYTES) throw new HttpError(400, "Photo is too large (max 5 MB).");

  const { count, error: countError } = await db.from("order_photos")
    .select("id", { count: "exact", head: true }).eq("order_id", order.id).eq("user_id", req.user.id);
  check(countError);
  if (count >= MAX_PER_ORDER) throw new HttpError(400, `An order can have up to ${MAX_PER_ORDER} photos.`);

  const path = `${req.user.id}/${order.id}/${crypto.randomUUID()}.${TYPES[match[1]]}`;
  const { error: uploadError } = await db.storage.from(BUCKET)
    .upload(path, bytes, { contentType: match[1], upsert: false });
  if (uploadError) throw Object.assign(new HttpError(500, "Could not save the photo."), { cause: uploadError });

  const { data, error } = await db.from("order_photos")
    .insert({ user_id: req.user.id, order_id: order.id, kind, path }).select("id").single();
  if (error) { await removeFiles([path]); check(error); }

  await logActivity(req, {
    action: "create", entity: "order", entityId: order.id,
    summary: `Added ${KIND_LABEL[kind]} to order "${order.product_name}"`
  });
  res.status(201).json({ id: data.id, photos: await listPhotos(req.user.id, order.id) });
}));

router.delete("/:photoId", asyncRoute(async (req, res) => {
  const order = await ownedOrder(req.user.id, req.params.orderId);
  const { data: photo, error } = await db.from("order_photos").select("id, kind, path")
    .eq("id", req.params.photoId).eq("order_id", order.id).eq("user_id", req.user.id).maybeSingle();
  check(error);
  if (!photo) throw new HttpError(404, "Photo not found.");
  const { error: deleteError } = await db.from("order_photos").delete().eq("id", photo.id).eq("user_id", req.user.id);
  check(deleteError);
  await removeFiles([photo.path]);
  await logActivity(req, {
    action: "delete", entity: "order", entityId: order.id,
    summary: `Removed ${KIND_LABEL[photo.kind]} from order "${order.product_name}"`
  });
  res.json(await listPhotos(req.user.id, order.id));
}));

module.exports = { router, photoPaths, removeFiles };
