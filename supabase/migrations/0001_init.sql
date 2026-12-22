-- Mel OS: initial schema.
-- Mirrors js/schema.js exactly (one table per SCHEMA entry). Type mapping:
--   text → text, int → integer, num → double precision, bool → boolean,
--   date → date, ts → timestamptz, text[] → text[], json → jsonb
-- Every table also has: id (text, uuid by default; the app may send its own id),
-- user_id (defaults to the signed-in user), created_at, updated_at (bumped by trigger).
-- Row Level Security is enabled on every table: a user can only see and change rows
-- where user_id = auth.uid(). Edge Functions that use the service role always filter
-- by user_id explicitly.
--
-- Safe to re-run: tables use "if not exists", policies/triggers are dropped and recreated.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.thoughts (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "text"      text,
  "type"      text,
  title       text,
  tags        text[] default '{}',
  due_date    date,
  status      text default 'inbox',
  confidence  double precision,
  linked_ids  text[] default '{}',
  source      text,
  source_url  text,
  person_ids  text[] default '{}',
  routed_table text,
  routed_id   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.todos (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text,
  notes       text,
  due_date    date,
  priority    integer,
  bucket      text,
  done        boolean default false,
  done_at     timestamptz,
  project_id  text,
  thought_id  text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  event_id    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.projects (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text,
  emoji       text,
  status      text,
  description text,
  next_step   text,
  progress    integer,
  steps       jsonb,
  last_touched_at timestamptz,
  goal_id     text,
  source      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.people (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text,
  birthday    date,
  how_met     text,
  tags        text[] default '{}',
  notes       text,
  last_caught_up date,
  gift_ideas  jsonb,
  reminders   jsonb,
  avatar_url  text,
  circle      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.person_notes (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  person_id   text,
  "date"      date,
  "text"      text,
  source      text,
  source_id   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.calendars (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "key"       text,
  name        text,
  color       text,
  caldav_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.events (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text,
  "start"     timestamptz,
  "end"       timestamptz,
  all_day     boolean default false,
  calendar    text,
  location    text,
  notes       text,
  url         text,
  invitees    text[] default '{}',
  alert_minutes integer,
  "repeat"    text,
  travel_minutes integer,
  todo_id     text,
  caldav_uid  text,
  caldav_href text,
  etag        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.year_visions (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "year"      integer,
  sentence    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.goals (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "year"      integer,
  area        text,
  title       text,
  progress    integer,
  target      text,
  milestones  jsonb,
  linked_habit_ids text[] default '{}',
  emoji       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.habits (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "year"      integer,
  name        text,
  emoji       text,
  "type"      text,
  target      double precision,
  unit        text,
  time_target text,
  compare     text,
  auto_source text,
  sort        integer,
  archived    boolean default false,
  cadence     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.habit_logs (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id    text,
  "date"      date,
  "value"     double precision,
  done        boolean,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.journal_entries (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "date"      date,
  mood        text,
  energy      integer,
  tags        text[] default '{}',
  "text"      text,
  photos      text[] default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.health_daily (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "date"      date,
  sleep_minutes integer,
  bedtime     text,
  wake_time   text,
  sleep_deep  integer,
  sleep_core  integer,
  sleep_rem   integer,
  steps       integer,
  resting_hr  integer,
  hr_samples  jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.expenses (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "date"      date,
  name        text,
  location    text,
  category    text,
  amount      double precision,
  card        text,
  notes       text,
  tax_deductible boolean default false,
  receipt_url text,
  trip_id     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text,
  amount      double precision,
  cadence     text,
  next_date   date,
  card        text,
  category    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.tax_items (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "year"      integer,
  kind        text,
  label       text,
  amount      double precision,
  room        double precision,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.wishlist_items (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text,
  image_url   text,
  link        text,
  category    text,
  subcategory text,
  brand       text,
  status      text,
  source      text,
  price       double precision,
  priority    integer,
  where_to_buy text,
  for_person_id text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.places (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text,
  category    text,
  country     text,
  region      text,
  city        text,
  lat         double precision,
  lng         double precision,
  status      text,
  score       double precision,
  sentiment   text,
  "rank"      integer,
  would_go_back boolean,
  notes       text,
  tips        text,
  price_level text,
  tags        text[] default '{}',
  source      text,
  source_url  text,
  photos      text[] default '{}',
  trip_id     text,
  with_whom   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.visits (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  place_id    text,
  "date"      date,
  "time"      text,
  notes       text,
  trip_id     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.trips (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text,
  start_date  date,
  end_date    date,
  cities      text[] default '{}',
  companions  text,
  lessons     text,
  cover_url   text,
  share_token text,
  share_enabled boolean default false,
  share_options jsonb default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.recipes (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text,
  source      text,
  source_url  text,
  image_url   text,
  minutes     integer,
  tags        text[] default '{}',
  ingredients text[] default '{}',
  steps       text[] default '{}',
  tried       integer,
  notes       text,
  planned_for date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.learning_items (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text,
  title       text,
  body        text,
  url         text,
  tags        text[] default '{}',
  progress    integer,
  total       integer,
  next_step   text,
  status      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.settings (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "key"       text,
  "value"     jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at trigger + Row Level Security on every table
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['thoughts','todos','projects','people','person_notes','calendars','events','year_visions','goals','habits','habit_logs','journal_entries','health_daily','expenses','subscriptions','tax_items','wishlist_items','places','visits','trips','recipes','learning_items','settings']
  loop
    -- updated_at
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);

    -- user_id lookups
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user_id_idx', t);

    -- RLS: owner-only access
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows: select" on public.%I', t);
    execute format('drop policy if exists "own rows: insert" on public.%I', t);
    execute format('drop policy if exists "own rows: update" on public.%I', t);
    execute format('drop policy if exists "own rows: delete" on public.%I', t);
    execute format('create policy "own rows: select" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Useful indexes
-- ---------------------------------------------------------------------------

-- One log per habit per day (Edge Function health-ingest upserts on this).
create unique index if not exists habit_logs_user_habit_date_key on public.habit_logs (user_id, habit_id, "date");
-- One health row per day (health-ingest upserts on this).
create unique index if not exists health_daily_user_date_key on public.health_daily (user_id, "date");
-- One value per setting key (db.setSetting / caldav-sync).
create unique index if not exists settings_user_key_key on public.settings (user_id, "key");
-- Share links are looked up by token (trip-share). NULLs are allowed many times.
create unique index if not exists trips_share_token_key on public.trips (share_token);

create index if not exists journal_entries_user_date_idx on public.journal_entries (user_id, "date");
create index if not exists events_user_start_idx on public.events (user_id, "start");
create index if not exists events_user_caldav_uid_idx on public.events (user_id, caldav_uid);
create index if not exists expenses_user_date_idx on public.expenses (user_id, "date");
create index if not exists thoughts_user_status_idx on public.thoughts (user_id, status);
create index if not exists thoughts_user_created_idx on public.thoughts (user_id, created_at);
create index if not exists todos_user_done_idx on public.todos (user_id, done);
create index if not exists person_notes_user_person_idx on public.person_notes (user_id, person_id);
create index if not exists habits_user_year_idx on public.habits (user_id, "year");
create index if not exists goals_user_year_idx on public.goals (user_id, "year");
create index if not exists places_user_status_idx on public.places (user_id, status);
create index if not exists visits_user_trip_idx on public.visits (user_id, trip_id);
create index if not exists visits_user_place_idx on public.visits (user_id, place_id);
create index if not exists calendars_user_key_idx on public.calendars (user_id, "key");

-- ---------------------------------------------------------------------------
-- Storage: private bucket for receipts and photos.
-- Files must live under a folder named after the user's id:
--   receipts/<auth.uid()>/2026/receipt-123.jpg
-- Read them with signed URLs (supabase.storage.from('receipts').createSignedUrl).
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/*', 'application/pdf'])
on conflict (id) do update set public = false;

drop policy if exists "receipts: read own" on storage.objects;
drop policy if exists "receipts: upload own" on storage.objects;
drop policy if exists "receipts: update own" on storage.objects;
drop policy if exists "receipts: delete own" on storage.objects;

create policy "receipts: read own" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "receipts: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "receipts: update own" on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "receipts: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Columns added after first release (safe to re-run on an existing project).
alter table public.events add column if not exists url text;
alter table public.events add column if not exists invitees text[] default '{}';
alter table public.events add column if not exists alert_minutes integer;
alter table public.events add column if not exists "repeat" text;
alter table public.events add column if not exists travel_minutes integer;
