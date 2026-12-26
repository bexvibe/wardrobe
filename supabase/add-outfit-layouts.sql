-- ============================================================
--  Wardrobe — an outfit can be arranged by hand
--
--  Paste this into the Supabase SQL editor and press Run.
--  It is one table and takes a second.
--
--  Until it is run the app behaves exactly as it did: outfits are
--  drawn automatically, and the outfit page keeps its
--  "Edit accessories" button. Once it is run, that button becomes
--  "Edit", which opens the picture to drag, resize, turn and
--  reorder the pieces (and still leads to the accessories).
--
--  A layout belongs to a combination, like accessories do, so the
--  same outfit is arranged the same way wherever you meet it.
--  A combination with no row is drawn automatically.
--
--  layout is a JSON object keyed by item id:
--    { "<item id>": { "x": 50, "y": 40, "s": 0.4, "r": -3, "z": 2 } }
--  x, y   centre of the piece, as a percentage of the picture
--  s      size, as a fraction of the picture's width
--  r      turn, in degrees
--  z      place in the pile, 1 at the back
--
--  Safe to run more than once.
-- ============================================================

create table if not exists public.outfit_layouts (
  combo_key  text primary key,
  layout     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.outfit_layouts enable row level security;

drop policy if exists outfit_layouts_authenticated_all on public.outfit_layouts;
create policy outfit_layouts_authenticated_all on public.outfit_layouts
  for all to authenticated using (true) with check (true);
