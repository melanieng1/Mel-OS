-- Permanently remove one owned habit and its check-ins and goal links in one transaction.
-- Invoker permissions and explicit owner checks protect other accounts.
create or replace function public.delete_habit(p_habit_id text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Sign in before deleting a habit';
  end if;

  perform 1 from public.habits where id = p_habit_id and user_id = owner_id for update;
  if not found then
    raise exception 'Habit not found';
  end if;

  delete from public.habit_logs where habit_id = p_habit_id and user_id = owner_id;
  update public.goals
    set linked_habit_ids = pg_catalog.array_remove(linked_habit_ids, p_habit_id)
    where user_id = owner_id and p_habit_id = any(linked_habit_ids);
  delete from public.habits where id = p_habit_id and user_id = owner_id;
end;
$$;

revoke execute on function public.delete_habit(text) from public, anon;
grant execute on function public.delete_habit(text) to authenticated;
