-- Mel OS · drag to reorder to-dos.
-- sort_order is her own order within a column (Now / Next / Later), set by dragging.
-- Null means "no place yet": the card sits at the top of its column in AI priority order.

alter table public.todos add column if not exists sort_order double precision;
