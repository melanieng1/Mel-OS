-- Mel OS · Dec 2026 revisions.
-- routines: saved machine routines (Stairmaster, elliptical…): a list of intervals (minutes, level, note) × repeat.
-- workouts.activity: what you did that day (walk, stairmaster, treadmill, elliptical…), shown as an icon in history.
-- workouts.routine_id: the routine a workout was logged from.
-- wishlist_items.image_pos: where the photo sits in its card ({ x, y, zoom }).
-- places.photo_credit: who took a photo found automatically (e.g. "Wikimedia Commons · Jane Doe · CC BY-SA 4.0").
-- journal_entries.sticker / weather: the mood sticker picked on the ring (e.g. happy-03) and the day's weather (a Lucide icon name).

create table if not exists public.routines (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  activity    text,
  intervals   jsonb not null default '[]'::jsonb, -- [{ minutes, level, note }]
  "repeat"    int not null default 1 check ("repeat" between 1 and 50),
  notes       text,
  favourite   boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.workouts       add column if not exists activity   text;
alter table public.workouts       add column if not exists routine_id text;
alter table public.wishlist_items add column if not exists image_pos  jsonb;
alter table public.places         add column if not exists photo_credit jsonb; -- { src, page, source, by, license, link }
alter table public.journal_entries add column if not exists sticker  text;
alter table public.journal_entries add column if not exists weather  text;

do $$
begin
  execute 'drop trigger if exists set_updated_at on public.routines';
  execute 'create trigger set_updated_at before update on public.routines for each row execute function public.set_updated_at()';
  execute 'create index if not exists routines_user_id_idx on public.routines (user_id)';
  execute 'alter table public.routines enable row level security';
  execute 'drop policy if exists "own rows: select" on public.routines';
  execute 'drop policy if exists "own rows: insert" on public.routines';
  execute 'drop policy if exists "own rows: update" on public.routines';
  execute 'drop policy if exists "own rows: delete" on public.routines';
  execute 'create policy "own rows: select" on public.routines for select to authenticated using (user_id = (select auth.uid()))';
  execute 'create policy "own rows: insert" on public.routines for insert to authenticated with check (user_id = (select auth.uid()))';
  execute 'create policy "own rows: update" on public.routines for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))';
  execute 'create policy "own rows: delete" on public.routines for delete to authenticated using (user_id = (select auth.uid()))';
end
$$;
