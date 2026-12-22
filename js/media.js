// Shows photos and receipts kept in Supabase Storage. Records store a path ('receipts/<user>/…'), which a browser
// can't load, so this swaps it for a short-lived signed link on every <img src>, <a href> and inline
// background-image as it appears on the page. Demo mode stores data URLs and needs none of this.
import { MODE, isStored, fileUrl } from './store.js';

const BG = /url\((['"]?)(receipts\/[^'")]+)\1\)/;
function fix(el) {
  if (!el || el.nodeType !== 1) return;
  if (el.tagName === 'IMG' || el.tagName === 'A') {
    const attr = el.tagName === 'IMG' ? 'src' : 'href';
    const ref = el.getAttribute(attr);
    if (isStored(ref)) {
      el.dataset.mediaRef = ref; el.removeAttribute(attr); // no request for the bare path
      fileUrl(ref).then((u) => { if (u && el.dataset.mediaRef === ref) el.setAttribute(attr, u); });
    }
  }
  const st = el.getAttribute('style');
  const m = st && st.includes('receipts/') && st.match(BG);
  if (m) {
    el.style.backgroundImage = 'none';
    fileUrl(m[2]).then((u) => { if (u) el.style.backgroundImage = `url("${u}")`; });
  }
}
const SEL = 'img[src^="receipts/"],a[href^="receipts/"],[style*="receipts/"]';
function scan(n) { fix(n); if (n.querySelectorAll) n.querySelectorAll(SEL).forEach(fix); }

/** Start watching the page (Supabase mode only). */
export function watchMedia(root = document.body) {
  if (MODE !== 'supabase') return;
  scan(root);
  new MutationObserver((list) => {
    for (const m of list) { if (m.type === 'attributes') fix(m.target); else m.addedNodes.forEach(scan); }
  }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'style'] });
}
