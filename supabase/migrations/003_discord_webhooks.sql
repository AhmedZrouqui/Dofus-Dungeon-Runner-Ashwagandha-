-- Ashwagandha Dungeon Runner — Discord Announcement Message Tracking
-- Run this after 002_enhancements.sql in Supabase SQL Editor.

alter table public.weekly_challenges
  add column if not exists discord_message_id text;
