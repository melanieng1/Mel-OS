// Mel OS · image helpers (builder d): read a picked photo, downscale to ≤ max px, return a JPEG data URL.
// pickPhoto / filePhoto also keep it: in Supabase Storage when connected (returns its 'receipts/…' path),
// or as the data URL in demo mode.
import { upload } from '../store.js';
export function fileToDataUrl(file, max = 800, quality = 0.84, { square = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Not an image'));
      img.onload = () => {
        // square: centre-crop to a square first (avatars)
        const side = Math.min(img.width, img.height);
        const sx = square ? (img.width - side) / 2 : 0; const sy = square ? (img.height - side) / 2 : 0;
        const sw = square ? side : img.width; const sh = square ? side : img.height;
        const k = Math.min(1, max / Math.max(sw, sh));
        const c = document.createElement('canvas');
        c.width = Math.round(sw * k); c.height = Math.round(sh * k);
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}
/** Open a file picker and resolve to a downscaled data URL (or null). */
export function pickImage(max = 800, opts = {}) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => { try { resolve(await fileToDataUrl(inp.files[0], max, 0.84, opts)); } catch { resolve(null); } };
    inp.click();
  });
}
/** Pick a photo, shrink it and keep it (Storage path or data URL). Null if cancelled. */
export async function pickPhoto(folder, max = 800, opts = {}) {
  const d = await pickImage(max, opts);
  return d ? upload(d, folder) : null;
}
/** Shrink a File and keep it. */
export async function filePhoto(file, folder, max = 800, opts = {}) {
  return upload(await fileToDataUrl(file, max, 0.84, opts), folder);
}
