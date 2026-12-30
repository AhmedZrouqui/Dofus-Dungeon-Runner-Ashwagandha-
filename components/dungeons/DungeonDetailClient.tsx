"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Crown, Flame, ImageIcon, Skull, Star } from "lucide-react";
import type { HydratedRun } from "@/lib/data/queries";
import {
  DIFFICULTY_LEVELS,
  IMPOSSIBLE_DIFFICULTY,
  getDifficultyInfo,
} from "@/lib/domain/difficulty";
import { formatDuration } from "@/lib/domain/time-parser";
import type { Dungeon, Locale, Profile, WeeklyChallenge } from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { BossAvatar } from "@/components/ui/BossAvatar";
import { ClassChip } from "@/components/ui/ClassChip";
import { DifficultyChip } from "@/components/ui/DifficultyChip";
import { PlayerAvatar } from "@/components/ui/PlayerAvatar";
import { ScreenshotLightbox } from "@/components/ui/ScreenshotLightbox";
import { SubmitRunModal } from "@/components/ui/SubmitRunModal";

interface DungeonDetailClientProps {
  dungeon: Dungeon;
  crownRun: HydratedRun | null;
  runs: HydratedRun[];
  activeChallenge: WeeklyChallenge | null;
  catchupForSeason?: number | null;
  currentProfile: Profile | null;
  locale: Locale;
}

export function DungeonDetailClient({
  dungeon,
  crownRun,
  runs,
  activeChallenge,
  catchupForSeason = null,
  currentProfile,
  locale,
}: DungeonDetailClientProps) {
  const router = useRouter();
  const dict = getDictionary(locale);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(
    null,
  );
  const [difficulty, setDifficulty] = useState<number | null>(
    dungeon.difficulty ?? null,
  );
  const [hoveredStar, setHoveredStar] = useState<number | null>(null);
  const [savingDiff, setSavingDiff] = useState(false);
  const [diffFeedback, setDiffFeedback] = useState<string | null>(null);

  const previewDiff = getDifficultyInfo(hoveredStar ?? difficulty);

  async function saveDifficulty(next: number | null) {
    setSavingDiff(true);
    setDiffFeedback(null);
    try {
      const res = await fetch(`/api/dungeons/${dungeon.id}/difficulty`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ difficulty: next }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setDiffFeedback(err.error ?? "Erreur");
        return;
      }
      setDifficulty(next);
      setDiffFeedback(
        locale === "fr" ? "Difficulté sauvegardée !" : "Difficulty saved!",
      );
      router.refresh();
    } finally {
      setSavingDiff(false);
    }
  }

  const crownName =
    crownRun?.profile?.dofus_name ||
    crownRun?.profile?.discord_nickname ||
    dict.common.unknownPlayer;

  return (
    <div className="space-y-6">
      <Link
        href="/dungeons"
        className="game-btn game-btn-ghost px-3.5 py-1.5 text-sm"
      >
        <ArrowLeft className="h-4 w-4" />
        {dict.common.back}
      </Link>

      {catchupForSeason !== null && (
        <div className="game-card-gold flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <p className="text-sm font-bold text-[#ffe29e]">
            🎯{" "}
            {locale === "fr"
              ? `Donjon requis pour débloquer ton inscription à la Saison ${catchupForSeason} ! Soumets une run ici pour le valider (0 pt de saison sur les semaines clôturées).`
              : `Required dungeon to unlock your Season ${catchupForSeason} registration! Submit a run here to clear it (0 season pts for closed weeks).`}
          </p>
          <button
            type="button"
            onClick={() => setSubmitOpen(true)}
            className="game-btn game-btn-emerald px-4 py-2 text-xs"
          >
            {locale === "fr" ? "Valider ce donjon" : "Clear this dungeon"}
          </button>
        </div>
      )}

      <section className="game-card-gold p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-5">
            <BossAvatar
              src={dungeon.boss_image_url}
              alt={pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
              sizeClass="h-28 w-28"
            />
            <div>
              <div className="mb-1 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#38bdf8]/20 px-3 py-0.5 text-xs font-extrabold text-[#7dd3fc]">
                  {dict.common.levelShort} {dungeon.level}
                </span>
                <span className="rounded-full bg-[#2a2442] px-3 py-0.5 text-xs font-bold text-[#d8cff0]">
                  {pickLocalized(locale, dungeon.area_fr, dungeon.area_en)}
                </span>
                <DifficultyChip difficulty={difficulty} size="md" />
              </div>
              <h1 className="text-3xl font-bold text-white">
                {pickLocalized(locale, dungeon.name_fr, dungeon.name_en)}
              </h1>
              <p className="mt-1 text-base font-bold text-[#f5b942]">
                {dict.dungeons.bossLabel} :{" "}
                {pickLocalized(locale, dungeon.boss_name_fr, dungeon.boss_name_en)}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:min-w-[220px]">
            {crownRun ? (
              <div className="rounded-2xl border-2 border-[#f5b942] bg-[#141120] p-3.5 text-center">
                <p className="flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#f5b942]">
                  <Crown className="h-4 w-4 fill-[#f5b942]" />
                  {dict.dungeons.crownHolder}
                </p>
                <p className="mt-1 font-display text-lg font-bold text-white">
                  {crownName}
                </p>
                <p className="font-mono text-sm font-bold text-[#2ed573] tabular-nums">
                  {formatDuration(crownRun.duration_seconds)} • {crownRun.turns}T
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-[#463e68] bg-[#141120] p-3.5 text-center text-sm font-bold text-[#c2b8d9]">
                {dict.dungeons.noCrownYet}
              </div>
            )}

            {currentProfile && (
              <button
                type="button"
                onClick={() => setSubmitOpen(true)}
                className="game-btn game-btn-gold w-full py-2.5 text-base"
              >
                <Flame className="h-4 w-4" />
                {dict.dungeons.attemptCrownBtn}
              </button>
            )}
          </div>
        </div>
      </section>

      {currentProfile?.is_admin && (
        <section className="game-card p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Star className="h-5 w-5 fill-[#f5b942] text-[#f5b942]" />
                {locale === "fr" ? "Difficulté du donjon (Admin)" : "Dungeon Difficulty (Admin)"}
              </h2>
              <p className="text-xs font-semibold text-[#b6abc9]">
                {previewDiff
                  ? previewDiff.isImpossible
                    ? `💀 ${previewDiff.label} — Boss Final`
                    : `${previewDiff.stars}/10 — ${previewDiff.label}`
                  : locale === "fr"
                    ? "Non définie — clique sur une étoile (ou 💀) pour noter ce donjon."
                    : "Unset — click a star (or 💀) to rate this dungeon."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 rounded-2xl border-2 border-[#3a3357] bg-[#141120] px-2.5 py-1.5"
                onMouseLeave={() => setHoveredStar(null)}
              >
                {DIFFICULTY_LEVELS.map((lvl) => {
                  const selectedVal = hoveredStar ?? difficulty ?? 0;
                  const active =
                    selectedVal === IMPOSSIBLE_DIFFICULTY
                      ? true
                      : selectedVal >= lvl.stars;
                  const activeColor = previewDiff?.color ?? lvl.color;
                  return (
                    <button
                      key={lvl.stars}
                      type="button"
                      disabled={savingDiff}
                      title={`${lvl.stars}/10 — ${lvl.label}`}
                      onMouseEnter={() => setHoveredStar(lvl.stars)}
                      onClick={() => setDifficulty(lvl.stars)}
                      className="transition hover:scale-125 cursor-pointer"
                    >
                      <Star
                        className="h-5 w-5"
                        style={{
                          fill: active ? activeColor : "transparent",
                          color: active ? activeColor : "#5b527a",
                        }}
                      />
                    </button>
                  );
                })}
                <span className="mx-1 h-5 w-px bg-[#3a3357]" aria-hidden="true" />
                <button
                  type="button"
                  disabled={savingDiff}
                  title="IMPOSSIBLE — Boss Final"
                  onMouseEnter={() => setHoveredStar(IMPOSSIBLE_DIFFICULTY)}
                  onClick={() => setDifficulty(IMPOSSIBLE_DIFFICULTY)}
                  className={`rounded-lg p-0.5 transition hover:scale-125 cursor-pointer ${
                    (hoveredStar ?? difficulty) === IMPOSSIBLE_DIFFICULTY
                      ? "bg-[#881337] text-[#fda4af] shadow-[0_0_12px_rgba(244,63,94,0.85)]"
                      : "text-[#8e83ab] hover:text-[#fb7185]"
                  }`}
                >
                  <Skull className="h-5 w-5" />
                </button>
              </div>

              {difficulty !== null && (
                <button
                  type="button"
                  disabled={savingDiff}
                  onClick={() => void saveDifficulty(null)}
                  className="game-btn game-btn-ghost px-3 py-1.5 text-xs"
                >
                  {locale === "fr" ? "Effacer" : "Clear"}
                </button>
              )}

              <button
                type="button"
                disabled={savingDiff}
                onClick={() => void saveDifficulty(difficulty)}
                className="game-btn game-btn-emerald px-4 py-1.5 text-xs"
              >
                {savingDiff ? dict.common.loading : dict.common.save}
              </button>
            </div>
          </div>
          {diffFeedback && (
            <p className="mt-2 text-xs font-bold text-[#8cf5b7]">{diffFeedback}</p>
          )}
        </section>
      )}

      <section className="game-card p-6">
        <h2 className="mb-4 text-xl font-bold text-white">
          📜 {dict.dungeons.recordHistoryTitle} ({runs.length})
        </h2>
        {runs.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-[#3a3357] p-8 text-center font-bold text-[#c2b8d9]">
            {dict.arena.emptyRuns}
          </p>
        ) : (
          <div className="space-y-3">
            {runs.map((run, idx) => {
              const name =
                run.profile?.dofus_name ||
                run.profile?.discord_nickname ||
                dict.common.unknownPlayer;
              return (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#322b4d] bg-[#171426] p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 text-center font-display text-lg font-bold text-[#f5b942]">
                      {idx === 0 ? "👑" : `#${idx + 1}`}
                    </span>
                    <PlayerAvatar
                      name={name}
                      avatarUrl={run.profile?.discord_avatar_url}
                      classSlug={run.dofus_class ?? run.profile?.dofus_class}
                      size="sm"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/players/${run.profile_id}`}
                          className="font-display font-bold text-white hover:text-[#f5b942]"
                        >
                          {name}
                        </Link>
                        <ClassChip
                          classSlug={run.dofus_class ?? run.profile?.dofus_class}
                          locale={locale}
                        />
                      </div>
                      {run.note && (
                        <p className="mt-0.5 text-xs italic text-[#b6abc9]">
                          « {run.note} »
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono text-sm font-bold tabular-nums">
                      <div className="text-[#f5b942]">
                        {formatDuration(run.duration_seconds)}
                      </div>
                      <div className="text-xs text-[#38bdf8]">
                        {run.turns}T
                        {run.score !== null ? ` • ${run.score} pts` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: run.screenshotUrl,
                          caption: `${name} — ${formatDuration(run.duration_seconds)} • ${run.turns}T`,
                        })
                      }
                      className="game-btn game-btn-ghost px-3 py-1.5 text-xs"
                    >
                      <ImageIcon className="h-4 w-4 text-[#f5b942]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <SubmitRunModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        dungeon={dungeon}
        challenge={catchupForSeason !== null ? null : activeChallenge}
        defaultClass={currentProfile?.dofus_class ?? null}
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
