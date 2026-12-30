import Link from "next/link";
import { Suspense } from "react";
import { Crown, History } from "lucide-react";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { ClassChip } from "@/components/ui/ClassChip";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { getHistoryData } from "@/lib/data/queries";
import { pickLocalized } from "@/lib/i18n/dictionaries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function HistoryContent() {
  const [{ profile }, data] = await Promise.all([
    getCurrentAuthContext(),
    getHistoryData(),
  ]);
  const locale = await getServerLocale(profile?.locale);
  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="space-y-8">
      <div className="game-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="flex items-center gap-2.5 text-3xl font-bold text-white">
            <History className="h-8 w-8 text-[#f5b942]" />
            {locale === "fr"
              ? "Historique des Saisons"
              : "Season History"}
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
            {locale === "fr"
              ? "Seules les saisons terminées apparaissent ici. La saison en cours reste dans l'Arène jusqu'à sa clôture."
              : "Only completed seasons appear here. The current season stays in the Arena until it closes."}
          </p>
        </div>
      </div>

      {data.closedSeasons.length === 0 ? (
        <div className="game-card p-10 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#3a3357] bg-[#141120] text-3xl">
            📜
          </div>
          <p className="text-lg font-bold text-white">
            {locale === "fr"
              ? "Aucune saison terminée pour le moment !"
              : "No finished seasons yet!"}
          </p>
          <p className="mt-1 text-sm font-semibold text-[#b6abc9]">
            {locale === "fr"
              ? "Dès que la saison en cours sera clôturée, son podium final et toutes ses semaines apparaîtront ici."
              : "Once the current season closes, its final podium and every week will appear here."}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {data.closedSeasons.map(({ season, standings, weeks }) => (
            <section key={season.season} className="game-card-gold space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
                    <Crown className="h-6 w-6 fill-[#f5b942] text-[#f5b942]" />
                    {pickLocalized(locale, season.title_fr, season.title_en)}
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-[#c2b8d9]">
                    {weeks.length}{" "}
                    {locale === "fr" ? "semaines jouées" : "weeks played"} •{" "}
                    {standings.length}{" "}
                    {locale === "fr" ? "joueurs classés" : "ranked players"}
                  </p>
                </div>
                <span className="rounded-full border border-[#94a3b8]/60 bg-[#94a3b8]/15 px-3 py-1 text-xs font-extrabold uppercase text-[#cbd5e1]">
                  {locale === "fr" ? "Terminée" : "Closed"}
                </span>
              </div>

              {/* Top 3 podium */}
              {standings.length > 0 && (
                <div className="grid gap-3 md:grid-cols-3">
                  {standings.slice(0, 3).map((row, idx) => (
                    <Link
                      key={row.profile.id}
                      href={`/players/${row.profile.id}`}
                      className={`flex items-center gap-3 rounded-2xl border-2 p-4 transition hover:-translate-y-0.5 ${
                        idx === 0
                          ? "border-[#f5b942] bg-[#3d3019]/70"
                          : "border-[#3a3357] bg-[#161324]"
                      }`}
                    >
                      <span className="text-2xl">{medals[idx]}</span>
                      <PlayerAvatar
                        name={row.displayName}
                        avatarUrl={row.profile.discord_avatar_url}
                        classSlug={row.displayClass}
                        size="sm"
                        crowned={idx === 0}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display font-bold text-white">
                          {row.displayName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <ClassChip classSlug={row.displayClass} locale={locale} />
                          {row.streak.isPerfectStreak && (
                            <span className="text-[11px] font-bold text-[#ffe29e]">
                              🔥 {row.streak.completedWeeks}/{row.streak.totalWeeks}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-base font-black text-[#f5b942] tabular-nums">
                        {row.points}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {/* Clickable weeks */}
              {weeks.length > 0 && (
                <div className="space-y-2 border-t-2 border-[#3a3357]/70 pt-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#9f95ba]">
                    {locale === "fr"
                      ? "Semaines de la saison"
                      : "Weeks in this season"}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {weeks.map((w) => {
                      const dName = w.dungeon
                        ? pickLocalized(locale, w.dungeon.name_fr, w.dungeon.name_en)
                        : w.challenge.title_fr;
                      return (
                        <Link
                          key={w.challenge.id}
                          href={`/?week=${w.challenge.id}`}
                          className="flex items-center gap-3 rounded-2xl border-2 border-[#322b4d] bg-[#161324] p-2.5 transition hover:border-[#f5b942]"
                        >
                          <BossAvatar
                            src={w.dungeon?.boss_image_url ?? null}
                            alt={dName}
                            sizeClass="h-10 w-10 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase text-[#ffe29e]">
                              Sem. {w.challenge.week_number}
                            </p>
                            <p className="truncate font-display text-xs font-bold text-white">
                              {dName}
                            </p>
                            <p className="truncate text-[10px] font-semibold text-[#b6abc9]">
                              {w.winnerName
                                ? `👑 ${w.winnerName} (${w.winnerScore} pts)`
                                : `${w.playerCount} joueurs`}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="game-card h-80 animate-pulse" />}>
      <HistoryContent />
    </Suspense>
  );
}
