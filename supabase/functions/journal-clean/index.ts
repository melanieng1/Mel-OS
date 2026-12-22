// journal-clean: rewrite a spoken journal entry so it reads like the owner wrote it.
// POST { text } with the signed-in user's JWT → { text, engine: 'ai' | 'rules' }
// Called only when the owner taps "Clean up" with AI clean-up turned on (it's off by default; the app
// otherwise cleans up on the device). Gemini free tier, key in GEMINI_API_KEY. Nothing is stored here.
import { errorJson, json, preflight } from '../_shared/cors.ts';
import { getUser } from '../_shared/auth.ts';

const SYSTEM = `You tidy up a voice-dictated personal journal entry.
Rewrite it so it reads as if the author typed it: remove filler words (um, uh, like, you know, I mean, sort of),
false starts and repeated words; add punctuation, capitals and paragraph breaks.
Keep the author's own words, voice, tense and first person. Do not add facts, feelings, advice, titles or summaries.
Do not shorten it beyond removing filler. Reply with the cleaned text only.`;

function rules(text: string): string {
  let s = ` ${text.replace(/\s+/g, ' ').trim()} `;
  s = s.replace(/\b(?:u+m+|u+h+m*|e+r+m*|hmm+|ah+)\b[,.]?\s*/gi, ' ').replace(/,\s*like\s*,/gi, ',')
    .replace(/\byou know,?\s+/gi, ' ').replace(/\b(\w+)(\s+\1\b)+/gi, '$1').replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim()
    .replace(/\bi\b/g, 'I').replace(/(^|[.!?]\s+)([a-z])/g, (_m, a, b) => a + b.toUpperCase());
  return s && !/[.!?…]$/.test(s) ? s + '.' : s;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);
  const user = await getUser(req);
  if (!user) return errorJson('Unauthorized', 401);
  let text = '';
  try { text = String((await req.json())?.text || '').trim(); } catch { /* below */ }
  if (!text) return errorJson('text is required', 400);
  if (text.length > 12000) return errorJson('text is too long (12,000 characters max)', 413);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (key) {
    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-flash-latest';
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const out = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('').trim();
        // Guard against a reply that drops most of the entry or adds a lot.
        if (out && out.length > text.length * 0.4 && out.length < text.length * 1.5 + 200) return json({ text: out, engine: 'ai' });
      } else await res.body?.cancel();
    } catch { /* rules below */ }
  }
  return json({ text: rules(text), engine: 'rules' });
});
