-- Mel OS · Workouts (build order step 4).
-- workouts: one row per session, logged by hand or sent by the Health shortcut (Apple Watch).
-- saved_workouts: library of workouts saved from Instagram / TikTok / YouTube or added by hand.

create table if not exists public.workouts (
  id           text primary key default gen_random_uuid()::text,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "date"       date not null,
  start_time   text,
  kind         text not null default 'other' check (kind in ('gym','home','run','class','other')),
  title        text,
  minutes      int check (minutes is null or minutes between 0 and 1440),
  distance_km  numeric,
  calories     int,
  avg_hr       int,
  effort       int check (effort is null or effort between 1 and 5),
  notes        text,
  source       text not null default 'manual',
  external_id  text,
  saved_id     text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.saved_workouts (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  url         text,
  source      text,
  image_url   text,
  kind        text,
  focus       text[] default '{}',
  minutes     int,
  favourite   boolean not null default false,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['workouts','saved_workouts']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user_id_idx', t);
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

create index if not exists workouts_user_date_idx on public.workouts (user_id, "date");
-- Apple Watch workouts are upserted on this key so re-sending a day never duplicates them.
-- Manual rows have external_id null; nulls never clash.
create unique index if not exists workouts_user_external_key on public.workouts (user_id, external_id);
