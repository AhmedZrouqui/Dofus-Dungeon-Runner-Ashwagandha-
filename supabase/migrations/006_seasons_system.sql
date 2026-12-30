-- Ashwagandha Dungeon Runner — Seasons System Migration
-- Run this after 005_impossible_difficulty.sql in the Supabase SQL Editor.

-- 1. Seasons catalog (at most one active season at a time)
create table if not exists public.seasons (
  season int primary key check (season > 0),
  title_fr text not null,
  title_en text not null,
  status text not null default 'active' check (status in ('active', 'closed')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists seasons_single_active
  on public.seasons (status)
  where status = 'active';

-- 2. Season registrations (one locked character/class per player per season)
create table if not exists public.season_registrations (
  season int not null references public.seasons(season) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  dofus_name text not null,
  dofus_class text,
  class_change_used boolean not null default false,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (season, profile_id)
);

-- 3. One-time per season class/name change requests (admin approved)
create table if not exists public.season_class_change_requests (
  id uuid primary key default gen_random_uuid(),
  season int not null references public.seasons(season) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  from_name text,
  from_class text,
  to_name text not null,
  to_class text not null,
  reason text check (reason is null or char_length(reason) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists season_class_change_one_pending
  on public.season_class_change_requests (season, profile_id)
  where status = 'pending';

-- 4. Enable RLS
alter table public.seasons enable row level security;
alter table public.season_registrations enable row level security;
alter table public.season_class_change_requests enable row level security;

drop policy if exists "Guild members read seasons" on public.seasons;
create policy "Guild members read seasons"
  on public.seasons for select
  using (public.is_guild_member());

drop policy if exists "Guild members read season_registrations" on public.season_registrations;
create policy "Guild members read season_registrations"
  on public.season_registrations for select
  using (public.is_guild_member());

drop policy if exists "Members register own season participation" on public.season_registrations;
create policy "Members register own season participation"
  on public.season_registrations for insert
  with check (profile_id = public.current_profile_id());

drop policy if exists "Guild members read season_class_change_requests" on public.season_class_change_requests;
create policy "Guild members read season_class_change_requests"
  on public.season_class_change_requests for select
  using (public.is_guild_member());

drop policy if exists "Members create own class change request" on public.season_class_change_requests;
create policy "Members create own class change request"
  on public.season_class_change_requests for insert
  with check (profile_id = public.current_profile_id());

-- 5. Backfill seasons from existing weekly_challenges (highest = active, older = closed)
insert into public.seasons (season, title_fr, title_en, status, started_at, ended_at)
select
  wc.season,
  'Saison ' || wc.season,
  'Season ' || wc.season,
  case when wc.season = (select max(season) from public.weekly_challenges) then 'active' else 'closed' end,
  min(wc.starts_at),
  case when wc.season = (select max(season) from public.weekly_challenges) then null else max(wc.ends_at) end
from public.weekly_challenges wc
group by wc.season
on conflict (season) do nothing;

-- Ensure Season 1 exists even if there are no challenges yet
insert into public.seasons (season, title_fr, title_en, status)
select 1, 'Saison 1', 'Season 1', 'active'
where not exists (select 1 from public.seasons);

-- 6. Backfill season_registrations from existing challenge_participants
insert into public.season_registrations (season, profile_id, dofus_name, dofus_class, joined_at)
select distinct on (wc.season, cp.profile_id)
  wc.season,
  cp.profile_id,
  coalesce(nullif(trim(cp.dofus_name), ''), nullif(trim(p.dofus_name), ''), p.discord_nickname),
  coalesce(cp.dofus_class, p.dofus_class),
  cp.joined_at
from public.challenge_participants cp
join public.weekly_challenges wc on wc.id = cp.challenge_id
join public.profiles p on p.id = cp.profile_id
order by wc.season, cp.profile_id, cp.joined_at asc
on conflict (season, profile_id) do nothing;

-- Also backfill from existing challenge runs if any player ran without a participant row
insert into public.season_registrations (season, profile_id, dofus_name, dofus_class, joined_at)
select distinct on (wc.season, r.profile_id)
  wc.season,
  r.profile_id,
  coalesce(nullif(trim(p.dofus_name), ''), p.discord_nickname),
  coalesce(r.dofus_class, p.dofus_class),
  r.created_at
from public.runs r
join public.weekly_challenges wc on wc.id = r.challenge_id
join public.profiles p on p.id = r.profile_id
order by wc.season, r.profile_id, r.created_at asc
on conflict (season, profile_id) do nothing;

-- 7. Update legacy weekly_results.points from F1 points to actual run scores
update public.weekly_results wr
set points = coalesce(r.score, 0)
from public.runs r
where r.id = wr.best_run_id
  and r.score is not null;
