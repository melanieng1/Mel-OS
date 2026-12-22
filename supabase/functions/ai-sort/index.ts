// ai-sort: classify one Thought Dump entry.
// POST { text, today? } with the signed-in user's JWT (supabase.functions.invoke sends it).
// → { type, title, tags[], due_date, people[], confidence, engine: 'ai' | 'rules' }
import { errorJson, json, preflight } from '../_shared/cors.ts';
import { getUser } from '../_shared/auth.ts';
import { classify } from '../_shared/classify.ts';
import { isYmd, todayIn } from '../_shared/dates.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);

  // Verify the user before spending any LLM quota.
  const user = await getUser(req);
  if (!user) return errorJson('Unauthorized', 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return errorJson('Body must be JSON: {"text": "..."}', 400);
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return errorJson('text is required', 400);
  if (text.length > 10000) return errorJson('text is too long (10,000 characters max)', 413);

  // The browser knows the user's local date best; otherwise use MELOS_TIMEZONE.
  const today = isYmd(body?.today) ? (body.today as string) : todayIn();
  return json(await classify(text, today));
});
