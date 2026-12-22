// Mel OS runtime config.
// Leave supabaseUrl empty to run in LOCAL DEMO MODE (data stays in this browser only).
// To go live: paste your Supabase project URL and anon (public) key. The anon key is
// safe in front-end code because every table is protected by Row Level Security.
// NEVER put service-role keys, AI keys or iCloud passwords here — those live in
// Supabase Edge Function secrets only.
window.MELOS_CONFIG = {
  supabaseUrl: 'https://curkiojevcmkddguunwh.supabase.co',
  supabaseAnonKey: 'sb_publishable_x7v3Prodi2RcoRrS_LZYcQ_jjiJCWvd',
};
