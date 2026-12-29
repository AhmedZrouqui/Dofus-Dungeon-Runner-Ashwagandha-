-- Ashwagandha Dungeon Runner — Impossible (100) Final Boss Difficulty + 191-200 Ratings
-- Run this after 004_dungeon_difficulty.sql in Supabase SQL Editor.

-- 1. Allow difficulty = 100 (IMPOSSIBLE final boss) in addition to 1..10 and NULL
alter table public.dungeons
  drop constraint if exists dungeons_difficulty_check;

alter table public.dungeons
  add constraint dungeons_difficulty_check
  check (
    difficulty is null
    or (difficulty >= 1 and difficulty <= 10)
    or difficulty = 100
  );

-- 2. Assign exact ratings to the 24 listed level 191-200 bosses
with ratings (boss_name_fr, difficulty) as (
  values
    ('Dantinéa', 1),
    ('Merkator', 1),
    ('Missiz Frizz', 2),
    ('Sylargh', 2),
    ('Klime', 3),
    ('Nileza', 3),
    ('Anerice la Shushess', 4),
    ('Larve de Koutoulou', 4),
    ('Capitaine Meno', 5),
    ('Protozorreur', 5),
    ('Misère', 5),
    ('Comte Harebourg', 6),
    ('Corruption', 6),
    ('Tal Kasha', 6),
    ('Dazak Martegel', 7),
    ('Guerre', 7),
    ('Ilyzaelle', 7),
    ('Belladone', 8),
    ('Torkélonia', 8),
    ('Bethel Akarna', 9),
    ('Kabahal', 9),
    ('Solar', 9),
    ('L''Éternel Conflit', 10),
    ('Servitude', 10)
)
update public.dungeons d
set difficulty = r.difficulty
from ratings r
where d.boss_name_fr = r.boss_name_fr
  and d.level between 191 and 200;

-- 3. Mark all remaining level 191-200 bosses as 100 (IMPOSSIBLE)
update public.dungeons
set difficulty = 100
where level between 191 and 200
  and boss_name_fr not in (
    'Dantinéa',
    'Merkator',
    'Missiz Frizz',
    'Sylargh',
    'Klime',
    'Nileza',
    'Anerice la Shushess',
    'Larve de Koutoulou',
    'Capitaine Meno',
    'Protozorreur',
    'Misère',
    'Comte Harebourg',
    'Corruption',
    'Tal Kasha',
    'Dazak Martegel',
    'Guerre',
    'Ilyzaelle',
    'Belladone',
    'Torkélonia',
    'Bethel Akarna',
    'Kabahal',
    'Solar',
    'L''Éternel Conflit',
    'Servitude'
  );
