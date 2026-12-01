// Order photos (optional feature): reference design + final product.
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Share2, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { ErrorBanner, useLoad, useSubmit } from "./ui";

const GROUPS = [
  { kind: "reference", title: "Reference / design", hint: "What the customer wants" },
  { kind: "final", title: "Final product", hint: "Photo of the finished piece" }
];

// Shrink big phone photos before upload: max 1600px, JPEG.
async function compress(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export const canShareFiles = () =>
  typeof navigator !== "undefined" && !!navigator.canShare &&
  navigator.canShare({ files: [new File([""], "x.jpg", { type: "image/jpeg" })] });

// Photos of one order, plus File copies ready for the share sheet.
// (Files are fetched ahead of time: sharing must start right on the tap.)
export function usePhotos(orderId, enabled) {
  const photos = useLoad(() => (enabled ? api.photos(orderId) : Promise.resolve([])), [orderId, enabled]);
  const [files, setFiles] = useState({});

  useEffect(() => {
    if (!photos.data?.length || !canShareFiles()) return;
    let alive = true;
    Promise.all(photos.data.map(async (p, i) => {
      try {
        const blob = await fetch(p.url).then(r => r.blob());
        return [p.id, new File([blob], `${p.kind}-${i + 1}.jpg`, { type: blob.type || "image/jpeg" })];
      } catch { return [p.id, null]; }
    })).then(entries => alive && setFiles(Object.fromEntries(entries)));
    return () => { alive = false; };
  }, [photos.data]);

  return { ...photos, files };
}

// Open the phone's share sheet (WhatsApp etc.) with these photos. Returns false if not possible.
export async function sharePhotos(list, files, text) {
  const ready = list.map(p => files[p.id]).filter(Boolean);
  if (!ready.length || !canShareFiles() || !navigator.canShare({ files: ready })) return false;
  try {
    await navigator.share({ files: ready, text });
  } catch (err) {
    if (err?.name !== "AbortError") return false;
  }
  return true;
}

export function OrderPhotos({ orderId, photos }) {
  const action = useSubmit();
  const [busyKind, setBusyKind] = useState(null);
  const inputs = useRef({});
  const list = photos.data || [];

  async function add(kind, fileList) {
    const chosen = [...(fileList || [])];
    if (!chosen.length) return;
    setBusyKind(kind);
    for (const file of chosen) {
      const result = await action.run(async () => api.addPhoto(orderId, { kind, image: await compress(file) }));
      if (!result) break;
      photos.setData(result.photos);
    }
    setBusyKind(null);
    if (inputs.current[kind]) inputs.current[kind].value = "";
  }

  async function remove(photo) {
    if (!window.confirm("Delete this photo?")) return;
    const result = await action.run(() => api.deletePhoto(orderId, photo.id));
    if (result) photos.setData(result);
  }

  async function share(photo) {
    const ok = await sharePhotos([photo], photos.files, "");
    if (!ok) window.open(photo.url, "_blank", "noopener");
  }

  return (
    <section className="photos">
      <h4 className="form-section">Photos</h4>
      <ErrorBanner error={photos.error || action.error} onRetry={photos.error ? photos.reload : undefined} />
      {GROUPS.map(group => {
        const items = list.filter(p => p.kind === group.kind);
        return (
          <div key={group.kind} className="photo-group">
            <p className="photo-group-title">{group.title} <span>{group.hint}</span></p>
            <div className="photo-grid">
              {items.map(p => (
                <figure key={p.id} className="photo-tile">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" aria-label="Open photo">
                    <img src={p.url} alt={group.title} loading="lazy" />
                  </a>
                  <div className="photo-actions">
                    <button type="button" onClick={() => share(p)} aria-label="Share photo"><Share2 size={14} /></button>
                    <button type="button" onClick={() => remove(p)} aria-label="Delete photo" disabled={action.busy}><Trash2 size={14} /></button>
                  </div>
                </figure>
              ))}
              <label className={`photo-add ${busyKind === group.kind ? "busy" : ""}`}>
                {busyKind === group.kind ? <Loader2 size={20} className="spin" /> : <ImagePlus size={20} />}
                <span>{busyKind === group.kind ? "Uploading…" : "Add"}</span>
                <input ref={el => { inputs.current[group.kind] = el; }} type="file" accept="image/*" multiple hidden
                  disabled={!!busyKind || photos.loading} onChange={e => add(group.kind, e.target.files)} />
              </label>
            </div>
          </div>
        );
      })}
    </section>
  );
}
