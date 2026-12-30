import Link from "next/link";
import { Suspense } from "react";
import { Crown, Flame, Trophy } from "lucide-react";
import { ClassChip } from "@/components/ui/ClassChip";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { getSeasonLeaderboardData } from "@/lib/data/queries";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function LeaderboardContent() {
  const [{ profile }, data] = await Promise.all([
    getCurrentAuthContext(),
    getSeasonLeaderboardData(),
  ]);
  const locale = await getServerLocale(profile?.locale);
  const dict = getDictionary(locale);

  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="space-y-8">
      <div className="game-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h1 className="flex items-center gap-2.5 text-3xl font-bold text-white">
            <Trophy className="h-8 w-8 text-[#f5b942]" />
            {dict.leaderboard.title} —{" "}
            {pickLocalized(locale, data.season.title_fr, data.season.title_en)}
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
            {locale === "fr"
              ? "Cumul exact des meilleurs scores de chaque semaine de la saison."
              : "Exact sum of each player's best run score from every week of the season."}
          </p>
        </div>
        {data.hasActiveWeekLive && (
          <span className="inline-flex items-center gap-2 rounded-full border-2 border-[#2ed573] bg-[#2ed573]/15 px-3.5 py-1 text-xs font-extrabold text-[#9dffca]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#2ed573]" />
            {locale === "fr"
              ? `En direct • inclut la Semaine ${data.activeWeekNumber} (${data.totalWeeks} sem.)`
              : `Live • includes Week ${data.activeWeekNumber} (${data.totalWeeks} wk)`}
          </span>
        )}
      </div>

      {data.standings.length === 0 ? (
        <div className="game-card p-10 text-center font-bold text-[#c2b8d9]">
          {dict.leaderboard.emptySeason}
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {data.standings.slice(0, 3).map((row, idx) => (
              <Link
                key={row.profile.id}
                href={`/players/${row.profile.id}`}
                className={`flex flex-col items-center rounded-3xl border-2 border-b-[6px] p-6 text-center transition hover:-translate-y-1 ${
                  idx === 0
                    ? "border-[#f5b942] border-b-[#b97d10] bg-gradient-to-b from-[#3d3019] to-[#1e1a2e]"
                    : "border-[#3a3357] border-b-[#1a162a] bg-gradient-to-b from-[#25203a] to-[#1c182c]"
                }`}
              >
                <span className="mb-3 text-3xl">{medals[idx]}</span>
                <PlayerAvatar
                  name={row.displayName}
                  avatarUrl={row.profile.discord_avatar_url}
                  classSlug={row.displayClass}
                  size={idx === 0 ? "lg" : "md"}
                  crowned={idx === 0}
                />
                <h2 className="mt-3 font-display text-xl font-bold text-white">
                  {row.displayName}
                </h2>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                  <ClassChip classSlug={row.displayClass} locale={locale} />
                  {row.streak.totalWeeks > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                        row.streak.isPerfectStreak
                          ? "border-[#f5b942]/70 bg-[#f5b942]/20 text-[#ffe29e]"
                          : "border-[#3a3357] bg-[#161324] text-[#c2b8d9]"
                      }`}
                    >
                      <Flame className="h-3 w-3 text-[#fb923c]" />
                      {row.streak.completedWeeks}/{row.streak.totalWeeks}
                    </span>
                  )}
                </div>
                <p className="mt-3 font-mono text-2xl font-black text-[#f5b942] tabular-nums">
                  {row.points} pts
                </p>
                {row.livePoints > 0 && (
                  <p className="text-[11px] font-extrabold text-[#2ed573]">
                    (+{row.livePoints} {locale === "fr" ? "en cours" : "live"})
                  </p>
                )}
                <p className="mt-1 text-xs font-bold text-[#c2b8d9]">
                  🥇 {row.wins} • 🏅 {row.podiums} • 👑 {row.crowns}
                </p>
              </Link>
            ))}
          </div>

          <div className="game-card overflow-x-auto p-5 sm:p-6">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b-2 border-[#3a3357] text-xs font-extrabold uppercase tracking-wider text-[#9f95ba]">
                  <th className="pb-3 pr-2">#</th>
                  <th className="pb-3 pr-2">{dict.leaderboard.playerCol}</th>
                  <th className="pb-3 pr-2 text-right">{dict.leaderboard.pointsCol}</th>
                  <th className="pb-3 pr-2 text-right">{dict.leaderboard.streakCol}</th>
                  <th className="pb-3 pr-2 text-right">{dict.leaderboard.winsCol}</th>
                  <th className="pb-3 pr-2 text-right">{dict.leaderboard.podiumsCol}</th>
                  <th className="pb-3 pr-2 text-right">{dict.leaderboard.crownsCol}</th>
                  <th className="pb-3 text-right">{dict.leaderboard.uniqueCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2c2645]">
                {data.standings.map((row, idx) => (
                  <tr key={row.profile.id} className="hover:bg-[#2a2442]/50">
                    <td className="py-3 pr-2 font-display text-base font-bold text-[#f5b942]">
                      {medals[idx] ?? idx + 1}
                    </td>
                    <td className="py-3 pr-2">
                      <Link
                        href={`/players/${row.profile.id}`}
                        className="flex items-center gap-2.5 font-bold text-white hover:text-[#f5b942]"
                      >
                        <PlayerAvatar
                          name={row.displayName}
                          avatarUrl={row.profile.discord_avatar_url}
                          classSlug={row.displayClass}
                          size="sm"
                        />
                        <span>{row.displayName}</span>
                        <ClassChip classSlug={row.displayClass} locale={locale} />
                      </Link>
                    </td>
                    <td className="py-3 pr-2 text-right font-mono font-black text-[#f5b942] tabular-nums">
                      <div>{row.points}</div>
                      {row.livePoints > 0 && (
                        <div className="text-[10px] font-extrabold text-[#2ed573]">
                          +{row.livePoints} live
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-2 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
                          row.streak.isPerfectStreak
                            ? "border-[#f5b942]/70 bg-[#f5b942]/20 text-[#ffe29e]"
                            : "border-[#3a3357] bg-[#161324] text-[#b6abc9]"
                        }`}
                      >
                        {row.streak.isPerfectStreak ? "🔥" : ""}{" "}
                        {row.streak.completedWeeks}/{row.streak.totalWeeks}
                      </span>
                    </td>
                    <td className="py-3 pr-2 text-right font-mono font-bold text-[#2ed573] tabular-nums">
                      {row.wins}
                    </td>
                    <td className="py-3 pr-2 text-right font-mono font-bold text-[#38bdf8] tabular-nums">
                      {row.podiums}
                    </td>
                    <td className="py-3 pr-2 text-right font-mono font-bold text-[#ffe29e] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Crown className="h-3.5 w-3.5 fill-[#f5b942] text-[#f5b942]" />
                        {row.crowns}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono font-bold text-[#c2b8d9] tabular-nums">
                      {row.uniqueDungeons}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  return (
    <Suspense fallback={<div className="game-card h-80 animate-pulse" />}>
      <LeaderboardContent />
    </Suspense>
  );
}
