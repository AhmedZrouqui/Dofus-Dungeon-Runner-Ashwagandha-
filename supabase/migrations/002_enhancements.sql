-- Ashwagandha Dungeon Runner — Enhancements Migration
-- Run this after 001_initial_schema.sql in Supabase SQL Editor.

-- 1. Track 2-day Discord reminder & default weekly ranking to automatic Time+Turns score
alter table public.weekly_challenges
  add column if not exists reminder_2d_sent boolean not null default false;

alter table public.weekly_challenges
  alter column ranking_mode set default 'score';

-- 2. Store chosen in-game character name & class per challenge participation
alter table public.challenge_participants
  add column if not exists dofus_name text,
  add column if not exists dofus_class text;

drop policy if exists "Members update own participation" on public.challenge_participants;
create policy "Members update own participation"
  on public.challenge_participants for update
  using (profile_id = public.current_profile_id())
  with check (profile_id = public.current_profile_id());
