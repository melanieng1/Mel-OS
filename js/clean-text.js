// Clean up a spoken journal entry so it reads like writing: drop filler words ("um", "uh", "like", "you know"),
// repeated words and false starts, fix capitals and end punctuation. Works on the device (rules); with Supabase
// connected and AI clean-up turned on, the journal-clean Edge Function asks Gemini for a smoother rewrite.

// [pattern, replacement]: replacements keep any punctuation or lead word the pattern had to match.
const FILLERS = [
  [/\b(?:u+m+|u+h+m*|e+r+m*|hmm+|mm+|ah+)\b[,.]?\s*/gi, ''], // um, uh, erm, hmm
  [/(^|[.!?]\s+)(?:so,?\s+)?like,?\s+/gi, '$1'], // "Like, …" at the start of a sentence
  [/,\s*like\s*,/gi, ','], // ", like,"
  [/\b(and|so|but|just|then|it's|its|was|is|were|are)\s+like,?\s+(?=(?:so|really|totally|literally|super|the|a|an|i|we|it|you|she|he|they|this|that|my|[A-Z]))/g, '$1 '],
  [/\b(and|so|but|just|then|it's|its|was|is|were|are)\s+like,?\s+(?=(?:so|really|totally|literally|super|the|a|an|i|we|it|you|she|he|they|this|that|my)\b)/gi, '$1 '],
  [/\byou know,?\s+(?!(?:what|how|that|the|when|why|who|where|if)\b)/gi, ''],
  [/(^|[.!?]\s+)(?:i mean|basically|okay so|ok so|so yeah|anyway),?\s+/gi, '$1'],
  [/,?\s*(?:you know|i guess|or whatever|and stuff|kind of thing)(?=[.!?,]|$)/gi, ''],
];

export function cleanTranscript(text = '') {
  let s = String(text).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  for (let pass = 0; pass < 2; pass++) for (const [re, rep] of FILLERS) s = s.replace(re, rep);
  s = s.replace(/\b(\w+)(\s+\1\b)+/gi, '$1') // "I I went" → "I went"
    .replace(/\b(\w+ \w+)(\s+\1\b)+/gi, '$1') // "I was I was" → "I was"
    .replace(/[ \t]+([,.!?])/g, '$1').replace(/,\s*,/g, ',').replace(/([.!?])\s*,/g, '$1').replace(/^\s*,\s*/, '')
    .replace(/[ \t]{2,}/g, ' ').trim();
  s = s.replace(/\bi\b/g, 'I').replace(/\bi'(m|ve|ll|d)\b/gi, "I'$1");
  s = s.replace(/(^|[.!?]\s+|\n)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  s = s.split('\n').map((l) => (l.trim() && !/[.!?…:]$/.test(l.trim()) ? l.trim() + '.' : l.trim())).join('\n');
  return s;
}

/** cleanUp(db, text, { ai }) → { text, engine: 'ai' | 'rules' } */
export async function cleanUp(db, text, { ai = false } = {}) {
  if (ai && db?.mode === 'supabase') {
    try {
      const r = await db.fn('journal-clean', { text });
      if (r?.text) return { text: r.text, engine: r.engine || 'ai' };
    } catch { /* fall back to rules */ }
  }
  return { text: cleanTranscript(text), engine: 'rules' };
}
