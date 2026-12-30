"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Compass, History, LogOut, ShieldCheck, Swords, Trophy, UserCog } from "lucide-react";
import type { Locale, Profile } from "@/lib/domain/types";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { LocaleToggle } from "./LocaleToggle";
import { OnboardingModal } from "./OnboardingModal";
import { PlayerAvatar } from "./PlayerAvatar";

interface NavBarProps {
  locale: Locale;
  profile: Profile | null;
  isDemoMode: boolean;
}

export function NavBar({ locale, profile, isDemoMode }: NavBarProps) {
  const pathname = usePathname();
  const dict = getDictionary(locale);
  const [profileOpen, setProfileOpen] = useState(false);

  const needsOnboarding = Boolean(profile && !profile.dofus_name && !isDemoMode);

  const links = [
    { href: "/", label: dict.nav.arena, icon: Swords },
    { href: "/dungeons", label: dict.nav.dungeons, icon: Compass },
    { href: "/leaderboard", label: dict.nav.leaderboard, icon: Trophy },
    { href: "/history", label: dict.nav.history, icon: History },
    ...(profile?.is_admin || isDemoMode
      ? [{ href: "/admin", label: dict.nav.admin, icon: ShieldCheck }]
      : []),
  ];

  return (
    <>
      {isDemoMode && (
        <div className="border-b border-[#f5b942]/40 bg-[#f5b942]/15 px-4 py-1.5 text-center text-xs font-extrabold text-[#ffe29e]">
          {locale === "fr"
            ? "✨ Mode aperçu démo actif — Ajoute tes clés Supabase & Discord dans .env.local (voir SETUP.md) pour activer l'enregistrement réel !"
            : "✨ Demo preview mode — Add your Supabase & Discord keys in .env.local (see SETUP.md) to enable live persistence!"}
        </div>
      )}

      <header className="sticky top-0 z-40 border-b-2 border-[#3a3357] bg-[#161325]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="hover-wiggle flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/ashwagandha-icon.png"
              alt="Ashwagandha Dungeon Runner"
              className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(46,213,115,0.45)]"
            />
            <div className="leading-tight">
              <span className="font-display block text-lg font-bold tracking-tight text-white">
                {dict.appName}
              </span>
              <span className="hidden text-[10px] font-extrabold uppercase tracking-wider text-[#f5b942] sm:block">
                Dofus 3 • Unity
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1.5 md:flex">
            {links.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 font-display text-sm font-semibold transition ${
                    active
                      ? "border-[#f5b942] bg-[#f5b942]/20 text-[#ffe29e]"
                      : "border-transparent text-[#c2b8d9] hover:bg-[#27223b] hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <LocaleToggle locale={locale} />
            {profile ? (
              <>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="game-btn game-btn-ghost hidden px-3 py-1.5 text-xs sm:inline-flex"
                >
                  <PlayerAvatar
                    name={profile.dofus_name || profile.discord_nickname}
                    avatarUrl={profile.discord_avatar_url}
                    classSlug={profile.dofus_class}
                    size="sm"
                  />
                  <span className="max-w-[90px] truncate">
                    {profile.dofus_name || profile.discord_nickname}
                  </span>
                  <UserCog className="h-3.5 w-3.5 text-[#f5b942]" />
                </button>
                {!isDemoMode && (
                  <form action="/auth/signout" method="post">
                    <button
                      type="submit"
                      className="game-btn game-btn-ghost h-9 w-9 p-0"
                      title={dict.nav.signOut}
                      aria-label={dict.nav.signOut}
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </>
            ) : (
              <Link
                href="/login"
                className="game-btn game-btn-discord px-3.5 py-1.5 text-sm"
              >
                {dict.nav.signIn}
              </Link>
            )}
          </div>
        </div>

        {/* Mobile navigation strip */}
        <nav className="flex items-center justify-around border-t border-[#2a2442] px-2 py-1.5 md:hidden">
          {links.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-display text-xs font-bold ${
                  active ? "bg-[#f5b942]/20 text-[#ffe29e]" : "text-[#b6abc9]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {profile && (needsOnboarding || profileOpen) && (
        <OnboardingModal
          profile={profile}
          locale={locale}
          isDemoMode={isDemoMode}
          mandatory={needsOnboarding}
          onClose={() => setProfileOpen(false)}
        />
      )}
    </>
  );
}
