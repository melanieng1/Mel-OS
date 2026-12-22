// Auth helpers: service-role client, user JWT check, shared-token check.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically inside Edge Functions.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

let admin: SupabaseClient | null = null;

/** Service-role client. Bypasses RLS, so every query MUST filter by user_id. */
export function adminClient(): SupabaseClient {
  if (admin) return admin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** Return the signed-in user for the request's Bearer JWT, or null. */
export async function getUser(req: Request): Promise<User | null> {
  const header = req.headers.get('Authorization') || '';
  const jwt = header.replace(/^Bearer\s+/i, '').trim();
  if (!jwt || jwt.split('.').length !== 3) return null;
  try {
    const { data, error } = await adminClient().auth.getUser(jwt);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

/** Constant-time string comparison (does not leak where the strings differ). */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** True when header x-melos-token matches the secret named envName (which must be set and 16+ chars). */
export function checkToken(req: Request, envName: string): boolean {
  const expected = Deno.env.get(envName) || '';
  if (expected.length < 16) return false;
  const got = req.headers.get('x-melos-token') || '';
  return safeEqual(got, expected);
}

/** The single owner's user id (secret OWNER_USER_ID). */
export function ownerId(): string | null {
  const id = (Deno.env.get('OWNER_USER_ID') || '').trim();
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
