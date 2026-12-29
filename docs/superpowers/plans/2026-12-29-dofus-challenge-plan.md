# Dofus Taverne & Arène — Implementation Plan

> **Goal:** Build the playful, French-default Dofus 3 weekly dungeon challenge hub inside `C:\Users\zrouq\dofus-dungeon-runner` (Next.js 16 + Supabase + Discord OAuth, Slash Commands & Webhooks).

**Architecture:** Root-level Next.js 16 App Router (`app/`, `lib/`, `components/`, `proxy.ts`, `cacheComponents: true`) with `@/*` path alias, Supabase Postgres + RLS + Storage (`run-screenshots`), and serverless Discord HTTP Interactions & Webhooks.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Tailwind CSS 4.3.3, TypeScript 5, Supabase (`@supabase/supabase-js`, `@supabase/ssr`), `tweetnacl`, `lucide-react`, `canvas-confetti`, Vitest, `tsx`, `dotenv`.

## Global Constraints
- Default language is **French (`'fr'`)** everywhere (DB defaults, cookie fallback, UI, onboarding, Discord replies & webhook embeds) with a one-click **FR / EN** toggle.
- Visual aesthetic: **very playful, tactile game-crafted UI** (*Taverne & Arène*) — chunky `border-b-4` RPG buttons, warm tavern-slate & parchment cards, Kama Gold / Emerald Dofus / Turquoise / Crimson accents, confetti celebrations, floating `#1` crown, bouncy emoji reactions, animated *La Roue du Destin*.
- Keep `AGENTS.md` untouched and committed.
- Use root-level `app/`, `lib/`, `components/` (NO `src/` directory).
- Next.js 16 conventions: `proxy.ts` (never `middleware.ts`), `cacheComponents: true` with `<Suspense>` around runtime API reads (`cookies()`, `headers()`, `params`, `searchParams`).
- Individual runs only, unlimited retries per week, screenshot proof max 8 MB (`image/png`, `image/jpeg`, `image/webp`).

---

## Milestone 1: Foundation, Schema, TDD Domain Engine & Dofus 3 Data
- [x] Copy and align design spec to `docs/superpowers/specs/2026-12-29-dofus-challenge-design.md`
- [x] Install runtime and dev dependencies (`@supabase/supabase-js`, `@supabase/ssr`, `lucide-react`, `canvas-confetti`, `tweetnacl`, `vitest`, `@types/canvas-confetti`, `tsx`, `dotenv`)
- [x] Update `package.json`, `next.config.ts`, create `vitest.config.ts`, `.env.example`
- [x] Create `supabase/migrations/001_initial_schema.sql` (8 tables, triggers, RLS, `run-screenshots` bucket)
- [x] Create `lib/domain/types.ts`
- [x] TDD: `lib/domain/time-parser.ts` + `.test.ts`
- [x] TDD: `lib/domain/ranking.ts` + `.test.ts`
- [x] TDD: `lib/domain/points.ts` + `.test.ts`
- [x] TDD: `lib/domain/badges.ts` + `.test.ts`
- [x] TDD: `lib/discord/verify.ts` + `.test.ts`
- [x] Create `lib/data/classes.ts` (all 19 Dofus 3 classes)
- [x] Create `data/dungeons-seed.json` (54 Dofus 3 dungeons across all 5 level brackets)
- [x] Create `scripts/seed-dungeons.ts` (DofusDB API + fallback snapshot)
- [x] Create `lib/i18n/types.ts`, `lib/i18n/dictionaries.ts`, `lib/i18n/server.ts` (French default)
- [x] Verify: `pnpm test` and `npx tsc --noEmit`

## Milestone 2: Auth, Discord Serverless APIs, Playful UI & Setup Guide
- [x] Create Supabase clients (`lib/supabase/env.ts`, `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/admin.ts`)
- [x] Create Demo Data & Unified Server Queries (`lib/data/demo.ts`, `lib/data/queries.ts`)
- [x] Create Discord helpers (`lib/discord/guild.ts`, `lib/discord/webhooks.ts`, `lib/discord/run-service.ts`, `lib/discord/commands.ts`) + `scripts/register-discord-commands.ts`
- [x] Create `proxy.ts` for session refresh
- [x] Build Auth callback (`app/auth/callback/route.ts`), Sign out (`app/auth/signout/route.ts`), & Discord Interactions (`app/api/discord/interactions/route.ts`)
- [x] Build Web API routes (`/api/locale`, `/api/profile`, `/api/challenges/[id]/join`, `/api/runs`, `/api/runs/[id]`, `/api/runs/[id]/reactions`, `/api/admin/challenges`, `/api/admin/challenges/[id]/close`)
- [x] Build playful *Taverne & Arène* theme (`app/globals.css`, `app/layout.tsx`) & UI primitives (`components/ui/*`, `components/wheel/DestinyWheel.tsx`)
- [x] Build pages (`/`, `/dungeons`, `/dungeons/[slug]`, `/leaderboard`, `/players/[id]`, `/admin`, `/login`, `/unauthorized`)
- [x] Write `SETUP.md` deployment guide
- [x] Verify: `pnpm test`, `npx tsc --noEmit`, `pnpm lint`, `pnpm build`
