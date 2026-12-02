// Team (optional feature): each person keeps their own private data, and team
// members see each other's orders WITHOUT money — only product, dates, status,
// eBay account name and manufacturer (khata) name. Money columns are never read
// for other people's orders, so they can't leak through the API.
const crypto = require("crypto");
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const { logActivity } = require("../lib/activity");

const router = express.Router();

// The only order columns other team members ever get.
const SHARED_ORDER_COLUMNS =
  "id, user_id, order_date, ship_by_date, product_name, quantity, status, ebay_accounts(name), manufacturers(name)";
const MAX_ORDERS = 1000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const newCode = () => Array.from(crypto.randomBytes(8), b => CODE_CHARS[b % CODE_CHARS.length]).join("");

const cleanName = (value, what, max) => {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) throw new HttpError(400, `Enter ${what}.`);
  if (name.length > max) throw new HttpError(400, `${what[0].toUpperCase()}${what.slice(1)} can be at most ${max} letters.`);
  return name;
};

async function myMembership(userId) {
  const { data, error } = await db.from("team_members")
    .select("team_id, display_name, share_orders, teams(id, name, owner_id, invite_code)")
    .eq("user_id", userId).maybeSingle();
  check(error);
  return data;
}

async function requireTeam(userId) {
  const me = await myMembership(userId);
  if (!me) throw new HttpError(404, "You are not in a team.");
  return me;
}

async function teamView(userId) {
  const me = await myMembership(userId);
  if (!me) return { team: null };
  const { data: members, error } = await db.from("team_members")
    .select("user_id, display_name, share_orders, joined_at").eq("team_id", me.team_id).order("joined_at");
  check(error);
  const team = me.teams;
  return {
    team: { id: team.id, name: team.name, invite_code: team.invite_code, is_owner: team.owner_id === userId },
    me: { display_name: me.display_name, share_orders: me.share_orders },
    members: members.map(m => ({ ...m, is_owner: m.user_id === team.owner_id, is_me: m.user_id === userId }))
  };
}

router.get("/", asyncRoute(async (req, res) => {
  res.json(await teamView(req.user.id));
}));

// Create a team; you become its owner and first member.
router.post("/", asyncRoute(async (req, res) => {
  const name = cleanName(req.body.name, "a team name", 60);
  const displayName = cleanName(req.body.display_name, "your name", 40);
  if (await myMembership(req.user.id)) throw new HttpError(409, "You are already in a team. Leave it first.");
  const { data: team, error } = await db.from("teams")
    .insert({ name, owner_id: req.user.id, invite_code: newCode() }).select("id").single();
  check(error);
  const joined = await db.from("team_members").insert({ team_id: team.id, user_id: req.user.id, display_name: displayName });
  if (joined.error) {
    await db.from("teams").delete().eq("id", team.id);
    if (joined.error.code === "23505") throw new HttpError(409, "You are already in a team. Leave it first.");
    check(joined.error);
  }
  await logActivity(req, { action: "create", entity: "team", entityId: team.id, summary: `Created team "${name}"` });
  res.status(201).json(await teamView(req.user.id));
}));

router.post("/join", asyncRoute(async (req, res) => {
  const code = String(req.body.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const displayName = cleanName(req.body.display_name, "your name", 40);
  if (code.length !== 8) throw new HttpError(400, "The invite code has 8 letters and numbers.");
  if (await myMembership(req.user.id)) throw new HttpError(409, "You are already in a team. Leave it first.");
  const { data: team, error } = await db.from("teams").select("id, name").eq("invite_code", code).maybeSingle();
  check(error);
  if (!team) throw new HttpError(404, "No team has this invite code. Check it with the team owner.");
  const joined = await db.from("team_members").insert({ team_id: team.id, user_id: req.user.id, display_name: displayName });
  if (joined.error?.code === "23505") throw new HttpError(409, "You are already in a team. Leave it first.");
  check(joined.error);
  await logActivity(req, { action: "create", entity: "team", entityId: team.id, summary: `Joined team "${team.name}" as ${displayName}` });
  res.status(201).json(await teamView(req.user.id));
}));

// Your own name in the team and whether your orders are shared.
router.put("/me", asyncRoute(async (req, res) => {
  const me = await requireTeam(req.user.id);
  const update = {};
  if ("display_name" in req.body) update.display_name = cleanName(req.body.display_name, "your name", 40);
  if ("share_orders" in req.body) update.share_orders = req.body.share_orders === true;
  if (!Object.keys(update).length) throw new HttpError(400, "Nothing to change.");
  const { error } = await db.from("team_members").update(update).eq("user_id", req.user.id);
  check(error);
  if ("share_orders" in update && update.share_orders !== me.share_orders) {
    await logActivity(req, { action: "update", entity: "team", entityId: me.team_id,
      summary: `${update.share_orders ? "Started" : "Stopped"} sharing orders with team "${me.teams.name}"` });
  }
  res.json(await teamView(req.user.id));
}));

// Owner: rename the team or make a new invite code (the old one stops working).
router.put("/", asyncRoute(async (req, res) => {
  const me = await requireTeam(req.user.id);
  if (me.teams.owner_id !== req.user.id) throw new HttpError(403, "Only the team owner can do this.");
  const update = {};
  if ("name" in req.body) update.name = cleanName(req.body.name, "a team name", 60);
  if (req.body.new_code === true) update.invite_code = newCode();
  if (!Object.keys(update).length) throw new HttpError(400, "Nothing to change.");
  const { error } = await db.from("teams").update(update).eq("id", me.team_id);
  check(error);
  res.json(await teamView(req.user.id));
}));

// Owner: remove someone from the team.
router.delete("/members/:userId", asyncRoute(async (req, res) => {
  const me = await requireTeam(req.user.id);
  if (me.teams.owner_id !== req.user.id) throw new HttpError(403, "Only the team owner can remove people.");
  if (req.params.userId === req.user.id) throw new HttpError(400, "Use Leave team to leave.");
  const { data: removed, error } = await db.from("team_members").delete()
    .eq("team_id", me.team_id).eq("user_id", req.params.userId).select("display_name").maybeSingle();
  check(error);
  if (!removed) throw new HttpError(404, "This person is not in your team.");
  await logActivity(req, { action: "delete", entity: "team", entityId: me.team_id, summary: `Removed ${removed.display_name} from team "${me.teams.name}"` });
  res.json(await teamView(req.user.id));
}));

// Leave the team. If the owner leaves, the team is deleted for everyone.
router.post("/leave", asyncRoute(async (req, res) => {
  const me = await requireTeam(req.user.id);
  const isOwner = me.teams.owner_id === req.user.id;
  const result = isOwner
    ? await db.from("teams").delete().eq("id", me.team_id).eq("owner_id", req.user.id)
    : await db.from("team_members").delete().eq("user_id", req.user.id);
  check(result.error);
  await logActivity(req, { action: "delete", entity: "team", entityId: me.team_id,
    summary: isOwner ? `Deleted team "${me.teams.name}"` : `Left team "${me.teams.name}"` });
  res.json({ team: null });
}));

// Orders of everyone in the team who shares (and always your own), without money.
router.get("/orders", asyncRoute(async (req, res) => {
  const me = await requireTeam(req.user.id);
  const { data: members, error } = await db.from("team_members")
    .select("user_id, display_name, share_orders").eq("team_id", me.team_id);
  check(error);
  const visible = members.filter(m => m.share_orders || m.user_id === req.user.id);
  const names = Object.fromEntries(visible.map(m => [m.user_id, m.user_id === req.user.id ? `${m.display_name} (you)` : m.display_name]));

  let query = db.from("orders").select(SHARED_ORDER_COLUMNS)
    .in("user_id", visible.map(m => m.user_id))
    .order("order_date", { ascending: false }).order("created_at", { ascending: false })
    .limit(MAX_ORDERS);
  if (/^\d{4}$/.test(req.query.year || "")) {
    query = query.gte("order_date", `${req.query.year}-01-01`).lte("order_date", `${req.query.year}-12-31`);
  }
  const result = await query;
  check(result.error);

  const orders = result.data.map(o => ({
    id: o.id,
    person: names[o.user_id],
    is_mine: o.user_id === req.user.id,
    order_date: o.order_date,
    ship_by_date: o.ship_by_date,
    product_name: o.product_name,
    quantity: o.quantity,
    status: o.status,
    account: o.ebay_accounts?.name || "—",
    khata: o.manufacturers?.name || "Not assigned"
  }));
  res.json({
    orders,
    truncated: orders.length === MAX_ORDERS,
    hidden_people: members.length - visible.length
  });
}));

module.exports = router;
