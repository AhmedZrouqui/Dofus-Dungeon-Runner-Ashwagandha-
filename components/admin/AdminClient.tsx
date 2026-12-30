"use client";

import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BellRing,
  Check,
  Flag,
  HardDrive,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Swords,
  Trash2,
  X,
} from "lucide-react";
import type { HydratedClassChangeRequest, HydratedRun } from "@/lib/data/queries";
import { getNextMonday2359Utc } from "@/lib/domain/progression";
import { formatDuration } from "@/lib/domain/time-parser";
import type {
  CharacterPreset,
  Dungeon,
  Locale,
  Profile,
  RankingMode,
  Season,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";
import { JoinChallengeModal } from "@/components/arena/JoinChallengeModal";
import { ClassChip } from "@/components/ui/ClassChip";
import { DestinyWheel } from "@/components/wheel/DestinyWheel";
import { DiscordImportPanel } from "./DiscordImportPanel";

interface AdminClientProps {
  dungeons: Dungeon[];
  activeChallenge: WeeklyChallenge | null;
  recentRuns: HydratedRun[];
  recentDungeonIds: number[];
  nextWeekNumber: number;
  currentProfile: Profile | null;
  characterPresets: CharacterPreset[];
  locale: Locale;
  isDemoMode: boolean;
  defaultImportChannelId: string;
  currentSeason: Season;
  pendingClassChangeRequests: HydratedClassChangeRequest[];
}

function defaultEndsAtInput() {
  const dt = getNextMonday2359Utc();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`;
}

export function AdminClient({
  dungeons,
  activeChallenge,
  recentRuns,
  recentDungeonIds,
  nextWeekNumber,
  currentProfile,
  characterPresets,
  locale,
  isDemoMode,
  defaultImportChannelId,
  currentSeason,
  pendingClassChangeRequests,
}: AdminClientProps) {
  const router = useRouter();
  const dict = getDictionary(locale);

  const [dungeonId, setDungeonId] = useState<number>(
    activeChallenge?.dungeon_id ?? dungeons[0]?.id ?? 1,
  );
  const [season, setSeason] = useState(String(activeChallenge?.season ?? 1));
  const [weekNumber, setWeekNumber] = useState(
    String(activeChallenge?.week_number ?? nextWeekNumber),
  );
  const [titleFr, setTitleFr] = useState(activeChallenge?.title_fr ?? "");
  const [titleEn, setTitleEn] = useState(activeChallenge?.title_en ?? "");
  const [twistFr, setTwistFr] = useState(activeChallenge?.twist_fr ?? "");
  const [twistEn, setTwistEn] = useState(activeChallenge?.twist_en ?? "");
  const [rankingMode, setRankingMode] = useState<RankingMode>(
    activeChallenge?.ranking_mode ?? "score",
  );
  const [endsAt, setEndsAt] = useState(
    activeChallenge
      ? activeChallenge.ends_at.slice(0, 16)
      : defaultEndsAtInput(),
  );
  const [autoOpenJoin, setAutoOpenJoin] = useState(false);

  const [postCreateChallenge, setPostCreateChallenge] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [joinModalTarget, setJoinModalTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function handleSelectFromWheel(dungeon: Dungeon) {
    setDungeonId(dungeon.id);
    if (!activeChallenge) {
      setTitleFr(`Défi : ${dungeon.name_fr}`);
      setTitleEn(`Challenge: ${dungeon.name_en}`);
    }
    setFeedback({
      type: "ok",
      text:
        locale === "fr"
          ? `Roue arrêtée sur ${dungeon.name_fr} ! Formulaire pré-rempli.`
          : `Wheel landed on ${dungeon.name_en}! Form prefilled.`,
    });
  }

  async function handleSaveChallenge(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      const isUpdating = Boolean(activeChallenge);
      const res = await fetch("/api/admin/challenges", {
        method: isUpdating ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isUpdating
            ? {
                id: activeChallenge!.id,
                title_fr: titleFr,
                title_en: titleEn || titleFr,
                twist_fr: twistFr || null,
                twist_en: twistEn || null,
                ranking_mode: rankingMode,
                ends_at: new Date(endsAt).toISOString(),
              }
            : {
                dungeon_id: dungeonId,
                season: Number(season),
                week_number: Number(weekNumber),
                title_fr: titleFr,
                title_en: titleEn || titleFr,
                twist_fr: twistFr || null,
                twist_en: twistEn || null,
                ranking_mode: rankingMode,
                ends_at: new Date(endsAt).toISOString(),
              },
        ),
      });

      const data = (await res.json()) as {
        error?: string;
        challenge?: WeeklyChallenge;
      };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Erreur" });
        return;
      }

      void confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.6 },
        colors: ["#2ed573", "#f5b942", "#38bdf8"],
      });
      setFeedback({ type: "ok", text: dict.admin.launchSuccess });

      // Separate event creation and joining: offer explicit prompt or auto-open modal
      if (!isUpdating && data.challenge) {
        const createdTarget = {
          id: data.challenge.id,
          title: pickLocalized(
            locale,
            data.challenge.title_fr,
            data.challenge.title_en,
          ),
        };
        if (autoOpenJoin) {
          setJoinModalTarget(createdTarget);
        } else {
          setPostCreateChallenge(createdTarget);
        }
      }

      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseWeek() {
    if (!activeChallenge) return;
    if (!window.confirm(dict.admin.closeWeekConfirm)) return;
    setBusy(true);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/admin/challenges/${activeChallenge.id}/close`,
        { method: "POST" },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Erreur" });
        return;
      }
      void confetti({
        particleCount: 160,
        spread: 110,
        origin: { y: 0.5 },
        colors: ["#f5b942", "#ff5c5c", "#2ed573", "#ffffff"],
      });
      setFeedback({ type: "ok", text: dict.admin.closeSuccess });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoRollover() {
    const confirmMsg =
      locale === "fr"
        ? "Clôturer cette semaine et lancer automatiquement le prochain donjon (+0/+1★) jusqu'à lundi 23:59 UTC ?"
        : "Close this week and auto-launch the next dungeon (+0/+1★) until Monday 23:59 UTC?";
    if (!window.confirm(confirmMsg)) return;
    setBusy(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/cron/weekly-rollover?force=1", {
        method: "POST",
      });
      const data = (await res.json()) as {
        rolledOver?: boolean;
        reason?: string;
        error?: string;
        nextDungeon?: { name_fr: string; difficulty?: number | null };
      };
      if (!res.ok || !data.rolledOver) {
        setFeedback({
          type: "err",
          text:
            data.error ??
            (data.reason === "no_eligible_dungeon"
              ? "Aucun donjon noté (1–10★) disponible pour la progression."
              : "Impossible de lancer la rotation automatique."),
        });
        return;
      }

      void confetti({
        particleCount: 160,
        spread: 110,
        origin: { y: 0.5 },
        colors: ["#f5b942", "#2ed573", "#38bdf8", "#ffffff"],
      });
      setFeedback({
        type: "ok",
        text: `🎉 Rotation terminée ! Nouveau défi lancé : ${data.nextDungeon?.name_fr ?? ""}${data.nextDungeon?.difficulty ? ` (${data.nextDungeon.difficulty}/10★)` : ""} jusqu'à lundi 23:59 UTC !`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSendReminder() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/cron/reminders?force=1", {
        method: "POST",
      });
      const data = (await res.json()) as { sent?: boolean; error?: string };
      if (!res.ok || !data.sent) {
        setFeedback({
          type: "err",
          text: data.error ?? "Impossible d'envoyer le rappel.",
        });
        return;
      }
      setFeedback({ type: "ok", text: dict.admin.reminderSent });
    } finally {
      setBusy(false);
    }
  }

  async function handleCleanupStorage() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/storage/cleanup", { method: "POST" });
      const data = (await res.json()) as {
        deletedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Erreur" });
        return;
      }
      setFeedback({
        type: "ok",
        text: `🧹 ${data.deletedCount ?? 0} ${dict.admin.cleanupSuccess}`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRun(runId: string) {
    if (!window.confirm(dict.admin.deleteRunConfirm)) return;
    const res = await fetch(`/api/runs/${runId}`, { method: "DELETE" });
    if (res.ok) {
      router.refresh();
    }
  }

  async function handleClassChangeAction(id: string, action: "approve" | "reject") {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/class-change/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Erreur" });
        return;
      }
      setFeedback({
        type: "ok",
        text:
          action === "approve"
            ? locale === "fr"
              ? "Changement de classe approuvé (1/1 utilisé pour cette saison)."
              : "Class change approved (1/1 used for this season)."
            : locale === "fr"
              ? "Demande refusée."
              : "Request rejected.",
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseSeason() {
    const msg =
      locale === "fr"
        ? `Clôturer définitivement la Saison ${currentSeason.season} (elle passera dans Historique) et ouvrir la Saison ${currentSeason.season + 1} ?`
        : `Permanently close Season ${currentSeason.season} (moves to History) and open Season ${currentSeason.season + 1}?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/seasons/close", { method: "POST" });
      const data = (await res.json()) as { error?: string; closedSeason?: number };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error ?? "Erreur" });
        return;
      }
      void confetti({
        particleCount: 180,
        spread: 110,
        origin: { y: 0.5 },
        colors: ["#f5b942", "#2ed573", "#38bdf8", "#ff5c5c", "#ffffff"],
      });
      setFeedback({
        type: "ok",
        text:
          locale === "fr"
            ? `Saison ${data.closedSeason} clôturée et archivée dans Historique ! Saison ${(data.closedSeason ?? currentSeason.season) + 1} ouverte.`
            : `Season ${data.closedSeason} closed and moved to History! Season ${(data.closedSeason ?? currentSeason.season) + 1} is now open.`,
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">
          🛡️ {dict.admin.title}
        </h1>
        <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
          {dict.admin.subtitle}
          {isDemoMode ? " (Aperçu démo)" : ""}
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border-2 px-4 py-3 text-sm font-bold ${
            feedback.type === "ok"
              ? "border-[#2ed573]/70 bg-[#2ed573]/15 text-[#9dffca]"
              : "border-[#ff5c5c]/70 bg-[#ff5c5c]/15 text-[#ffb0b0]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Optional post-create join prompt box */}
      {postCreateChallenge && (
        <div className="game-card-gold animate-pop-in flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">
              🎉 {dict.admin.postCreateJoinTitle}
            </h2>
            <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
              {dict.admin.postCreateJoinDesc}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setPostCreateChallenge(null)}
              className="game-btn game-btn-ghost px-4 py-2 text-sm"
            >
              {dict.admin.laterBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setJoinModalTarget(postCreateChallenge);
                setPostCreateChallenge(null);
              }}
              className="game-btn game-btn-emerald px-5 py-2 text-sm"
            >
              <Swords className="h-4 w-4" />
              {dict.admin.postCreateJoinBtn}
            </button>
          </div>
        </div>
      )}

      <DestinyWheel
        dungeons={dungeons}
        recentDungeonIds={recentDungeonIds}
        locale={locale}
        onSelectDungeon={handleSelectFromWheel}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleSaveChallenge} className="game-card space-y-4 p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Rocket className="h-5 w-5 text-[#2ed573]" />
            {dict.admin.manageWeekTitle}
          </h2>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {dict.admin.dungeonLabel}
            </label>
            <select
              value={dungeonId}
              disabled={Boolean(activeChallenge)}
              onChange={(e) => setDungeonId(Number(e.target.value))}
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942] disabled:opacity-60"
            >
              {dungeons.map((d) => (
                <option key={d.id} value={d.id}>
                  [{dict.common.levelShort} {d.level}]{" "}
                  {pickLocalized(locale, d.name_fr, d.name_en)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.seasonField}
              </label>
              <input
                type="number"
                min={1}
                disabled={Boolean(activeChallenge)}
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.weekField}
              </label>
              <input
                type="number"
                min={1}
                disabled={Boolean(activeChallenge)}
                value={weekNumber}
                onChange={(e) => setWeekNumber(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.titleFrLabel}
              </label>
              <input
                type="text"
                required
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.titleEnLabel}
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.twistFrLabel}
              </label>
              <input
                type="text"
                value={twistFr}
                onChange={(e) => setTwistFr(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.twistEnLabel}
              </label>
              <input
                type="text"
                value={twistEn}
                onChange={(e) => setTwistEn(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.rankingModeLabel}
              </label>
              <select
                value={rankingMode}
                onChange={(e) => setRankingMode(e.target.value as RankingMode)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              >
                <option value="score">{dict.common.rankingMode.score}</option>
                <option value="time">{dict.common.rankingMode.time}</option>
                <option value="turns">{dict.common.rankingMode.turns}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.admin.endsAtLabel}
              </label>
              <input
                type="datetime-local"
                required
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          {!activeChallenge && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[#3a3357] bg-[#161324] px-3.5 py-2.5 text-xs font-bold text-[#e5dcf7]">
              <input
                type="checkbox"
                checked={autoOpenJoin}
                onChange={(e) => setAutoOpenJoin(e.target.checked)}
                className="h-4 w-4 accent-[#2ed573]"
              />
              {dict.admin.autoJoinCheckbox}
            </label>
          )}

          <button
            type="submit"
            disabled={busy}
            className="game-btn game-btn-emerald w-full py-3 text-base"
          >
            {activeChallenge ? dict.admin.updateBtn : dict.admin.launchBtn}
          </button>
        </form>

        <div className="space-y-6">
          {activeChallenge && (
            <>
              <div className="game-card border-[#38bdf8]/50 p-6">
                <h2 className="flex items-center gap-2 text-xl font-bold text-white">
                  <BellRing className="h-5 w-5 text-[#38bdf8]" />
                  {dict.admin.reminderTitle}
                </h2>
                <p className="mt-2 text-sm font-semibold text-[#c2b8d9]">
                  {dict.admin.reminderDesc}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSendReminder}
                  className="game-btn game-btn-sky mt-4 w-full py-2.5 text-sm"
                >
                  {dict.admin.reminderBtn}
                </button>
              </div>

              <div className="game-card border-[#ff5c5c]/60 p-6">
                <h2 className="flex items-center gap-2 text-xl font-bold text-white">
                  <Flag className="h-5 w-5 text-[#ff5c5c]" />
                  {dict.admin.closeWeekTitle}
                </h2>
                <p className="mt-2 text-sm font-semibold text-[#c2b8d9]">
                  {dict.admin.closeWeekDesc}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAutoRollover}
                  className="game-btn game-btn-gold mt-4 w-full py-3 text-sm"
                >
                  ⏭️{" "}
                  {locale === "fr"
                    ? "Clôturer & lancer la semaine suivante (Auto +0/+1★)"
                    : "Close & auto-launch next week (+0/+1★)"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloseWeek}
                  className="game-btn game-btn-crimson mt-2.5 w-full py-2.5 text-sm"
                >
                  {dict.admin.closeWeekBtn}
                </button>
              </div>
            </>
          )}

          <div className="game-card p-6">
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <HardDrive className="h-5 w-5 text-[#2ed573]" />
              {dict.admin.cleanupTitle}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#c2b8d9]">
              {dict.admin.cleanupDesc}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleCleanupStorage}
              className="game-btn game-btn-ghost mt-4 w-full py-2.5 text-sm"
            >
              {dict.admin.cleanupBtn}
            </button>
          </div>

          <div className="game-card p-6">
            <h2 className="mb-4 flex items-center gap-2 text-xl font-bold text-white">
              <ShieldAlert className="h-5 w-5 text-[#f5b942]" />
              {dict.admin.moderationTitle}
            </h2>
            <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {recentRuns.map((run) => {
                const name =
                  run.profile?.dofus_name ||
                  run.profile?.discord_nickname ||
                  dict.common.unknownPlayer;
                return (
                  <div
                    key={run.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#322b4d] bg-[#161324] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-white">
                        {name} —{" "}
                        {run.dungeon
                          ? pickLocalized(
                              locale,
                              run.dungeon.name_fr,
                              run.dungeon.name_en,
                            )
                          : `#${run.dungeon_id}`}
                      </p>
                      <p className="font-mono font-bold text-[#f5b942] tabular-nums">
                        {formatDuration(run.duration_seconds)} • {run.turns}T
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRun(run.id)}
                      className="game-btn game-btn-ghost shrink-0 px-2.5 py-1.5 text-[#ff8787]"
                      title={dict.common.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <DiscordImportPanel
        activeChallenge={activeChallenge}
        activeDungeon={
          activeChallenge
            ? (dungeons.find((d) => d.id === activeChallenge.dungeon_id) ?? null)
            : null
        }
        defaultChannelId={defaultImportChannelId}
        locale={locale}
        onImported={() => router.refresh()}
      />

      {/* Pending 1x/season class-change requests + Close Season */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="game-card space-y-4 p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <RefreshCw className="h-5 w-5 text-[#38bdf8]" />
            {locale === "fr"
              ? `Demandes de changement de classe (${pendingClassChangeRequests.length})`
              : `Class change requests (${pendingClassChangeRequests.length})`}
          </h2>
          {pendingClassChangeRequests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#3a3357] p-4 text-center text-xs font-bold text-[#9f95ba]">
              {locale === "fr"
                ? "Aucune demande en attente."
                : "No pending requests."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {pendingClassChangeRequests.map((req) => {
                const playerLabel =
                  req.profile?.dofus_name ||
                  req.profile?.discord_nickname ||
                  "Aventurier";
                return (
                  <div
                    key={req.id}
                    className="space-y-2 rounded-2xl border-2 border-[#3a3357] bg-[#161324] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {playerLabel} (S{req.season})
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleClassChangeAction(req.id, "approve")}
                          className="game-btn game-btn-emerald px-3 py-1 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {locale === "fr" ? "Approuver" : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleClassChangeAction(req.id, "reject")}
                          className="game-btn game-btn-crimson px-3 py-1 text-xs"
                        >
                          <X className="h-3.5 w-3.5" />
                          {locale === "fr" ? "Refuser" : "Reject"}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-bold text-[#c2b8d9]">
                      <span>{req.from_name ?? "—"}</span>
                      <ClassChip classSlug={req.from_class} locale={locale} />
                      <span>→</span>
                      <span className="text-white">{req.to_name}</span>
                      <ClassChip classSlug={req.to_class} locale={locale} />
                    </div>
                    {req.reason && (
                      <p className="italic text-[#b6abc9]">« {req.reason} »</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="game-card flex flex-col justify-between gap-4 border-[#f5b942]/60 p-6">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <Flag className="h-5 w-5 text-[#f5b942]" />
              {locale === "fr"
                ? `Clôturer la ${currentSeason.title_fr}`
                : `Close ${currentSeason.title_en}`}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[#c2b8d9]">
              {locale === "fr"
                ? `Clôture la semaine active s'il y en a une, archive la Saison ${currentSeason.season} dans la page Historique, et ouvre la Saison ${currentSeason.season + 1}.`
                : `Closes the active week if any, archives Season ${currentSeason.season} into History, and opens Season ${currentSeason.season + 1}.`}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCloseSeason()}
            className="game-btn game-btn-crimson w-full py-3 text-sm"
          >
            {locale === "fr"
              ? `Clôturer la Saison ${currentSeason.season} & ouvrir la Saison ${currentSeason.season + 1}`
              : `Close Season ${currentSeason.season} & open Season ${currentSeason.season + 1}`}
          </button>
        </section>
      </div>

      {joinModalTarget && (
        <JoinChallengeModal
          open
          onClose={() => setJoinModalTarget(null)}
          challengeId={joinModalTarget.id}
          challengeTitle={joinModalTarget.title}
          presets={characterPresets}
          initialName={currentProfile?.dofus_name}
          initialClass={currentProfile?.dofus_class}
          isAlreadyJoined={false}
          locale={locale}
        />
      )}
    </div>
  );
}
