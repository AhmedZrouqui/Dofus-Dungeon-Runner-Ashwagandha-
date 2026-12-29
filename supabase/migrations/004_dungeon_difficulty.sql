-- Ashwagandha Dungeon Runner — Dungeon Difficulty (1 to 10 stars)
-- All existing dungeons default to NULL until set by an admin on /dungeons/[slug].

alter table public.dungeons
  add column if not exists difficulty int
  check (difficulty is null or (difficulty >= 1 and difficulty <= 10));
