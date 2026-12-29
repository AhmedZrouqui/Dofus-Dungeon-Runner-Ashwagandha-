-- Dofus Taverne & Arène — Initial Supabase Schema
-- Run this migration in the Supabase SQL Editor (or via supabase db push).

-- 1. Player profiles (linked to Discord first, auth user second)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  discord_id text unique not null,
  discord_username text not null,
  discord_nickname text not null,
  discord_avatar_url text,
  dofus_name text,
  dofus_class text,
  dofus_server text,
  locale text not null default 'fr' check (locale in ('fr', 'en')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Dofus 3 dungeon catalog
create table if not exists public.dungeons (
  id int primary key,
  slug text unique not null,
  name_fr text not null,
  name_en text not null,
  boss_name_fr text not null,
  boss_name_en text not null,
  area_fr text not null,
  area_en text not null,
  level int not null check (level > 0),
  boss_image_url text
);

-- 3. Weekly challenges (at most one active challenge at a time)
create table if not exists public.weekly_challenges (
  id uuid primary key default gen_random_uuid(),
  season int not null default 1 check (season > 0),
  week_number int not null check (week_number > 0),
  dungeon_id int not null references public.dungeons(id),
  title_fr text not null,
  title_en text not null,
  twist_fr text,
  twist_en text,
  ranking_mode text not null default 'time' check (ranking_mode in ('time', 'turns', 'score')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  status text not null default 'upcoming' check (status in ('upcoming', 'active', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists weekly_challenges_single_active
  on public.weekly_challenges (status)
  where status = 'active';

-- 4. "Je participe !" roster per weekly challenge
create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.weekly_challenges(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, profile_id)
);

-- 5. Submitted dungeon runs (weekly & off-week crown attempts)
create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  dungeon_id int not null references public.dungeons(id),
  challenge_id uuid references public.weekly_challenges(id) on delete set null,
  duration_seconds int not null check (duration_seconds > 0),
  turns int not null check (turns > 0),
  score int check (score is null or score >= 0),
  dofus_class text,
  screenshot_path text not null,
  note text check (note is null or char_length(note) <= 200),
  source text not null default 'web' check (source in ('web', 'discord')),
  created_at timestamptz not null default now()
);

create index if not exists runs_challenge_idx on public.runs (challenge_id, created_at desc);
create index if not exists runs_dungeon_idx on public.runs (dungeon_id, duration_seconds asc);
create index if not exists runs_profile_idx on public.runs (profile_id, created_at desc);

-- 6. Playful emoji reactions on runs
create table if not exists public.run_reactions (
  run_id uuid not null references public.runs(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '💀', '👑', '😂', '🍀', '👏')),
  created_at timestamptz not null default now(),
  primary key (run_id, profile_id, emoji)
);

-- 7. Finalized weekly podium & season points snapshot
create table if not exists public.weekly_results (
  challenge_id uuid not null references public.weekly_challenges(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  best_run_id uuid not null references public.runs(id) on delete cascade,
  rank int not null check (rank > 0),
  points int not null check (points >= 0),
  broke_crown boolean not null default false,
  primary key (challenge_id, profile_id)
);

-- 8. Earned automatic badges
create table if not exists public.user_badges (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  badge_key text not null check (badge_key in (
    'first_blood',
    'crown_stealer',
    'photo_finish',
    'grinder',
    'explorer_5',
    'explorer_15',
    'explorer_30'
  )),
  challenge_id uuid references public.weekly_challenges(id) on delete set null,
  earned_at timestamptz not null default now()
);

create unique index if not exists user_badges_per_challenge_unique
  on public.user_badges (profile_id, badge_key, challenge_id)
  where challenge_id is not null;

create unique index if not exists user_badges_milestone_unique
  on public.user_badges (profile_id, badge_key)
  where challenge_id is null;

-- Triggers for profiles.updated_at and preventing self-escalation of is_admin
create or replace function public.handle_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_profiles_updated_at();

create or replace function public.prevent_admin_self_escalation()
returns trigger
language plpgsql
as $$
begin
  if current_setting('role', true) is distinct from 'service_role'
     and new.is_admin is distinct from old.is_admin then
    raise exception 'Only service_role may modify is_admin';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_admin_escalation on public.profiles;
create trigger profiles_prevent_admin_escalation
  before update on public.profiles
  for each row
  execute function public.prevent_admin_self_escalation();

-- Security-definer helper functions for RLS
create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.profiles where auth_user_id = auth.uid() limit 1;
$$;

create or replace function public.is_guild_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where auth_user_id = auth.uid()
  );
$$;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.dungeons enable row level security;
alter table public.weekly_challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.runs enable row level security;
alter table public.run_reactions enable row level security;
alter table public.weekly_results enable row level security;
alter table public.user_badges enable row level security;

-- SELECT policies: verified guild members only
create policy "Guild members read profiles"
  on public.profiles for select
  using (public.is_guild_member());

create policy "Guild members read dungeons"
  on public.dungeons for select
  using (public.is_guild_member());

create policy "Guild members read weekly_challenges"
  on public.weekly_challenges for select
  using (public.is_guild_member());

create policy "Guild members read challenge_participants"
  on public.challenge_participants for select
  using (public.is_guild_member());

create policy "Guild members read runs"
  on public.runs for select
  using (public.is_guild_member());

create policy "Guild members read run_reactions"
  on public.run_reactions for select
  using (public.is_guild_member());

create policy "Guild members read weekly_results"
  on public.weekly_results for select
  using (public.is_guild_member());

create policy "Guild members read user_badges"
  on public.user_badges for select
  using (public.is_guild_member());

-- Mutation policies
create policy "Users update own profile"
  on public.profiles for update
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

create policy "Members join challenge for self"
  on public.challenge_participants for insert
  with check (profile_id = public.current_profile_id());

create policy "Members leave challenge for self"
  on public.challenge_participants for delete
  using (profile_id = public.current_profile_id());

create policy "Members submit own run"
  on public.runs for insert
  with check (profile_id = public.current_profile_id());

create policy "Members delete own run"
  on public.runs for delete
  using (profile_id = public.current_profile_id());

create policy "Members add own reaction"
  on public.run_reactions for insert
  with check (profile_id = public.current_profile_id());

create policy "Members remove own reaction"
  on public.run_reactions for delete
  using (profile_id = public.current_profile_id());

-- Storage bucket for victory screenshots (public read, server-validated writes)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'run-screenshots',
  'run-screenshots',
  true,
  8388608,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read run screenshots" on storage.objects;
create policy "Public read run screenshots"
  on storage.objects for select
  using (bucket_id = 'run-screenshots');
