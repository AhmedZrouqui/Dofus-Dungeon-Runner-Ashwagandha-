import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Crown } from "lucide-react";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { ClassChip } from "@/components/ui/ClassChip";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { getPlayerProfileData } from "@/lib/data/queries";
import { formatDuration } from "@/lib/domain/time-parser";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function PlayerContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, { profile: viewer }] = await Promise.all([
    params,
    getCurrentAuthContext(),
  ]);
  const [data, locale] = await Promise.all([
    getPlayerProfileData(id),
    getServerLocale(viewer?.locale),
  ]);
  const dict = getDictionary(locale);

  if (!data.profile) {
    notFound();
  }

  const p = data.profile;
  const name = p.dofus_name || p.discord_nickname;

  return (
    <div className="space-y-6">
      <Link
        href="/leaderboard"
        className="game-btn game-btn-ghost px-3.5 py-1.5 text-sm"
      >
        <ArrowLeft className="h-4 w-4" />
        {dict.common.back}
      </Link>

      <section className="game-card-gold p-6 sm:p-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            <PlayerAvatar
              name={name}
              avatarUrl={p.discord_avatar_url}
              classSlug={p.dofus_class}
              size="lg"
              crowned={data.crowns.length > 0}
            />
            <div>
              <h1 className="text-3xl font-bold text-white">{name}</h1>
              <p className="text-sm font-semibold text-[#c2b8d9]">
                @{p.discord_username}
                {p.dofus_server ? ` • ${p.dofus_server}` : ""}
              </p>
              <div className="mt-2">
                <ClassChip classSlug={p.dofus_class} locale={locale} size="md" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: dict.player.statsPoints, val: data.points, color: "text-[#f5b942]" },
              { label: dict.player.statsWins, val: data.wins, color: "text-[#2ed573]" },
              { label: dict.player.statsCrowns, val: data.crowns.length, color: "text-[#ffe29e]" },
              { label: dict.player.statsDungeons, val: data.uniqueDungeons, color: "text-[#38bdf8]" },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border-2 border-[#3a3357] bg-[#141120] px-4 py-2.5 text-center"
              >
                <div className={`font-mono text-2xl font-black tabular-nums ${s.color}`}>
                  {s.val}
                </div>
                <div className="text-[11px] font-bold uppercase text-[#9f95ba]">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="game-card p-6">
          <h2 className="mb-4 text-xl font-bold text-white">
            🏅 {dict.player.badgesTitle}
          </h2>
          {data.badges.length === 0 ? (
            <p className="text-sm font-semibold text-[#9f95ba]">
              {dict.player.noBadges}
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {data.badges.map((b) => {
                const info = dict.badges[b.badge_key];
                return (
                  <div
                    key={b.id}
                    className="flex items-center gap-3 rounded-2xl border-2 border-[#f5b942]/40 bg-[#171426] p-3"
                  >
                    <span className="text-2xl">{info.emoji}</span>
                    <div>
                      <p className="font-display text-sm font-bold text-white">
                        {info.label}
                      </p>
                      <p className="text-xs font-semibold text-[#b6abc9]">
                        {info.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="game-card p-6">
          <h2 className="mb-4 flex items-center gap-2 text-xl font-bold text-white">
            <Crown className="h-5 w-5 fill-[#f5b942] text-[#f5b942]" />
            {dict.player.crownsTitle}
          </h2>
          {data.crowns.length === 0 ? (
            <p className="text-sm font-semibold text-[#9f95ba]">
              {dict.player.noCrowns}
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.crowns.map(({ dungeon, run }) => (
                <Link
                  key={dungeon.id}
                  href={`/dungeons/${dungeon.slug}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#3a3357] bg-[#171426] p-3 transition hover:border-[#f5b942]"
                >
                  <div className="flex items-center gap-3">
                    <BossAvatar
                      src={dungeon.boss_image_url}
                      alt={dungeon.boss_name_fr}
                      sizeClass="h-12 w-12"
                    />
                    <div>
                      <p className="font-display font-bold text-white">
                        {pickLocalized(locale, dungeon.name_fr, dungeon.name_en)}
                      </p>
                      <p className="text-xs font-semibold text-[#9f95ba]">
                        {dict.common.levelShort} {dungeon.level}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono text-sm font-bold tabular-nums">
                    <div className="text-[#f5b942]">
                      {formatDuration(run.duration_seconds)}
                    </div>
                    <div className="text-xs text-[#38bdf8]">{run.turns}T</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="game-card p-6">
        <h2 className="mb-4 text-xl font-bold text-white">
          📜 {dict.player.historyTitle}
        </h2>
        {data.recentRuns.length === 0 ? (
          <p className="text-sm font-semibold text-[#9f95ba]">
            {dict.player.noRuns}
          </p>
        ) : (
          <div className="space-y-2.5">
            {data.recentRuns.map((run) => (
              <div
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#322b4d] bg-[#171426] px-4 py-3"
              >
                <div>
                  <p className="font-display font-bold text-white">
                    {run.dungeon
                      ? pickLocalized(locale, run.dungeon.name_fr, run.dungeon.name_en)
                      : `#${run.dungeon_id}`}
                  </p>
                  {run.note && (
                    <p className="text-xs italic text-[#b6abc9]">« {run.note} »</p>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono text-sm font-bold tabular-nums">
                  <span className="text-[#f5b942]">
                    {formatDuration(run.duration_seconds)}
                  </span>
                  <span className="text-[#38bdf8]">{run.turns}T</span>
                  {run.score !== null && (
                    <span className="text-[#2ed573]">{run.score} pts</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function PlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<div className="game-card h-80 animate-pulse" />}>
      <PlayerContent params={params} />
    </Suspense>
  );
}
