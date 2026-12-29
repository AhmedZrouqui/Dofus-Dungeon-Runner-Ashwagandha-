import Link from "next/link";
import { Suspense } from "react";
import { Crown, Flame, MessageSquareCode } from "lucide-react";
import { DiscordLoginButton } from "@/components/auth/DiscordLoginButton";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getServerLocale } from "@/lib/i18n/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ error }, locale] = await Promise.all([
    searchParams,
    getServerLocale(),
  ]);
  const dict = getDictionary(locale);
  const configured = isSupabaseConfigured();

  const errorMessage =
    error === "discord_unavailable"
      ? dict.auth.loginErrorUnavailable
      : error === "missing_service_key"
        ? locale === "fr"
          ? "SUPABASE_SERVICE_ROLE_KEY est manquante sur Vercel."
          : "SUPABASE_SERVICE_ROLE_KEY is missing on Vercel."
        : error === "profile_sync_failed"
          ? locale === "fr"
            ? "Impossible de synchroniser ton profil dans Supabase (vérifie la migration SQL)."
            : "Failed to sync your profile in Supabase (check SQL migrations)."
          : error === "auth_failed"
            ? locale === "fr"
              ? "Échec de l'échange OAuth Discord. Réessaie de te connecter."
              : "Discord OAuth exchange failed. Please try signing in again."
            : error === "callback_error"
              ? locale === "fr"
                ? "Erreur serveur pendant la connexion (vérifie les logs Vercel)."
                : "Server error during login (check Vercel logs)."
              : error
                ? dict.auth.loginErrorDefault
                : null;

  const features =
    locale === "fr"
      ? [
          { icon: Flame, label: "Défis hebdo" },
          { icon: Crown, label: "146 Donjons" },
          { icon: MessageSquareCode, label: "Slash Commands Discord" },
        ]
      : [
          { icon: Flame, label: "Weekly Challenges" },
          { icon: Crown, label: "146 Dungeons" },
          { icon: MessageSquareCode, label: "Discord Slash Commands" },
        ];

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-6 py-12">
      {/* Ambient background glow orbs */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#2ed573]/18 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-[#f5b942]/18 blur-[120px]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#5865f2]/12 blur-[120px]" />

      {/* Floating language toggle */}
      <div className="absolute right-6 top-6 z-10">
        <LocaleToggle locale={locale} />
      </div>

      {/* Main full-page hero */}
      <div className="relative z-10 flex w-full max-w-xl flex-col items-center text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/ashwagandha-icon.png"
          alt="Ashwagandha Dungeon Runner"
          className="hover-wiggle mb-5 h-28 w-28 object-contain drop-shadow-[0_12px_32px_rgba(46,213,115,0.45)] sm:h-32 sm:w-32"
        />

        <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border-2 border-[#f5b942]/60 bg-[#f5b942]/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#ffe29e]">
          Dofus 3 • Unity
        </span>

        <h1 className="font-display text-4xl font-bold leading-tight text-white sm:text-5xl">
          {dict.auth.loginTitle}
        </h1>
        <p className="mt-3 max-w-md text-base font-semibold text-[#c2b8d9] sm:text-lg">
          {dict.auth.loginSubtitle}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <span
                key={item.label}
                className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-[#3a3357] bg-[#1e1a2e]/90 px-3.5 py-1.5 text-xs font-extrabold text-[#e5dcf7] shadow-md"
              >
                <Icon className="h-3.5 w-3.5 text-[#f5b942]" />
                {item.label}
              </span>
            );
          })}
        </div>

        <div className="game-card-gold mt-8 w-full max-w-md p-6 sm:p-7">
          {errorMessage && (
            <p className="mb-4 rounded-xl border-2 border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-3 py-2 text-sm font-bold text-[#ffb0b0]">
              {errorMessage}
            </p>
          )}

          {configured ? (
            <DiscordLoginButton label={dict.auth.loginBtn} />
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border-2 border-[#f5b942]/40 bg-[#141120] p-3 text-xs font-bold text-[#ffe29e]">
                {locale === "fr"
                  ? "Configure Supabase & Discord dans .env.local (voir SETUP.md) pour activer la connexion."
                  : "Configure Supabase & Discord in .env.local (see SETUP.md) to enable Discord login."}
              </div>
              <Link href="/" className="game-btn game-btn-gold w-full py-3 text-base">
                {locale === "fr" ? "Explorer la démo" : "Explore demo"}
              </Link>
            </div>
          )}

          <p className="mt-4 text-xs font-semibold text-[#9f95ba]">
            {locale === "fr"
              ? "Accès réservé aux membres de notre serveur Discord."
              : "Restricted to members of our Discord server."}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen w-full" />}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
