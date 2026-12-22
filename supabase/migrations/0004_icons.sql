-- Mel OS · Lucide icons (build order step 5, revisiting pages).
-- Projects, goals and habits get a Lucide icon name (e.g. 'palette', 'plane'), picked in the app.
-- The old emoji columns stay for existing rows but the app no longer shows them.

alter table public.projects add column if not exists icon text;
alter table public.goals    add column if not exists icon text;
alter table public.habits   add column if not exists icon text; -- habits without one get an icon guessed from the name

-- Ideas filed from the Thought Dump used the 💡 emoji: give them the lightbulb icon.
update public.projects set icon = 'lightbulb' where icon is null and emoji = '💡';
