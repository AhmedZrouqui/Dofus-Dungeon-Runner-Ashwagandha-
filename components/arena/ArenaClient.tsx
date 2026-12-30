"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Crown,
  Flame,
  History,
  ImageIcon,
  Lock,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Trophy,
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
import { ClassChangeModal } from "./ClassChangeModal";
import { SeasonSubscribeModal } from "./SeasonSubscribeModal";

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
    ranked,
    profilesById,
    dungeonsById,
    characterPresets,
    currentSeason,
    selectedSeason,
    isViewingArchivedSeason,
    weekSummaries,
    seasonRegistrations,
    currentSeasonRegistration,
    pendingClassChange,
    catchupStatus,
    streaksByProfileId,
  } = data;

  const [subscribeOpen, setSubscribeOpen] = useState(() =>
    Boolean(
      autoOpenJoin &&
        !isViewingArchivedSeason &&
        currentProfile &&
        !currentSeasonRegistration &&
        catchupStatus.canSubscribe,
    ),
  );
  const [classChangeOpen, setClassChangeOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [feedRuns, setFeedRuns] = useState<HydratedRun[]>(data.feedRuns);
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(
    null,
  );

  const countdown = useCountdownParts(selectedChallenge?.ends_at);
  const finishOrder = useMemo(() => getFinishOrder(feedRuns), [feedRuns]);

  const myStreak = currentProfile
    ? streaksByProfileId[currentProfile.id] ?? {
        completedWeeks: 0,
        totalWeeks: weekSummaries.filter(
          (w) => w.challenge.status === "closed" || w.challenge.status === "active",
        ).length,
        isPerfectStreak: false,
      }
    : null;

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

  const seasonHeaderCard = (
    <section className="game-card space-y-4 p-5 sm:p-6">
      {isViewingArchivedSeason && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#38bdf8]/50 bg-[#38bdf8]/10 px-3.5 py-2 text-xs font-bold text-[#bae6fd]">
          <span className="inline-flex items-center gap-1.5">
            <History className="h-4 w-4" />
            {locale === "fr"
              ? `Archive : ${selectedSeason.title_fr} (terminée)`
              : `Archive: ${selectedSeason.title_en} (closed)`}
          </span>
          <Link href="/history" className="inline-flex items-center gap-1 underline hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" />
            {locale === "fr" ? "Retour à l'Historique" : "Back to History"}
          </Link>
        </div>
      )}

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
              <Trophy className="h-6 w-6 text-[#f5b942]" />
              {pickLocalized(
                locale,
                selectedSeason.title_fr,
                selectedSeason.title_en,
              )}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                selectedSeason.status === "active"
                  ? "border-[#2ed573]/70 bg-[#2ed573]/15 text-[#9dffca]"
                  : "border-[#94a3b8]/60 bg-[#94a3b8]/15 text-[#cbd5e1]"
              }`}
            >
              {selectedSeason.status === "active"
                ? locale === "fr"
                  ? "En cours"
                  : "Active"
                : locale === "fr"
                  ? "Clôturée"
                  : "Closed"}
            </span>
            <span className="rounded-full border border-[#463e68] bg-[#141120] px-2.5 py-0.5 text-[11px] font-bold text-[#c2b8d9]">
              <Users className="mr-1 inline h-3 w-3 text-[#38bdf8]" />
              {seasonRegistrations.length}{" "}
              {locale === "fr" ? "inscrits" : "subscribed"}
            </span>
          </div>
          <p className="mt-1 text-xs font-semibold text-[#b6abc9]">
            {locale === "fr"
              ? "1 personnage verrouillé par saison • 1 changement de classe possible via demande admin."
              : "1 locked character per season • 1 class change allowed via admin request."}
          </p>
        </div>

        {/* Subscription / Locked Character CTA */}
        {!isViewingArchivedSeason && currentProfile && (
          <div className="flex flex-wrap items-center gap-2">
            {currentSeasonRegistration ? (
              <>
                <div className="inline-flex items-center gap-2 rounded-full border-2 border-[#f5b942]/60 bg-[#141120] px-3 py-1.5 text-xs font-bold text-white">
                  <Lock className="h-3.5 w-3.5 text-[#f5b942]" />
                  <span>{currentSeasonRegistration.dofus_name}</span>
                  <ClassChip
                    classSlug={currentSeasonRegistration.dofus_class}
                    locale={locale}
                  />
                </div>
                {myStreak && myStreak.totalWeeks > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border-2 px-3 py-1.5 font-mono text-xs font-extrabold tabular-nums ${
                      myStreak.isPerfectStreak
                        ? "border-[#f5b942]/70 bg-[#f5b942]/20 text-[#ffe29e]"
                        : "border-[#3a3357] bg-[#141120] text-[#c2b8d9]"
                    }`}
                  >
                    🔥 {myStreak.completedWeeks}/{myStreak.totalWeeks}{" "}
                    {locale === "fr" ? "sem." : "wk"}
                  </span>
                )}
                {pendingClassChange ? (
                  <span className="rounded-full border border-[#38bdf8]/60 bg-[#38bdf8]/15 px-3 py-1.5 text-xs font-extrabold text-[#bae6fd]">
                    ⏳{" "}
                    {locale === "fr"
                      ? "Changement en attente"
                      : "Change pending"}
                  </span>
                ) : currentSeasonRegistration.class_change_used ? (
                  <span className="rounded-full border border-[#463e68] bg-[#141120] px-3 py-1.5 text-[11px] font-bold text-[#9f95ba]">
                    {locale === "fr"
                      ? "Changement utilisé (1/1)"
                      : "Change used (1/1)"}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setClassChangeOpen(true)}
                    className="game-btn game-btn-ghost px-3 py-1.5 text-xs text-[#ffe29e]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {locale === "fr"
                      ? "Changer de classe (1/saison)"
                      : "Change class (1/season)"}
                  </button>
                )}
              </>
            ) : catchupStatus.canSubscribe ? (
              <button
                type="button"
                onClick={() => setSubscribeOpen(true)}
                className="game-btn game-btn-emerald px-5 py-2.5 text-sm"
              >
                🏆{" "}
                {locale === "fr"
                  ? `S'inscrire à la Saison ${currentSeason.season}`
                  : `Subscribe to Season ${currentSeason.season}`}
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="game-btn game-btn-ghost cursor-not-allowed px-4 py-2 text-xs opacity-70"
              >
                <Lock className="h-3.5 w-3.5 text-[#f5b942]" />
                {locale === "fr"
                  ? `Rattrapage requis (${catchupStatus.missingWeeks.length})`
                  : `Catch-up required (${catchupStatus.missingWeeks.length})`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Catch-up checklist for late joiners */}
      {!isViewingArchivedSeason &&
        currentProfile &&
        !currentSeasonRegistration &&
        !catchupStatus.canSubscribe && (
          <div className="rounded-2xl border-2 border-[#f5b942]/60 bg-[#2b2112]/80 p-4">
            <p className="text-sm font-extrabold text-[#ffe29e]">
              🎯{" "}
              {locale === "fr"
                ? `Tu arrives en retard ! Valide ces donjons des semaines précédentes pour débloquer ton inscription à la Saison ${currentSeason.season} (0 pt de saison sur les semaines clôturées) :`
                : `Joining late! Clear these past weeks' dungeons to unlock your Season ${currentSeason.season} registration (0 season pts for closed weeks):`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {catchupStatus.missingWeeks.map((week) => {
                const d = dungeonsById[week.dungeon_id];
                if (!d) return null;
                return (
                  <Link
                    key={week.id}
                    href={`/dungeons/${d.slug}`}
                    className="game-btn game-btn-gold px-3.5 py-2 text-xs"
                  >
                    Sem. {week.week_number} —{" "}
                    {pickLocalized(locale, d.name_fr, d.name_en)} →
                  </Link>
                );
              })}
            </div>
          </div>
        )}

      {/* Weeks of the season timeline */}
      {weekSummaries.length > 0 && (
        <div className="space-y-2 border-t-2 border-[#3a3357]/70 pt-4">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#9f95ba]">
            {locale === "fr"
              ? `Semaines de la ${selectedSeason.title_fr}`
              : `Weeks of ${selectedSeason.title_en}`}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {weekSummaries.map((w) => {
              const isSelected = selectedChallenge?.id === w.challenge.id;
              const isWeekActive = w.challenge.status === "active";
              const dName = w.dungeon
                ? pickLocalized(locale, w.dungeon.name_fr, w.dungeon.name_en)
                : w.challenge.title_fr;
              return (
                <Link
                  key={w.challenge.id}
                  href={`/?week=${w.challenge.id}`}
                  className={`flex items-center gap-3 rounded-2xl border-2 p-2.5 transition ${
                    isSelected
                      ? "border-[#f5b942] bg-[#f5b942]/15 shadow-[0_0_18px_-6px_rgba(245,185,66,0.65)]"
                      : isWeekActive
                        ? "border-[#2ed573]/60 bg-[#12241a] hover:border-[#2ed573]"
                        : "border-[#322b4d] bg-[#161324] hover:border-[#605689]"
                  }`}
                >
                  <BossAvatar
                    src={w.dungeon?.boss_image_url ?? null}
                    alt={dName}
                    sizeClass="h-11 w-11 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                      <span className="text-[#ffe29e]">
                        Sem. {w.challenge.week_number}
                      </span>
                      {isWeekActive ? (
                        <span className="rounded-full bg-[#2ed573]/25 px-1.5 py-0.5 text-[#9dffca]">
                          ● LIVE
                        </span>
                      ) : (
                        <span className="text-[#9f95ba]">
                          {locale === "fr" ? "Finie" : "Done"}
                        </span>
                      )}
                    </div>
                    <p className="truncate font-display text-xs font-bold text-white">
                      {dName}
                    </p>
                    <p className="truncate text-[10px] font-semibold text-[#b6abc9]">
                      {w.winnerName
                        ? `👑 ${w.winnerName} (${w.winnerScore} pts)`
                        : `${w.playerCount} ${locale === "fr" ? "joueurs" : "players"}`}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Season subscribed roster */}
      {seasonRegistrations.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t-2 border-[#3a3357]/70 pt-3">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#9f95ba]">
            {locale === "fr" ? "Roster de la saison :" : "Season roster:"}
          </span>
          {seasonRegistrations.map((reg) => {
            const st = streaksByProfileId[reg.profile_id];
            return (
              <Link
                key={reg.profile_id}
                href={`/players/${reg.profile_id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#463e68] bg-[#191529] py-0.5 pl-1 pr-2 text-[11px] font-bold text-white transition hover:border-[#f5b942]"
              >
                <PlayerAvatar
                  name={reg.dofus_name}
                  avatarUrl={reg.profile.discord_avatar_url}
                  classSlug={reg.dofus_class}
                  size="sm"
                />
                <span>{reg.dofus_name}</span>
                {reg.dofus_class && (
                  <ClassChip classSlug={reg.dofus_class} locale={locale} />
                )}
                {st?.isPerfectStreak && st.totalWeeks > 1 && (
                  <span title="Série parfaite">🔥</span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );

  if (!selectedChallenge || !dungeon) {
    return (
      <div className="space-y-6">
        {seasonHeaderCard}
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
        {currentProfile && (
          <SeasonSubscribeModal
            open={subscribeOpen}
            onClose={() => setSubscribeOpen(false)}
            seasonNumber={currentSeason.season}
            presets={characterPresets}
            initialName={currentProfile.dofus_name}
            initialClass={currentProfile.dofus_class}
            locale={locale}
          />
        )}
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
      {/* Season hub card (subscription + catch-up + weeks timeline) */}
      {seasonHeaderCard}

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
              currentSeasonRegistration ? (
                <button
                  type="button"
                  onClick={() => setSubmitOpen(true)}
                  className="game-btn game-btn-gold w-full py-2.5 text-base"
                >
                  <Flame className="h-4 w-4" />
                  {dict.arena.submitRunBtn}
                </button>
              ) : catchupStatus.canSubscribe ? (
                <button
                  type="button"
                  onClick={() => setSubscribeOpen(true)}
                  className="game-btn game-btn-emerald w-full py-2.5 text-sm"
                >
                  🏆{" "}
                  {locale === "fr"
                    ? `Inscris-toi (Saison ${currentSeason.season}) pour soumettre`
                    : `Subscribe (Season ${currentSeason.season}) to submit`}
                </button>
              ) : (
                <div className="rounded-xl border border-[#f5b942]/50 bg-[#2b2112]/80 px-3 py-2 text-center text-xs font-bold text-[#ffe29e]">
                  🔒{" "}
                  {locale === "fr"
                    ? "Termine le rattrapage ci-dessus avant de soumettre !"
                    : "Finish catch-up above before submitting!"}
                </div>
              )
            )}
          </div>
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

      {currentProfile && (
        <SeasonSubscribeModal
          open={subscribeOpen}
          onClose={() => {
            setSubscribeOpen(false);
            if (typeof window !== "undefined") {
              const u = new URL(window.location.href);
              if (u.searchParams.has("join")) {
                u.searchParams.delete("join");
                window.history.replaceState({}, "", `${u.pathname}${u.search}`);
              }
            }
          }}
          seasonNumber={currentSeason.season}
          presets={characterPresets}
          initialName={currentProfile.dofus_name}
          initialClass={currentProfile.dofus_class}
          locale={locale}
        />
      )}

      {currentSeasonRegistration && (
        <ClassChangeModal
          open={classChangeOpen}
          onClose={() => setClassChangeOpen(false)}
          registration={currentSeasonRegistration}
          locale={locale}
        />
      )}

      <SubmitRunModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        dungeon={dungeon}
        challenge={isActive ? selectedChallenge : null}
        defaultClass={
          currentSeasonRegistration?.dofus_class ??
          currentProfile?.dofus_class ??
          null
        }
        lockedSeasonCharacter={
          currentSeasonRegistration
            ? {
                dofus_name: currentSeasonRegistration.dofus_name,
                dofus_class: currentSeasonRegistration.dofus_class,
              }
            : null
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
