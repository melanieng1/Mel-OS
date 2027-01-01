-- Checklist routines use ordinary habits and habit_logs, retaining the
-- existing per-user row-level security and the unique daily log index.
-- Definitions can change; each logged date keeps the steps and checkmarks
-- that were in effect for that day. Existing habit data remains untouched.
alter table public.habits
  add column if not exists routine_steps jsonb,
  add column if not exists routine_key text;

alter table public.habit_logs
  add column if not exists routine_snapshot jsonb;

-- Only one of each named starter routine per user/year, even across devices.
create unique index if not exists habits_user_year_routine_key
  on public.habits (user_id, "year", routine_key)
  where routine_key is not null;
