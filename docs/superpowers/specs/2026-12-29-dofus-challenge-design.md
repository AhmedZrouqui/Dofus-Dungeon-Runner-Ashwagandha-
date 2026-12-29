# Dofus Taverne & Arène — Design Specification

**Date:** 2026-12-29
**Status:** Approved for Milestone 1 implementation
**Project Path:** `C:\Users\zrouq\dofus-dungeon-runner`

## 1. Overview & Scope

**Dofus Taverne & Arène** (*Dofus Tavern & Arena*) is a private, playful web hub for a Discord friend group playing **Dofus 3 (Unity)**. Every week, the group picks a dungeon and competes individually for the fastest clear time, lowest turn count, or highest score—uploading end-of-fight screenshots either directly on the website or via Discord slash commands.

The application runs **100% serverless on free tiers** (Next.js on Vercel + Supabase Postgres/Auth/Storage + Discord HTTP Interactions & Webhooks) with **zero always-on bot hosting**.

### Core Decisions
- **Game Version:** Dofus 3 (Unity) — all 19 classes and the full Dofus 3 dungeon catalog.
- **Competition Format:** Individual runs only (unlimited retries per week; each player is ranked by their Personal Best).
- **Default Language:** **French (`fr`) by default** across the web UI, onboarding, Discord slash command replies, and webhook embeds, with a one-click **FR / EN** toggle.
- **Visual Personality:** **Very playful, tactile game-crafted UI** inspired by Dofus 3 Unity, Hearthstone, and Duolingo polish—chunky press-down buttons, vibrant fantasy accents, confetti celebrations, floating crowns, bouncy emoji reactions, and an animated Spin-the-Wheel picker (*La Roue du Destin*).
- **Trust Model:** Trusted friends — submitted runs appear immediately with screenshot proof visible to everyone. Admins manage weekly challenges and can remove invalid runs.
- **Hosting:** Vercel (`*.vercel.app`, no custom domain required) + Supabase.

### Explicit Non-Goals (v1)
- No multi-server / multi-tenant guild support (built for one Discord guild).
- No OCR / automatic screenshot parsing (players enter time/turns/score manually alongside the proof screenshot).
- No squad / team-run leaderboards (individual submissions only).
- No passive Discord message listener or separate always-on bot host (interactions happen via slash commands and webhooks).
- No mandatory admin pre-approval queue before runs show on the leaderboard.

---

## 2. Architecture & Two-Way Discord Integration

### 2.1 Tech Stack
- **Frontend & API:** Next.js 16 (App Router, `proxy.ts`, `cacheComponents: true`, TypeScript, Tailwind CSS 4) deployed on Vercel.
- **Database, Auth & Storage:** Supabase (PostgreSQL with Row-Level Security, Supabase Auth with Discord OAuth, Supabase Storage bucket `run-screenshots`).
- **Testing:** Vitest for pure domain logic, input parsing, and Discord signature verification.
- **External Data:** DofusDB public API (`https://api.dofusdb.fr`) used only by a repeatable seed script with a committed fallback JSON snapshot (`data/dungeons-seed.json`).

### 2.2 High-Level Module Boundaries
| Module | Responsibility | Dependencies |
|---|---|---|
| `proxy.ts` | Next.js 16 request proxy for session refresh & route gating | `@supabase/ssr` |
| `lib/supabase/*` | Browser, server, and service-role Supabase clients | `@supabase/ssr`, `@supabase/supabase-js` |
| `lib/discord/guild.ts` | Guild membership check and admin role resolution via Discord REST API | `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` |
| `lib/discord/verify.ts` | Ed25519 signature verification for Discord Interactions | `DISCORD_PUBLIC_KEY`, `tweetnacl` |
| `lib/discord/webhooks.ts` | Non-blocking French Discord embed sender | `DISCORD_WEBHOOK_URL` |
| `lib/discord/commands.ts` | Shared handlers for `/join`, `/submit`, `/leaderboard` | `lib/domain/*`, service-role Supabase client |
| `lib/domain/ranking.ts` | Personal-best deduplication, tie-breakers, Dungeon Crown selection | Pure TypeScript |
| `lib/domain/points.ts` | Season point calculation and week-close snapshot builder | Pure TypeScript |
| `lib/domain/badges.ts` | Automatic badge eligibility evaluation | Pure TypeScript |
| `lib/domain/time-parser.ts` | Parse/format `MM:SS` and `HH:MM:SS` durations | Pure TypeScript |
| `lib/data/classes.ts` | All 19 Dofus 3 classes with FR/EN names, colors, and emblems | Pure TypeScript |
| `lib/i18n/*` | French-default (`'fr'`) + English (`'en'`) dictionary & cookie/profile resolver | Next.js cookies |
| `components/ui/*` | Playful tactile primitives (chunky buttons, class chips, badges, lightbox, confetti) | Tailwind CSS |
| `components/wheel/*` | Animated *La Roue du Destin* dungeon picker with peg-tick animation | Client component |

### 2.3 Server-Gated Discord OAuth Flow
1. User clicks **"Se connecter avec Discord"** on `/login`, initiating Supabase Discord OAuth (`scope: 'identify'`).
2. Discord redirects back to `/auth/callback`, which exchanges the auth code for a Supabase session.
3. The server reads the user's Discord ID (`user.user_metadata.provider_id`) and calls:
   `GET https://discord.com/api/v10/guilds/{DISCORD_GUILD_ID}/members/{discord_user_id}`
   authenticated with `Authorization: Bot {DISCORD_BOT_TOKEN}`.
4. **If HTTP `404` (not in the guild):** The server signs the user out of Supabase and redirects to `/unauthorized` with a friendly *"Réservé aux membres de la guilde"* screen.
5. **If member is found:**
   - Computes `is_admin = true` if the member's `roles` array contains `DISCORD_ADMIN_ROLE_ID` (when set) OR if `discord_user_id` appears in `ADMIN_DISCORD_IDS` (comma-separated).
   - Upserts `profiles` keyed by `discord_id`, linking `auth_user_id`, updating `discord_username`, `discord_nickname` (preferring server nick over global name), `discord_avatar_url`, and `is_admin`, and keeping `locale` as `'fr'` for newly created rows.
   - Because `profiles` is keyed by its own `id` with a unique `discord_id` and nullable `auth_user_id`, any player who previously used `/join` or `/submit` in Discord before ever logging in on the web keeps all their runs and badges seamlessly upon first web sign-in.
6. **First-Time Onboarding:** If `profiles.dofus_name` is `NULL`, the app displays a playful, non-dismissible onboarding modal asking for:
   - **Nom du personnage Dofus** (required, 2–30 chars)
   - **Classe principale** (1 of 19 Dofus 3 classes with colorful icon cards)
   - **Serveur Dofus** (optional text, e.g., *Draconiros*, *Dakal*, *Imagiro*)
   - **Langue** (pre-selected to **Français**, switchable to English)

### 2.4 Serverless Discord Slash Commands (`/api/discord/interactions`)
Guild-scoped slash commands are registered once (and re-runnable safely) via `scripts/register-discord-commands.ts` against `PUT /api/v10/applications/{DISCORD_APP_ID}/guilds/{DISCORD_GUILD_ID}/commands`.

Every incoming `POST` request to `/api/discord/interactions`:
1. Reads the raw request body and verifies `X-Signature-Ed25519` and `X-Signature-Timestamp` against `DISCORD_PUBLIC_KEY` using `tweetnacl` Ed25519 verification. Returns HTTP `401` immediately on missing or invalid signatures.
2. Responds to `PING` (`type: 1`) with `{ type: 1 }`.
3. Dispatches `APPLICATION_COMMAND` (`type: 2`) in **French by default** (honoring the player's saved `profiles.locale` when already `'en'`):

| Command | Options | Behavior |
|---|---|---|
| `/join` | None | Finds or auto-creates `profiles` by `discord_id`. Checks for active `weekly_challenges` row. Upserts into `challenge_participants`. Replies immediately with a playful French confirmation embed + website link. |
| `/submit` | `screenshot` (attachment, required), `time` (string `MM:SS` or `HH:MM:SS`, required), `turns` (integer ≥ 1, required), `score` (integer ≥ 0, optional), `note` (string ≤ 200 chars, optional), `class` (string choice of 19 classes, optional) | Immediately returns Discord deferred response (`type: 5`) to beat the 3-second timeout. Uses Next.js `after()` to: (1) validate `screenshot` MIME (`image/png`, `image/jpeg`, `image/webp`) and size (≤ 8 MB); (2) download the attachment and upload to Supabase Storage `run-screenshots`; (3) parse `time` into `duration_seconds`; (4) ensure `profiles` row and `challenge_participants` row exist; (5) insert into `runs` with `source = 'discord'`; (6) check for `#1` dethrone, Dungeon Crown break, and instant badges; (7) `PATCH` the Discord interaction followup message with a summary embed; (8) fire the outbound `#1` Dethroned webhook if the leader changed. |
| `/leaderboard` | None | Queries the active weekly challenge and computes Top 10 Personal Bests using `lib/domain/ranking.ts`. Replies with a compact French podium/ranking embed and a button/link to the website. |

### 2.5 Outbound Discord Webhooks (`DISCORD_WEBHOOK_URL`)
All outbound webhooks are **fire-and-forget / non-blocking**—failures are logged server-side and never roll back or reject a user action.

Default French rich embeds:
1. **New Weekly Challenge Launched:** *"🔥 Nouveau défi de la semaine !"* — Boss portrait thumbnail, dungeon name & level, twist badge, ranking mode (*Temps* / *Tours* / *Score*), deadline timestamp (`<t:UNIX:R>`), and *"Je participe !"* link to `/`.
2. **#1 Dethroned:** *"👑 Couronne volée !"* — Announces who dethroned the previous `#1`, new time/turns/score, delta vs. previous record, and link to proof screenshot on `/`.
3. **Week Closed (Final Podium):** *"🏆 Podium final de la semaine !"* — 🥇🥈🥉 summary with final stats, season points earned (+3 bonus noted when breaking an all-time Dungeon Crown), and link to `/leaderboard`.

---

## 3. Database Schema & Security (Supabase Postgres)

### 3.1 Tables
1. `profiles` (`id uuid PK`, `auth_user_id uuid unique references auth.users(id)`, `discord_id text unique not null`, `discord_username`, `discord_nickname`, `discord_avatar_url`, `dofus_name`, `dofus_class`, `dofus_server`, `locale text not null default 'fr' check (locale in ('fr', 'en'))`, `is_admin boolean not null default false`, `created_at`, `updated_at`)
2. `dungeons` (`id int PK`, `slug text unique`, `name_fr`, `name_en`, `boss_name_fr`, `boss_name_en`, `area_fr`, `area_en`, `level`, `boss_image_url`)
3. `weekly_challenges` (`id uuid PK`, `season`, `week_number`, `dungeon_id FK`, `title_fr`, `title_en`, `twist_fr`, `twist_en`, `ranking_mode` `'time'|'turns'|'score'`, `starts_at`, `ends_at`, `status` `'upcoming'|'active'|'closed'`, `created_by FK`, `created_at`, partial unique index `weekly_challenges_single_active`)
4. `challenge_participants` (`challenge_id`, `profile_id`, `joined_at`, composite PK)
5. `runs` (`id uuid PK`, `profile_id FK`, `dungeon_id FK`, `challenge_id nullable FK`, `duration_seconds > 0`, `turns > 0`, `score >= 0 nullable`, `dofus_class`, `screenshot_path`, `note <= 200 chars`, `source` `'web'|'discord'`, `created_at`)
6. `run_reactions` (`run_id`, `profile_id`, `emoji` in `'🔥'|'💀'|'👑'|'😂'|'🍀'|'👏'`, `created_at`, composite PK)
7. `weekly_results` (`challenge_id`, `profile_id`, `best_run_id`, `rank`, `points`, `broke_crown`, composite PK)
8. `user_badges` (`id uuid PK`, `profile_id FK`, `badge_key`, `challenge_id nullable FK`, `earned_at`, unique indexes per challenge and milestone)

Full executable SQL lives in `supabase/migrations/001_initial_schema.sql`.

### 3.2 Storage Bucket
- Bucket name: **`run-screenshots`**
- Public read enabled, allowed MIME types `image/png`, `image/jpeg`, `image/webp`, max size `8 MB` (`8388608` bytes).
- Object path format: `{profile_id}/{dungeon_id}/{uuid}.{ext}`.

### 3.3 Row-Level Security (RLS) Policies
- Helper check: `public.is_guild_member()` returns true when `exists (select 1 from public.profiles where auth_user_id = auth.uid())`.
- `SELECT` on all 8 tables for verified guild members.
- `profiles`: `UPDATE` own row only (trigger blocks non-service-role changes to `is_admin`).
- `challenge_participants`: `INSERT`/`DELETE` own participation.
- `runs`: `INSERT` own run; `DELETE` own run or via admin API.
- `run_reactions`: `INSERT`/`DELETE` own reaction.
- `weekly_challenges`, `weekly_results`, `user_badges`, `dungeons`: service-role writes via verified server routes/scripts.

---

## 4. Domain Logic: Ranking, Crowns, Points & Badges

### 4.1 Unlimited Retries & Personal Best Deduplication
- Leaderboard ranks each player strictly by their single best run (Personal Best) for that challenge.
- Activity feed shows every attempt in reverse chronological order.

### 4.2 Tie-Breaking Rules (`lib/domain/ranking.ts`)
| `ranking_mode` | Primary | Secondary | Tertiary |
|---|---|---|---|
| `time` (default) | `duration_seconds` ASC | `turns` ASC | `created_at` ASC |
| `turns` | `turns` ASC | `duration_seconds` ASC | `created_at` ASC |
| `score` | `score` DESC (`null` treated as `-1`) | `duration_seconds` ASC | `created_at` ASC |

### 4.3 All-Time Dungeon Crowns
- Always ranked by fastest `duration_seconds` ASC → fewest `turns` ASC → earliest `created_at` ASC across all runs (weekly and off-week).

### 4.4 Season Points (`lib/domain/points.ts`)
- 1st: 25, 2nd: 18, 3rd: 15, 4th: 12, 5th: 10, 6th+: 5.
- **`+3` bonus** for setting a new all-time Dungeon Crown during the challenge (including setting the inaugural record on a dungeon with no prior runs).

### 4.5 Automatic Badges (`lib/domain/badges.ts`)
- `first_blood` (*Premier Sang* / First Blood): First valid submission in a weekly challenge.
- `crown_stealer` (*Voleur de Couronne* / Crown Stealer): Displaced a different player from `#1` during a weekly challenge.
- `photo_finish` (*Sur le Fil* / Photo Finish): Final podium (`rank <= 3`) best run submitted within 2 hours before `ends_at`.
- `grinder` (*Acharné* / Grinder): Improved personal best 3 or more times within a single weekly challenge.
- `explorer_5` / `explorer_15` / `explorer_30`: Cleared 5, 15, or 30 unique dungeons (all-time).

---

## 5. Dofus 3 Data & Bilingual FR/EN i18n
- Default locale is **`'fr'`** everywhere (`dofus_locale` cookie, `profiles.locale`, unauthenticated pages, Discord replies/webhooks).
- All 19 Dofus 3 classes in `lib/data/classes.ts` with FR/EN names, colors, and monograms.
- `scripts/seed-dungeons.ts` fetches from `https://api.dofusdb.fr/dungeons` & `/monsters` and falls back to `data/dungeons-seed.json`.

---

## 6. Playful Game-Crafted UI & Routes
- Warm tavern-slate canvas, Kama Gold (`#F5B942`), Emerald Dofus (`#2ED573`), Turquoise (`#38BDF8`), Crimson (`#FF5C5C`).
- Expressive rounded display font (*Fredoka*) + clean sans (*Nunito*) + `tabular-nums` for times/turns/scores.
- Chunky `border-b-4` tactile buttons, confetti celebrations, floating `#1` crown, bouncy emoji reactions, lightbox modal, and animated **La Roue du Destin** spin wheel.
- Routes: `/`, `/dungeons`, `/dungeons/[slug]`, `/leaderboard`, `/players/[id]`, `/admin`, `/login`, `/unauthorized`.
- API routes: `/auth/callback`, `/api/discord/interactions`, `/api/profile`, `/api/challenges/[id]/join`, `/api/runs`, `/api/runs/[id]`, `/api/runs/[id]/reactions`, `/api/admin/challenges`, `/api/admin/challenges/[id]/close`.
- Next.js 16 note: `cacheComponents: true` is enabled; wrap runtime API reads (`cookies()`, `headers()`, `params`, `searchParams`) inside `<Suspense>` boundaries.

---

## 7. Verification
- Unit tests (Vitest): `lib/domain/time-parser.test.ts`, `lib/domain/ranking.test.ts`, `lib/domain/points.test.ts`, `lib/domain/badges.test.ts`, `lib/discord/verify.test.ts`.
- Static & build checks: `pnpm test`, `npx tsc --noEmit`, `pnpm lint`, `pnpm build`.
- Documentation deliverable: `SETUP.md` covering Supabase, Discord Developer Portal, command registration, webhooks, and Vercel deployment.
