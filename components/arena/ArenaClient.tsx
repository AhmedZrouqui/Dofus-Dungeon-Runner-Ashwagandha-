"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Clock,
  Crown,
  Flame,
  ImageIcon,
  MessageSquare,
  Sparkles,
  Swords,
  Users,
  Zap,
} from "lucide-react";
import type { ArenaData, HydratedRun } from "@/lib/data/queries";
import { getEffectiveScore, getFinishOrder } from "@/lib/domain/ranking";
import { getScoreTier } from "@/lib/domain/score";
import { formatDuration } from "@/lib/domain/time-parser";
import {
  REACTION_EMOJIS,
  type Locale,
  type Profile,
  type ReactionEmoji,
} from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { getScreenshotPublicUrl } from "@/lib/supabase/env";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { ClassChip } from "@/components/ui/ClassChip";
import { DifficultyChip } from "@/components/ui/DifficultyChip";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { ScreenshotLightbox } from "@/components/ui/ScreenshotLightbox";
import { SubmitRunModal } from "@/components/ui/SubmitRunModal";
import { JoinChallengeModal } from "./JoinChallengeModal";

interface ArenaClientProps {
  data: ArenaData;
  currentProfile: Profile | null;
  locale: Locale;
  autoOpenJoin?: boolean;
}

interface CountdownParts {
  days: number;
  hours: number;
  mins: number;
  secs: number;
  ended: boolean;
  urgent: boolean;
}

function useCountdownParts(endsAt: string | undefined): CountdownParts {
  const [parts, setParts] = useState<CountdownParts>({
    days: 0,
    hours: 0,
    mins: 0,
    secs: 0,
    ended: false,
    urgent: false,
  });

  useEffect(() => {
    if (!endsAt) return;
    function update() {
      const diff = Date.parse(endsAt!) - Date.now();
      if (diff <= 0) {
        setParts({ days: 0, hours: 0, mins: 0, secs: 0, ended: true, urgent: false });
        return;
      }
      setParts({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        mins: Math.floor((diff % 3600000) / 60000),
        secs: Math.floor((diff % 60000) / 1000),
        ended: false,
        urgent: diff <= 48 * 60 * 60 * 1000,
      });
    }
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  return parts;
}

export function ArenaClient({
  data,
  currentProfile,
  locale,
  autoOpenJoin = false,
}: ArenaClientProps) {
  const dict = getDictionary(locale);
  const {
    selectedChallenge,
    dungeon,
    challenges,
    ranked,
    profilesById,
    participantEntries,
    currentParticipant,
    characterPresets,
  } = data;

  const [joinOpen, setJoinOpen] = useState(() =>
    Boolean(
      autoOpenJoin &&
        selectedChallenge?.status === "active" &&
        currentProfile,
    ),
  );
  const [submitOpen, setSubmitOpen] = useState(false);
  const [feedRuns, setFeedRuns] = useState<HydratedRun[]>(data.feedRuns);
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(
    null,
  );

  const countdown = useCountdownParts(selectedChallenge?.ends_at);
  const finishOrder = useMemo(() => getFinishOrder(feedRuns), [feedRuns]);

  async function toggleReaction(runId: string, emoji: ReactionEmoji) {
    if (!currentProfile) return;
    setFeedRuns((prev) =>
      prev.map((run) => {
        if (run.id !== runId) return run;
        const existing = run.reactions.find((r) => r.emoji === emoji);
        if (existing) {
          const nextCount = existing.reactedByMe
            ? existing.count - 1
            : existing.count + 1;
          const nextReactions =
            nextCount <= 0
              ? run.reactions.filter((r) => r.emoji !== emoji)
              : run.reactions.map((r) =>
                  r.emoji === emoji
                    ? { ...r, count: nextCount, reactedByMe: !r.reactedByMe }
                    : r,
                );
          return { ...run, reactions: nextReactions };
        }
        return {
          ...run,
          reactions: [...run.reactions, { emoji, count: 1, reactedByMe: true }],
        };
      }),
    );

    await fetch(`/api/runs/${runId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
  }

  if (!selectedChallenge || !dungeon) {
    return (
      <div className="game-card mx-auto max-w-2xl p-10 text-center">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-[#f5b942] bg-[#f5b942]/15 text-4xl">
          😴
        </div>
        <h1 className="text-3xl font-bold text-white">
          {dict.arena.noActiveChallengeTitle}
        </h1>
        <p className="mt-2 text-base font-semibold text-[#c2b8d9]">
          {dict.arena.noActiveChallengeDesc}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dungeons" className="game-btn game-btn-gold px-5 py-2.5">
            {dict.arena.browseDungeons}
          </Link>
          {(currentProfile?.is_admin || data.isDemoMode) && (
            <Link href="/admin" className="game-btn game-btn-emerald px-5 py-2.5">
              {dict.arena.goToAdmin}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const isActive = selectedChallenge.status === "active";
  const top3 = ranked.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]];
  const challengeTitle = pickLocalized(
    locale,
    selectedChallenge.title_fr,
    selectedChallenge.title_en,
  );
  const firstFinisher = finishOrder.firstFinisherId
    ? profilesById[finishOrder.firstFinisherId]
    : null;
  const lastFinisher = finishOrder.lastFinisherId
    ? profilesById[finishOrder.lastFinisherId]
    : null;

  return (
    <div className="space-y-8">
      {/* Week switcher */}
      {challenges.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#9f95ba]">
            {dict.arena.weekSelector} :
          </span>
          {challenges.map((ch) => {
            const active = ch.id === selectedChallenge.id;
            return (
              <Link
                key={ch.id}
                href={`/?week=${ch.id}`}
                className={`game-btn px-3 py-1 text-xs ${
                  active ? "game-btn-gold" : "game-btn-ghost"
                }`}
              >
                S{ch.season} • Sem. {ch.week_number}
                {ch.status === "active" ? " 🔥" : ""}
              </Link>
            );
          })}
        </div>
      )}

      {/* Hero challenge card */}
      <section className="game-card-gold relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#f5b942]/15 blur-3xl" />

        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            <BossAvatar
              src={dungeon.boss_image_url}
              alt={pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
              sizeClass="h-28 w-28 sm:h-32 sm:w-32"
            />
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-0.5 text-xs font-black uppercase tracking-wide ${
                    isActive
                      ? "border-[#2ed573] bg-[#2ed573]/20 text-[#9dffca]"
                      : "border-[#94a3b8] bg-[#94a3b8]/15 text-[#cbd5e1]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isActive ? "animate-pulse bg-[#2ed573]" : "bg-[#94a3b8]"
                    }`}
                  />
                  {isActive ? dict.arena.liveBadge : dict.arena.closedBadge}
                </span>
                <span className="rounded-full border-2 border-[#f5b942]/60 bg-[#f5b942]/15 px-3 py-0.5 text-xs font-extrabold text-[#ffe29e]">
                  {dict.arena.seasonLabel} {selectedChallenge.season} •{" "}
                  {dict.arena.weekLabel} {selectedChallenge.week_number}
                </span>
                <span className="rounded-full border-2 border-[#38bdf8]/50 bg-[#38bdf8]/15 px-3 py-0.5 text-xs font-extrabold text-[#bae6fd]">
                  {dict.common.levelShort} {dungeon.level}
                </span>
                <DifficultyChip difficulty={dungeon.difficulty} size="md" />
              </div>

              <h1 className="text-3xl font-bold leading-tight text-white sm:text-4xl">
                {challengeTitle}
              </h1>
              <p className="mt-1 text-base font-bold text-[#e5dcf7]">
                {pickLocalized(locale, dungeon.name_fr, dungeon.name_en)} —{" "}
                <span className="text-[#f5b942]">
                  {pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
                </span>
              </p>

              {(selectedChallenge.twist_fr || selectedChallenge.twist_en) && (
                <div className="mt-3 inline-flex items-center gap-2 rounded-xl border-2 border-[#ff5c5c]/50 bg-[#ff5c5c]/15 px-3 py-1.5 text-sm font-bold text-[#ffd1d1]">
                  <Sparkles className="h-4 w-4 text-[#ff8787]" />
                  <span>
                    {dict.arena.twistPrefix} :{" "}
                    {pickLocalized(
                      locale,
                      selectedChallenge.twist_fr ?? "",
                      selectedChallenge.twist_en ?? "",
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-3 sm:min-w-[260px]">
            {/* 4-tile chunky countdown */}
            <div
              className={`rounded-2xl border-2 p-3 text-center ${
                countdown.urgent && isActive
                  ? "border-[#ff5c5c] bg-[#2a141c] shadow-[0_0_24px_-6px_rgba(255,92,92,0.55)]"
                  : "border-[#3a3357] bg-[#141120]"
              }`}
            >
              <p
                className={`mb-2 flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${
                  countdown.urgent && isActive ? "text-[#ff8787]" : "text-[#38bdf8]"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {isActive && !countdown.ended ? dict.arena.endsIn : dict.arena.ended}
              </p>
              {isActive && !countdown.ended ? (
                <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums">
                  {[
                    { val: countdown.days, lbl: dict.arena.daysShort },
                    { val: countdown.hours, lbl: dict.arena.hoursShort },
                    { val: countdown.mins, lbl: dict.arena.minsShort },
                    { val: countdown.secs, lbl: dict.arena.secsShort },
                  ].map((tile) => (
                    <div
                      key={tile.lbl}
                      className="rounded-xl border border-[#3a3357] bg-[#1e1a2e] px-1.5 py-1.5"
                    >
                      <div className="text-lg font-black leading-none text-white">
                        {String(tile.val).padStart(2, "0")}
                      </div>
                      <div className="mt-0.5 text-[9px] font-bold text-[#9f95ba]">
                        {tile.lbl}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-display text-sm font-bold text-[#c2b8d9]">
                  {dict.arena.ended}
                </p>
              )}
              <p className="mt-2 text-[11px] font-bold text-[#a599c0]">
                {dict.common.rankingMode[selectedChallenge.ranking_mode]}
              </p>
            </div>

            {isActive && currentProfile && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setJoinOpen(true)}
                  className={`game-btn w-full py-2.5 text-base ${
                    data.isJoined ? "game-btn-emerald" : "game-btn-sky"
                  }`}
                >
                  <Swords className="h-4 w-4" />
                  {data.isJoined ? dict.arena.joinedBtn : dict.arena.joinBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setSubmitOpen(true)}
                  className="game-btn game-btn-gold w-full py-2.5 text-base"
                >
                  <Flame className="h-4 w-4" />
                  {dict.arena.submitRunBtn}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Participants strip */}
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t-2 border-[#3a3357]/70 pt-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#c2b8d9]">
            <Users className="h-4 w-4 text-[#2ed573]" />
            {dict.arena.participantsTitle} ({participantEntries.length}) :
          </span>
          {participantEntries.length === 0 ? (
            <span className="text-xs font-semibold text-[#9f95ba]">
              {dict.arena.noParticipants}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {participantEntries.map((entry) => {
                const displayName =
                  entry.dofus_name ||
                  entry.profile.dofus_name ||
                  entry.profile.discord_nickname;
                return (
                  <Link
                    key={entry.profile.id}
                    href={`/players/${entry.profile.id}`}
                    className="inline-flex items-center gap-2 rounded-full border border-[#463e68] bg-[#191529] py-0.5 pl-1 pr-2.5 text-xs font-bold text-white transition hover:border-[#f5b942]"
                  >
                    <PlayerAvatar
                      name={displayName}
                      avatarUrl={entry.profile.discord_avatar_url}
                      classSlug={entry.dofus_class ?? entry.profile.dofus_class}
                      size="sm"
                    />
                    <span>{displayName}</span>
                    {(entry.dofus_class ?? entry.profile.dofus_class) && (
                      <ClassChip
                        classSlug={entry.dofus_class ?? entry.profile.dofus_class}
                        locale={locale}
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* First / Last Finisher fun strip */}
      {(firstFinisher || lastFinisher) && (
        <div className="game-card flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-4">
            {firstFinisher && (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#2ed573]/20 px-2.5 py-0.5 text-xs font-extrabold text-[#8cf5b7]">
                  <Zap className="h-3.5 w-3.5" />
                  {dict.arena.firstFinisher}
                </span>
                <span className="font-display font-bold text-white">
                  {firstFinisher.dofus_name || firstFinisher.discord_nickname}
                </span>
              </div>
            )}
            {lastFinisher && (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b942]/20 px-2.5 py-0.5 text-xs font-extrabold text-[#ffe29e]">
                  🐢 {dict.arena.lastFinisher}
                </span>
                <span className="font-display font-bold text-white">
                  {lastFinisher.dofus_name || lastFinisher.discord_nickname}
                </span>
              </div>
            )}
          </div>
          <p className="text-xs font-semibold italic text-[#9f95ba]">
            {dict.arena.finishOrderNote}
          </p>
        </div>
      )}

      {/* Top 3 Podium */}
      {ranked.length > 0 && (
        <section>
          <h2 className="mb-4 flex items-center gap-2 text-2xl font-bold text-white">
            <Crown className="h-6 w-6 fill-[#f5b942] text-[#f5b942]" />
            {dict.arena.podiumTitle}
          </h2>
          <div className="grid items-end gap-4 md:grid-cols-3">
            {podiumOrder.map((entry, idx) => {
              if (!entry) return <div key={`empty-${idx}`} className="hidden md:block" />;
              const p = profilesById[entry.profileId];
              const name = p?.dofus_name || p?.discord_nickname || dict.common.unknownPlayer;
              const isFirst = entry.rank === 1;
              const isSecond = entry.rank === 2;
              const medal = isFirst ? "🥇" : isSecond ? "🥈" : "🥉";
              const score = getEffectiveScore(entry.bestRun);
              const cardBorder = isFirst
                ? "border-[#f5b942] border-b-[#b97d10] bg-gradient-to-b from-[#3d3019] to-[#1e1a2e] md:pb-8"
                : isSecond
                  ? "border-[#cbd5e1] border-b-[#64748b] bg-gradient-to-b from-[#2b3042] to-[#1e1a2e]"
                  : "border-[#d97706] border-b-[#7c3f00] bg-gradient-to-b from-[#352418] to-[#1e1a2e]";

              return (
                <div
                  key={entry.profileId}
                  className={`flex flex-col items-center rounded-3xl border-2 border-b-[6px] p-5 text-center shadow-xl ${cardBorder} ${
                    isFirst ? "order-1 md:order-2" : isSecond ? "order-2 md:order-1" : "order-3"
                  }`}
                >
                  <span className="mb-2 text-2xl">{medal}</span>
                  <div className="mt-2">
                    <PlayerAvatar
                      name={name}
                      avatarUrl={p?.discord_avatar_url}
                      classSlug={entry.bestRun.dofus_class ?? p?.dofus_class}
                      size={isFirst ? "lg" : "md"}
                      crowned={isFirst}
                    />
                  </div>
                  <Link
                    href={`/players/${entry.profileId}`}
                    className="mt-3 font-display text-xl font-bold text-white hover:text-[#f5b942]"
                  >
                    {name}
                  </Link>
                  <div className="mt-1">
                    <ClassChip
                      classSlug={entry.bestRun.dofus_class ?? p?.dofus_class}
                      locale={locale}
                    />
                  </div>
                  <div className="mt-3 font-mono text-2xl font-black text-[#2ed573] tabular-nums">
                    {score}{" "}
                    <span className="text-xs font-bold text-[#9f95ba]">pts</span>
                  </div>
                  {(() => {
                    const tier = getScoreTier(score);
                    return (
                      <span
                        className="mt-1 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold"
                        style={{
                          borderColor: `${tier.color}88`,
                          backgroundColor: `${tier.color}22`,
                          color: "#fff9ed",
                        }}
                      >
                        {tier.emoji} {locale === "fr" ? tier.labelFr : tier.labelEn}
                      </span>
                    );
                  })()}
                  <div className="mt-1.5 flex flex-wrap justify-center gap-2 font-mono text-xs font-bold tabular-nums">
                    <span className="rounded-lg bg-[#141120] px-2.5 py-1 text-[#f5b942]">
                      {formatDuration(entry.bestRun.duration_seconds)}
                    </span>
                    <span className="rounded-lg bg-[#141120] px-2.5 py-1 text-[#38bdf8]">
                      {entry.bestRun.turns}
                      {dict.common.turnShort}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Personal best table + activity feed */}
      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <section className="game-card overflow-hidden p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-white">
              📊 {dict.arena.leaderboardTitle}
            </h2>
            <Link
              href="/leaderboard"
              className="game-btn game-btn-ghost px-3 py-1.5 text-xs text-[#ffe29e]"
            >
              🏆 {dict.leaderboard.title}
            </Link>
          </div>
          {ranked.length === 0 ? (
            <p className="rounded-2xl border-2 border-dashed border-[#3a3357] p-8 text-center font-bold text-[#c2b8d9]">
              {dict.arena.emptyRuns}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-[#3a3357] text-xs font-extrabold uppercase tracking-wider text-[#9f95ba]">
                    <th className="pb-2 pr-2">#</th>
                    <th className="pb-2 pr-2">{dict.leaderboard.playerCol}</th>
                    <th className="pb-2 pr-2 text-right">{dict.common.score}</th>
                    <th className="pb-2 pr-2 text-right">{dict.common.time}</th>
                    <th className="pb-2 pr-2 text-right">{dict.common.turns}</th>
                    <th className="pb-2 text-right">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2c2645]">
                  {ranked.map((entry) => {
                    const p = profilesById[entry.profileId];
                    const name =
                      p?.dofus_name ||
                      p?.discord_nickname ||
                      dict.common.unknownPlayer;
                    const proofUrl = getScreenshotPublicUrl(
                      entry.bestRun.screenshot_path,
                    );
                    const score = getEffectiveScore(entry.bestRun);
                    return (
                      <tr key={entry.profileId} className="hover:bg-[#2a2442]/50">
                        <td className="py-3 pr-2 font-display text-base font-bold text-[#f5b942]">
                          {entry.rank === 1 ? "👑" : entry.rank}
                        </td>
                        <td className="py-3 pr-2">
                          <Link
                            href={`/players/${entry.profileId}`}
                            className="flex items-center gap-2 font-bold text-white hover:text-[#f5b942]"
                          >
                            <PlayerAvatar
                              name={name}
                              avatarUrl={p?.discord_avatar_url}
                              classSlug={entry.bestRun.dofus_class ?? p?.dofus_class}
                              size="sm"
                            />
                            <div>
                              <div className="leading-tight">{name}</div>
                              <div className="text-[11px] font-semibold text-[#9f95ba]">
                                {entry.attemptCount} {dict.common.attempts} •{" "}
                                <span
                                  className={
                                    entry.bestRun.source === "discord"
                                      ? "text-[#8e9aff]"
                                      : "text-[#7dd3fc]"
                                  }
                                >
                                  {entry.bestRun.source === "discord"
                                    ? dict.common.sourceDiscord
                                    : dict.common.sourceWeb}
                                </span>
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="py-3 pr-2 text-right font-mono font-black text-[#2ed573] tabular-nums">
                          {score}
                        </td>
                        <td className="py-3 pr-2 text-right font-mono font-bold text-[#ffe29e] tabular-nums">
                          {formatDuration(entry.bestRun.duration_seconds)}
                        </td>
                        <td className="py-3 pr-2 text-right font-mono font-bold text-[#38bdf8] tabular-nums">
                          {entry.bestRun.turns}
                          {dict.common.turnShort}
                        </td>
                        <td className="py-3 text-right">
                          {proofUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: proofUrl,
                                  caption: `${name} — ${score} pts • ${formatDuration(entry.bestRun.duration_seconds)} • ${entry.bestRun.turns}T`,
                                })
                              }
                              className="game-btn game-btn-ghost px-2.5 py-1 text-xs"
                            >
                              <ImageIcon className="h-3.5 w-3.5 text-[#f5b942]" />
                            </button>
                          ) : (
                            <span className="text-[10px] font-semibold text-[#8e83ab]">
                              {dict.arena.archivedProof}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Activity Feed */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <MessageSquare className="h-5 w-5 text-[#2ed573]" />
            {dict.arena.feedTitle}
          </h2>

          {feedRuns.length === 0 ? (
            <div className="game-card p-6 text-center font-bold text-[#c2b8d9]">
              {dict.arena.emptyRuns}
            </div>
          ) : (
            <div className="space-y-3">
              {feedRuns.map((run) => {
                const name =
                  run.profile?.dofus_name ||
                  run.profile?.discord_nickname ||
                  dict.common.unknownPlayer;
                const score = getEffectiveScore(run);
                return (
                  <article key={run.id} className="game-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar
                          name={name}
                          avatarUrl={run.profile?.discord_avatar_url}
                          classSlug={run.dofus_class ?? run.profile?.dofus_class}
                          size="sm"
                        />
                        <div>
                          <Link
                            href={`/players/${run.profile_id}`}
                            className="font-display text-sm font-bold text-white hover:text-[#f5b942]"
                          >
                            {name}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold tabular-nums">
                            <span className="text-[#2ed573]">{score} pts</span>
                            <span className="text-[#605689]">•</span>
                            <span className="text-[#f5b942]">
                              {formatDuration(run.duration_seconds)}
                            </span>
                            <span className="text-[#605689]">•</span>
                            <span className="text-[#38bdf8]">
                              {run.turns}
                              {dict.common.turnShort}
                            </span>
                          </div>
                        </div>
                      </div>

                      {run.screenshotUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: run.screenshotUrl,
                              caption: `${name} — ${score} pts • ${formatDuration(run.duration_seconds)} • ${run.turns}T${run.note ? ` — "${run.note}"` : ""}`,
                            })
                          }
                          className="shrink-0 overflow-hidden rounded-xl border-2 border-[#3a3357] bg-[#141120] transition hover:border-[#f5b942] cursor-pointer"
                          title={dict.arena.viewScreenshot}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={run.screenshotUrl}
                            alt={name}
                            className="h-12 w-16 object-cover"
                          />
                        </button>
                      ) : (
                        <span className="shrink-0 rounded-lg border border-[#3a3357] bg-[#141120] px-2 py-1 text-[10px] font-bold text-[#8e83ab]">
                          {dict.arena.archivedProof}
                        </span>
                      )}
                    </div>

                    {run.note && (
                      <p className="mt-2.5 rounded-xl bg-[#161324] px-3 py-2 text-xs font-semibold italic text-[#d8cff0]">
                        « {run.note} »
                      </p>
                    )}

                    {/* Bouncy reaction pills */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {REACTION_EMOJIS.map((emoji) => {
                        const meta = run.reactions.find((r) => r.emoji === emoji);
                        const count = meta?.count ?? 0;
                        const active = meta?.reactedByMe ?? false;
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => toggleReaction(run.id, emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border-2 px-2 py-0.5 text-xs font-extrabold transition active:scale-90 cursor-pointer ${
                              active
                                ? "border-[#f5b942] bg-[#f5b942]/25 text-white"
                                : "border-[#3a3357] bg-[#161324] text-[#b6abc9] hover:border-[#605689]"
                            }`}
                          >
                            <span>{emoji}</span>
                            {count > 0 && <span className="tabular-nums">{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <JoinChallengeModal
        open={joinOpen}
        onClose={() => {
          setJoinOpen(false);
          if (typeof window !== "undefined") {
            const u = new URL(window.location.href);
            if (u.searchParams.has("join")) {
              u.searchParams.delete("join");
              window.history.replaceState({}, "", `${u.pathname}${u.search}`);
            }
          }
        }}
        challengeId={selectedChallenge.id}
        challengeTitle={challengeTitle}
        presets={characterPresets}
        initialName={currentParticipant?.dofus_name ?? currentProfile?.dofus_name}
        initialClass={currentParticipant?.dofus_class ?? currentProfile?.dofus_class}
        isAlreadyJoined={data.isJoined}
        locale={locale}
      />

      <SubmitRunModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        dungeon={dungeon}
        challenge={isActive ? selectedChallenge : null}
        defaultClass={
          currentParticipant?.dofus_class ?? currentProfile?.dofus_class ?? null
        }
        locale={locale}
      />

      <ScreenshotLightbox
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
