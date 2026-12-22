// Capture sheet for the phone's + button: the shared capture box (type, or dictate with the mic) and Send.
import { html, icon, captureBox, wireCapture } from './ui.js';
import { captureThought, announceCapture } from './ai.js';

export function openCapture() {
  const ov = document.createElement('div');
  ov.className = 'overlay cap-sheet';
  ov.innerHTML = String(html`<div class="modal" role="dialog" aria-label="Capture">
    <div class="spread"><h3>Capture</h3><button type="button" class="btn btn-ghost icon-btn" data-x aria-label="Close">${icon.x(14)}</button></div>
    ${captureBox({ placeholder: 'Type, or tap the mic and talk…' })}
    <p class="tiny muted">The mic types what you say. Nothing is sent until you tap Send.</p>
  </div>`);
  document.body.appendChild(ov);
  let mic = null;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { mic?.stop(); document.removeEventListener('keydown', onKey); ov.remove(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) close(); });
  mic = wireCapture(ov.querySelector('[data-capture]'), async (text, source) => { close(); announceCapture(await captureThought(text, source)); });
  return { close };
}
