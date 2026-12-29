# Guide de déploiement — Ashwagandha Dungeon Runner (Dofus 3)

Ce guide explique pas à pas comment connecter **Supabase**, **Discord** et **Vercel** (100% offres gratuites, sans héberger de bot séparé).

> Tant que `.env.local` n'est pas configuré, l'application démarre automatiquement en **mode aperçu démo** avec des données d'exemple pour que tu puisses tester le design immédiatement !

---

## 1. Créer le projet Supabase

1. Crée un projet sur [supabase.com](https://supabase.com).
2. Ouvre **SQL Editor → New query**.
3. Colle et exécute l'intégralité du fichier [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql), puis [`supabase/migrations/002_enhancements.sql`](./supabase/migrations/002_enhancements.sql), puis [`supabase/migrations/003_discord_webhooks.sql`](./supabase/migrations/003_discord_webhooks.sql), puis [`supabase/migrations/004_dungeon_difficulty.sql`](./supabase/migrations/004_dungeon_difficulty.sql).
   - Cela crée les 8 tables, les triggers de sécurité, les règles RLS, le rappel Discord J-2, la sauvegarde perso/classe par défi et le bucket public `run-screenshots` (PNG/JPG/WebP, max 8 Mo — compressé automatiquement en WebP côté navigateur).
4. Récupère tes clés dans **Project Settings → API** :
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Configurer l'application Discord

1. Va sur le [Discord Developer Portal](https://discord.com/developers/applications) et clique sur **New Application**.
2. Note **Application ID** (`DISCORD_APP_ID`) et **Public Key** (`DISCORD_PUBLIC_KEY`).

### A. Bot Discord (pour vérifier qui est dans ton serveur & enregistrer les commandes)
1. Onglet **Bot → Reset Token** → copie le token dans `DISCORD_BOT_TOKEN`.
2. Onglet **OAuth2 → URL Generator** :
   - Coche `bot` et `applications.commands`.
   - Invite le bot dans ton serveur Discord.
3. Active le *Mode développeur* dans Discord puis fais clic droit sur ton serveur → **Copier l'ID du serveur** (`DISCORD_GUILD_ID`).
4. (Optionnel) Pour désigner les admins :
   - `DISCORD_ADMIN_ROLE_ID` : ID d'un rôle Discord admin, **ou**
   - `ADMIN_DISCORD_IDS` : IDs utilisateurs Discord séparés par des virgules.

### B. Connexion OAuth2 (Supabase ↔ Discord)
1. Dans Supabase : **Authentication → Providers → Discord** → active-le.
2. Copie la **Callback URL** fournie par Supabase (ex. `https://xxx.supabase.co/auth/v1/callback`).
3. Dans Discord Developer Portal → **OAuth2 → Redirects** → colle cette URL.
4. Copie le **Client ID** et le **Client Secret** Discord dans Supabase.
5. Dans Supabase → **Authentication → URL Configuration**, ajoute :
   - `http://localhost:3000/auth/callback`
   - `https://ton-projet.vercel.app/auth/callback`

### C. Webhooks Discord (annonces + scores)
1. Dans ton salon Discord d'**annonces de défis** → **Modifier le salon → Intégrations → Webhooks → Nouveau webhook** → copie l'URL dans `DISCORD_WEBHOOK_URL`.
2. Dans ton salon Discord de **scores / résultats** → crée un second webhook → copie l'URL dans `DISCORD_SCORE_WEBHOOK_URL` (publie chaque run terminée avec le score, son rang, les badges/First Blood, la capture et les liens vers les classements).

---

## 3. Remplir `.env.local` et initialiser les données

Copie `.env.example` vers `.env.local` et complète toutes les variables, puis lance :

```bash
# 1. Importer tous les donjons Dofus 3 (depuis DofusDB, avec fallback local garanti)
pnpm seed:dungeons

# 2. Enregistrer /join, /submit et /leaderboard sur ton serveur Discord
pnpm discord:register
```

---

## 4. Déployer sur Vercel

1. Pousse ce repo sur GitHub.
2. Importe-le dans [vercel.com](https://vercel.com).
3. Ajoute les mêmes variables d'environnement que `.env.local`, avec :
   - `NEXT_PUBLIC_APP_URL=https://ton-projet.vercel.app`
   - `CRON_SECRET=<chaîne aléatoire>` (sécurise le cron quotidien gratuit `/api/cron/reminders` dans `vercel.json` qui envoie automatiquement le rappel Discord à J-2)
4. Déploie !
5. Retourne dans **Discord Developer Portal → General Information → Interactions Endpoint URL** et renseigne :
   ```
   https://ton-projet.vercel.app/api/discord/interactions
   ```
   Clique sur **Save Changes** — Discord vérifie automatiquement la signature Ed25519 (`PING` → `PONG`).

---

## 5. Commandes locales utiles

```bash
pnpm dev        # Lance l'application sur http://localhost:3000
pnpm test       # Lance les tests unitaires Vitest
npx tsc --noEmit # Vérifie TypeScript
pnpm lint       # Vérifie ESLint
pnpm build      # Build de production Next.js
```
