// Global voice / text capture overlay (Figma 12c "Speak your ideas out loud").
import { html, orb, icon } from './ui.js';
import { captureThought, announceCapture } from './ai.js';

export function openVoice({ startListening = true } = {}) {
  const el = document.createElement('div');
  el.className = 'voice';
  el.innerHTML = String(html`
    <button class="btn close" data-close>${icon.x(12)} Close</button>
    <div class="center">
      ${orb('voice', Math.min(232, window.innerWidth * 0.6), 'listening')}
      <h2>Speak your ideas<br>out loud</h2>
      <p class="muted" data-status>I'll file it into the right place for you.</p>
      <p class="transcript" data-transcript></p>
    </div>
    <form class="write" data-form>
      <input name="text" placeholder="Write instead..." autocomplete="off">
      <button class="btn btn-ghost icon-btn" aria-label="Send">${icon.send(18)}</button>
    </form>`);
  document.body.appendChild(el);
  const $t = el.querySelector('[data-transcript]');
  const $s = el.querySelector('[data-status]');
  const $o = el.querySelector('.orb');
  let rec = null; let finalText = '';

  const close = () => { try { rec && rec.stop(); } catch {} el.remove(); };
  el.querySelector('[data-close]').onclick = close;

  const save = async (text, source) => {
    text = (text || '').trim();
    if (!text) return;
    $s.textContent = 'Filing it…';
    announceCapture(await captureThought(text, source));
    close();
  };
  el.querySelector('[data-form]').addEventListener('submit', (e) => { e.preventDefault(); save(e.target.text.value, 'text'); });

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $s.textContent = 'Voice isn’t supported in this browser — type instead.'; $o.classList.remove('listening'); el.querySelector('input').focus(); return { close }; }
  rec = new SR(); rec.lang = 'en-CA'; rec.interimResults = true; rec.continuous = false;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
    $t.textContent = finalText + interim;
  };
  rec.onerror = (e) => { $s.textContent = e.error === 'not-allowed' ? 'Microphone blocked — type instead.' : 'Didn’t catch that — tap the orb to try again.'; $o.classList.remove('listening'); };
  rec.onend = () => { $o.classList.remove('listening'); if (finalText.trim()) save(finalText, 'voice'); };
  $o.style.cursor = 'pointer';
  $o.onclick = () => { finalText = ''; $t.textContent = ''; $s.textContent = 'Listening…'; $o.classList.add('listening'); try { rec.start(); } catch {} };
  if (startListening) $o.onclick();
  return { close };
}
