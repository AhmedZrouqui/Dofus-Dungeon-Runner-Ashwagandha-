"use client";

import confetti from "canvas-confetti";
import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImageIcon,
  Loader2,
  Rocket,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { DOFUS_CLASSES } from "@/lib/data/classes";
import type {
  CommitImportResult,
  IgnoredStreakItem,
  ImportScanResult,
  ImportWindow,
} from "@/lib/discord/channel-import";
import type {
  DofusClassSlug,
  Dungeon,
  Locale,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { pickLocalized } from "@/lib/i18n/dictionaries";
import { ScreenshotLightbox } from "@/components/ui/ScreenshotLightbox";

interface DiscordImportPanelProps {
  activeChallenge: WeeklyChallenge | null;
  activeDungeon: Dungeon | null;
  defaultChannelId: string;
  locale: Locale;
  onImported: () => void;
}

interface CandidateDraft {
  selected: boolean;
  dofusName: string;
  dofusClass: DofusClassSlug | null;
}

function formatIgnoreReason(
  item: IgnoredStreakItem,
  locale: Locale,
  expectedBoss: string,
): string {
  if (locale === "fr") {
    switch (item.reason) {
      case "wrong_boss":
        return `Mauvais boss (attendu : ${expectedBoss})`;
      case "missing_summary_tab":
        return "Onglet « Résumé » introuvable (boss invérifiable)";
      case "not_solo":
        return `Combat non-solo (${item.winners.length} gagnants)`;
      case "no_winner":
        return "Défaite ou aucun gagnant détecté";
      case "missing_stats":
        return "Temps ou tours illisibles";
      case "not_fight_screen":
        return "Pas un écran « Combat terminé »";
      case "download_failed":
        return "Échec du téléchargement de l'image";
      case "ai_failed":
        return item.detail ? `Erreur IA : ${item.detail}` : "Erreur d'analyse IA";
    }
  }

  switch (item.reason) {
    case "wrong_boss":
      return `Wrong boss (expected: ${expectedBoss})`;
    case "missing_summary_tab":
      return "Missing 'Summary' tab (cannot verify boss)";
    case "not_solo":
      return `Non-solo fight (${item.winners.length} winners)`;
    case "no_winner":
      return "Defeat or no winner detected";
    case "missing_stats":
      return "Time or turns unreadable";
    case "not_fight_screen":
      return "Not a 'Fight ended' screen";
    case "download_failed":
      return "Image download failed";
    case "ai_failed":
      return item.detail ? `AI error: ${item.detail}` : "AI analysis failed";
  }
}

export function DiscordImportPanel({
  activeChallenge,
  activeDungeon,
  defaultChannelId,
  locale,
  onImported,
}: DiscordImportPanelProps) {
  const [channelId, setChannelId] = useState(defaultChannelId);
  const [windowMode, setWindowMode] = useState<ImportWindow>("challenge");
  const [scanning, setScanning] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [scanResult, setScanResult] = useState<ImportScanResult | null>(null);
  const [drafts, setDrafts] = useState<Record<string, CandidateDraft>>({});
  const [showIgnored, setShowIgnored] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitImportResult | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(
    null,
  );

  const selectedCount = scanResult
    ? scanResult.ready.filter((c) => drafts[c.key]?.selected).length
    : 0;

  async function handleScan() {
    setError(null);
    setCommitResult(null);
    const trimmed = channelId.trim();
    if (!/^\d{15,22}$/.test(trimmed)) {
      setError(
        locale === "fr"
          ? "Entre un ID de salon Discord valide (15 à 22 chiffres)."
          : "Enter a valid Discord channel ID (15–22 digits).",
      );
      return;
    }

    setScanning(true);
    try {
      const res = await fetch("/api/admin/discord-import/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: trimmed, window: windowMode }),
      });
      const data = (await res.json()) as ImportScanResult & { error?: string };
      if (!res.ok) {
        setError(
          data.error ??
            (locale === "fr"
              ? "Impossible de scanner le salon Discord."
              : "Failed to scan Discord channel."),
        );
        return;
      }

      setScanResult(data);
      const nextDrafts: Record<string, CandidateDraft> = {};
      for (const cand of data.ready) {
        nextDrafts[cand.key] = {
          selected: true,
          dofusName: cand.dofusName,
          dofusClass: cand.dofusClass,
        };
      }
      setDrafts(nextDrafts);
      setShowIgnored(data.ready.length === 0 && data.ignored.length > 0);
    } catch {
      setError(
        locale === "fr"
          ? "Erreur réseau lors du scan."
          : "Network error during scan.",
      );
    } finally {
      setScanning(false);
    }
  }

  async function handleCommit() {
    if (!scanResult || selectedCount === 0) return;
    setError(null);
    setCommitResult(null);
    setCommitting(true);

    const items = scanResult.ready
      .filter((c) => drafts[c.key]?.selected)
      .map((c) => {
        const draft = drafts[c.key];
        return {
          key: c.key,
          messageTimestamp: c.messageTimestamp,
          discordUser: c.discordUser,
          dofusName: draft?.dofusName.trim() || c.dofusName,
          dofusClass: draft?.dofusClass ?? c.dofusClass,
          durationSeconds: c.durationSeconds,
          turns: c.turns,
          proofImageUrl: c.proofImageUrl,
          proofMimeType: c.proofMimeType,
        };
      });

    try {
      const res = await fetch("/api/admin/discord-import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: scanResult.challengeId,
          items,
        }),
      });
      const data = (await res.json()) as CommitImportResult & { error?: string };
      if (!res.ok) {
        setError(
          data.error ??
            (locale === "fr"
              ? "Impossible d'importer les runs."
              : "Failed to import runs."),
        );
        return;
      }

      setCommitResult(data);
      if (data.imported.length > 0) {
        void confetti({
          particleCount: 140,
          spread: 95,
          origin: { y: 0.55 },
          colors: ["#f5b942", "#2ed573", "#38bdf8", "#ffffff"],
        });
        const importedKeys = new Set(data.imported.map((r) => r.key));
        const dupKeys = new Set(data.skippedDuplicates.map((r) => r.key));
        setScanResult((prev) =>
          prev
            ? {
                ...prev,
                ready: prev.ready.filter(
                  (c) => !importedKeys.has(c.key) && !dupKeys.has(c.key),
                ),
                duplicates: [
                  ...prev.duplicates,
                  ...prev.ready.filter((c) => importedKeys.has(c.key) || dupKeys.has(c.key)),
                ],
              }
            : prev,
        );
        onImported();
      }
    } catch {
      setError(
        locale === "fr"
          ? "Erreur réseau lors de l'import."
          : "Network error during import.",
      );
    } finally {
      setCommitting(false);
    }
  }

  function toggleAll(checked: boolean) {
    if (!scanResult) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const c of scanResult.ready) {
        next[c.key] = {
          ...(next[c.key] ?? { dofusName: c.dofusName, dofusClass: c.dofusClass }),
          selected: checked,
        };
      }
      return next;
    });
  }

  const expectedBossLabel = scanResult
    ? pickLocalized(locale, scanResult.bossNameFr, scanResult.bossNameEn)
    : activeDungeon
      ? pickLocalized(locale, activeDungeon.boss_name_fr, activeDungeon.boss_name_en)
      : "";

  return (
    <section className="game-card-gold space-y-5 p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Sparkles className="h-5 w-5 text-[#f5b942]" />
            {locale === "fr"
              ? "Import IA depuis un salon Discord"
              : "AI Import from Discord Channel"}
          </h2>
          <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
            {locale === "fr"
              ? "Regroupe les captures consécutives par joueur, vérifie le boss actif + victoire solo avec Gemini, et inscrit/publie dans le Classement."
              : "Groups consecutive screenshots per player, verifies active boss + solo win via Gemini, and registers/posts to the leaderboard."}
          </p>
        </div>

        {activeDungeon && activeChallenge && (
          <span className="shrink-0 rounded-full border-2 border-[#2ed573]/60 bg-[#2ed573]/15 px-3 py-1 text-xs font-extrabold text-[#9dffca]">
            {locale === "fr" ? "Boss ciblé" : "Target boss"} :{" "}
            {pickLocalized(locale, activeDungeon.boss_name_fr, activeDungeon.boss_name_en)}
          </span>
        )}
      </div>

      {!activeChallenge ? (
        <p className="rounded-2xl border-2 border-dashed border-[#463e68] bg-[#141120] p-5 text-center text-sm font-bold text-[#c2b8d9]">
          {locale === "fr"
            ? "Lance d'abord un défi hebdo actif pour importer les captures correspondantes."
            : "Launch an active weekly challenge first before importing screenshots."}
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-[1.4fr_0.9fr_auto]">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {locale === "fr" ? "ID du salon Discord" : "Discord Channel ID"}
              </label>
              <input
                type="text"
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                placeholder="Ex. 1234567890123456789"
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 font-mono text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {locale === "fr" ? "Période à scanner" : "Scan window"}
              </label>
              <select
                value={windowMode}
                onChange={(e) => setWindowMode(e.target.value as ImportWindow)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              >
                <option value="challenge">
                  {locale === "fr"
                    ? "Depuis le début du défi"
                    : "Since challenge start"}
                </option>
                <option value="7d">
                  {locale === "fr" ? "7 derniers jours" : "Last 7 days"}
                </option>
                <option value="14d">
                  {locale === "fr" ? "14 derniers jours" : "Last 14 days"}
                </option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                disabled={scanning || committing}
                onClick={() => void handleScan()}
                className="game-btn game-btn-sky w-full px-5 py-2.5 text-sm md:w-auto"
              >
                {scanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {locale === "fr" ? "Scan en cours..." : "Scanning..."}
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    {locale === "fr" ? "Scanner le salon" : "Scan channel"}
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-4 py-2.5 text-sm font-bold text-[#ffb0b0]">
              {error}
            </div>
          )}

          {commitResult && (
            <div className="space-y-1.5 rounded-2xl border-2 border-[#2ed573]/70 bg-[#11261b] px-4 py-3 text-sm font-bold text-[#9dffca]">
              <p>
                ✅ {commitResult.imported.length}{" "}
                {locale === "fr"
                  ? "run(s) importée(s) & publiée(s) sur Discord !"
                  : "run(s) imported & posted to Discord!"}
                {commitResult.skippedDuplicates.length > 0
                  ? ` • ${commitResult.skippedDuplicates.length} ${locale === "fr" ? "doublon(s) ignoré(s)" : "duplicate(s) skipped"}`
                  : ""}
                {commitResult.failed.length > 0
                  ? ` • ${commitResult.failed.length} ${locale === "fr" ? "erreur(s)" : "error(s)"}`
                  : ""}
              </p>
              {commitResult.failed.map((f) => (
                <p key={f.key} className="text-xs text-[#ffb0b0]">
                  • {f.name} : {f.error}
                </p>
              ))}
            </div>
          )}

          {scanResult && (
            <div className="space-y-4 border-t-2 border-[#3a3357]/70 pt-4">
              {/* Summary pills */}
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                <span className="rounded-full border border-[#463e68] bg-[#141120] px-3 py-1 text-[#c2b8d9]">
                  {scanResult.totalMessagesFetched}{" "}
                  {locale === "fr" ? "messages lus" : "messages read"} •{" "}
                  {scanResult.totalStreaksFound}{" "}
                  {locale === "fr" ? "séries détectées" : "streaks found"}
                </span>
                <span className="rounded-full border border-[#2ed573]/60 bg-[#2ed573]/15 px-3 py-1 text-[#9dffca]">
                  ✓ {scanResult.ready.length}{" "}
                  {locale === "fr" ? "prêt(s)" : "ready"}
                </span>
                <span className="rounded-full border border-[#38bdf8]/50 bg-[#38bdf8]/15 px-3 py-1 text-[#bae6fd]">
                  ↻ {scanResult.duplicates.length}{" "}
                  {locale === "fr" ? "déjà soumis" : "already submitted"}
                </span>
                <span className="rounded-full border border-[#f5b942]/50 bg-[#f5b942]/15 px-3 py-1 text-[#ffe29e]">
                  ⊘ {scanResult.ignored.length}{" "}
                  {locale === "fr" ? "ignoré(s)" : "ignored"}
                </span>
              </div>

              {/* Ready candidates */}
              {scanResult.ready.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#e5dcf7]">
                      <input
                        type="checkbox"
                        checked={selectedCount === scanResult.ready.length}
                        onChange={(e) => toggleAll(e.target.checked)}
                        className="h-4 w-4 accent-[#2ed573]"
                      />
                      {locale === "fr" ? "Tout sélectionner" : "Select all"} (
                      {selectedCount}/{scanResult.ready.length})
                    </label>
                    <button
                      type="button"
                      disabled={committing || selectedCount === 0}
                      onClick={() => void handleCommit()}
                      className="game-btn game-btn-emerald px-5 py-2.5 text-sm"
                    >
                      {committing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {locale === "fr" ? "Import en cours..." : "Importing..."}
                        </>
                      ) : (
                        <>
                          <Rocket className="h-4 w-4" />
                          {locale === "fr"
                            ? `Importer ${selectedCount} run(s) & inscrire`
                            : `Import ${selectedCount} run(s) & register`}
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {scanResult.ready.map((cand) => {
                      const draft = drafts[cand.key] ?? {
                        selected: true,
                        dofusName: cand.dofusName,
                        dofusClass: cand.dofusClass,
                      };
                      return (
                        <div
                          key={cand.key}
                          className={`grid gap-3 rounded-2xl border-2 p-3 transition md:grid-cols-[auto_64px_1fr_170px_160px_auto] md:items-center ${
                            draft.selected
                              ? "border-[#2ed573]/60 bg-[#12221b]"
                              : "border-[#322b4d] bg-[#161324] opacity-70"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={draft.selected}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [cand.key]: {
                                  ...draft,
                                  selected: e.target.checked,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-[#2ed573]"
                          />

                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                url: cand.proofImageUrl,
                                caption: `${draft.dofusName} — ${cand.duration} • ${cand.turns}T (${cand.matchedBossName})`,
                              })
                            }
                            className="h-12 w-16 overflow-hidden rounded-xl border border-[#463e68] bg-[#141120] cursor-pointer hover:border-[#f5b942]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={cand.proofImageUrl}
                              alt={draft.dofusName}
                              className="h-full w-full object-cover"
                            />
                          </button>

                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-bold text-white">
                              {cand.discordUser.nickname}
                              <span className="ml-2 text-[11px] font-semibold text-[#9f95ba]">
                                ({cand.imageCount} img)
                              </span>
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#2ed573]/20 px-2 py-0.5 text-[#9dffca]">
                                <CheckCircle2 className="h-3 w-3" />
                                {cand.matchedBossName}
                              </span>
                              {cand.detectedClass && (
                                <span className="rounded-full bg-[#a855f7]/20 px-2 py-0.5 text-[#e9d5ff]">
                                  IA: {cand.detectedClass}
                                </span>
                              )}
                            </div>
                          </div>

                          <div>
                            <label className="mb-0.5 block text-[10px] font-bold text-[#9f95ba]">
                              Pseudo Dofus
                            </label>
                            <input
                              type="text"
                              value={draft.dofusName}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [cand.key]: {
                                    ...draft,
                                    dofusName: e.target.value,
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-[#3a3357] bg-[#141120] px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-[#f5b942]"
                            />
                          </div>

                          <div>
                            <label className="mb-0.5 block text-[10px] font-bold text-[#9f95ba]">
                              {locale === "fr" ? "Classe" : "Class"}
                            </label>
                            <select
                              value={draft.dofusClass ?? ""}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [cand.key]: {
                                    ...draft,
                                    dofusClass: (e.target.value ||
                                      null) as DofusClassSlug | null,
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-[#3a3357] bg-[#141120] px-2 py-1.5 text-xs font-bold text-white outline-none focus:border-[#f5b942]"
                            >
                              <option value="">
                                {locale === "fr" ? "Inconnue" : "Unknown"}
                              </option>
                              {DOFUS_CLASSES.map((cls) => (
                                <option key={cls.slug} value={cls.slug}>
                                  {locale === "fr" ? cls.nameFr : cls.nameEn}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <div className="text-sm font-black text-[#2ed573]">
                              {cand.estimatedScore} pts
                            </div>
                            <div className="text-xs font-bold text-[#ffe29e]">
                              {cand.duration} • {cand.turns}T
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-[#463e68] bg-[#141120] px-4 py-3 text-center text-xs font-bold text-[#c2b8d9]">
                  {locale === "fr"
                    ? "Aucune nouvelle run solo correspondant au boss actif n'a été trouvée."
                    : "No new solo run matching the active boss was found."}
                </p>
              )}

              {/* Duplicates */}
              {scanResult.duplicates.length > 0 && (
                <div className="rounded-xl border border-[#38bdf8]/40 bg-[#141f2e] p-3">
                  <p className="mb-1.5 text-xs font-extrabold text-[#bae6fd]">
                    ↻{" "}
                    {locale === "fr"
                      ? "Déjà soumis sur ce défi (ignorés)"
                      : "Already submitted for this challenge (skipped)"}{" "}
                    ({scanResult.duplicates.length})
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs font-bold text-[#dbeafe]">
                    {scanResult.duplicates.map((dup) => (
                      <span
                        key={dup.key}
                        className="rounded-lg bg-[#0f172a] px-2.5 py-1 font-mono"
                      >
                        {dup.discordUser.nickname} — {dup.duration} • {dup.turns}T
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Ignored */}
              {scanResult.ignored.length > 0 && (
                <div className="rounded-xl border border-[#3a3357] bg-[#161324]">
                  <button
                    type="button"
                    onClick={() => setShowIgnored((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-extrabold text-[#ffe29e] cursor-pointer"
                  >
                    <span>
                      ⊘ {locale === "fr" ? "Séries ignorées" : "Ignored streaks"} (
                      {scanResult.ignored.length})
                    </span>
                    {showIgnored ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showIgnored && (
                    <div className="space-y-2 border-t border-[#3a3357] p-3">
                      {scanResult.ignored.map((item) => (
                        <div
                          key={item.key}
                          className="flex flex-wrap items-center gap-3 rounded-xl border border-[#2f2948] bg-[#120f1e] p-2.5 text-xs"
                        >
                          {item.thumbnailUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  url: item.thumbnailUrl!,
                                  caption: `${item.discordUser.nickname} — ${formatIgnoreReason(item, locale, expectedBossLabel)}`,
                                })
                              }
                              className="h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-[#3a3357] cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={item.thumbnailUrl}
                                alt={item.discordUser.nickname}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg border border-[#3a3357] bg-[#1a162b]">
                              <ImageIcon className="h-4 w-4 text-[#8e83ab]" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-white">
                              {item.discordUser.nickname}
                              {item.duration ? ` • ${item.duration}` : ""}
                              {item.turns !== null ? ` • ${item.turns}T` : ""}
                            </p>
                            <p className="flex items-center gap-1 font-semibold text-[#ffb0b0]">
                              <XCircle className="h-3.5 w-3.5 shrink-0" />
                              {formatIgnoreReason(item, locale, expectedBossLabel)}
                            </p>
                            {item.losers.length > 0 && (
                              <p className="truncate text-[11px] text-[#9f95ba]">
                                {locale === "fr" ? "Détecté" : "Detected"} :{" "}
                                {item.losers.join(", ")}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ScreenshotLightbox
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </section>
  );
}
