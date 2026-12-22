-- Mel OS · Cycle tracking (build order step 3).
-- Cycle data is the most sensitive data in the app: owner-only RLS like every other table,
-- never sent to the AI Edge Function, and hidden from Home unless the owner adds the widget.

create table if not exists public.cycle_periods (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  start_date  date not null,
  end_date    date,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.cycle_days (
  id          text primary key default gen_random_uuid()::text,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  "date"      date not null,
  flow        text check (flow is null or flow in ('spotting','light','medium','heavy')),
  symptoms    text[] default '{}',
  mood        text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['cycle_periods','cycle_days']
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

-- One log per day (the Cycle page upserts on this).
create unique index if not exists cycle_days_user_date_key on public.cycle_days (user_id, "date");
create index if not exists cycle_periods_user_start_idx on public.cycle_periods (user_id, start_date);
