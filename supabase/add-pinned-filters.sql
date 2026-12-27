-- ============================================================
--  Wardrobe — filters pinned to the top bar, kept in the database
--
--  Paste this into the Supabase SQL editor and press Run.
--  One small table, one row.
--
--  Until it is run, pinned filters are remembered on the device
--  they were pinned on. Once it is run they follow you to every
--  device.
--
--  pins is a list of [kind, key] pairs, in the order shown:
--    [["tag","summer"],["fave","2"],["star","on"]]
--
--  Safe to run more than once.
-- ============================================================

create table if not exists public.pinned_filters (
  id         text primary key default 'bar',
  pins       jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.pinned_filters enable row level security;

drop policy if exists pinned_filters_authenticated_all on public.pinned_filters;
create policy pinned_filters_authenticated_all on public.pinned_filters
  for all to authenticated using (true) with check (true);
