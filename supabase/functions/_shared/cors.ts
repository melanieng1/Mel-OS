// CORS + JSON helpers shared by every Mel OS Edge Function.
// Set the secret ALLOWED_ORIGIN (e.g. https://<you>.github.io) to lock browser calls to your site.
// Requests from iOS Shortcuts and GitHub Actions are not browsers, so CORS does not affect them.

const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') || '*';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-melos-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};

/** Answer CORS preflight requests. Returns null for every other request. */
export function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  return null;
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

export function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

/** Parse a JSON body leniently: JSON, form-encoded or plain text. Never throws. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text().catch(() => '');
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    if (Array.isArray(v)) return { days: v };
    return { text: String(v) };
  } catch {
    const ct = req.headers.get('content-type') || '';
    if (ct.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw));
    return { text: raw };
  }
}
