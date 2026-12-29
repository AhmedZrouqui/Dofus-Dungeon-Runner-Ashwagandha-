"use client";

import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Sparkles, Upload, X } from "lucide-react";
import {
  compressScreenshot,
  formatBytesCompact,
} from "@/lib/client/compress-image";
import { DOFUS_CLASSES } from "@/lib/data/classes";
import { calculateRunScore, getScoreTier } from "@/lib/domain/score";
import { parseDuration } from "@/lib/domain/time-parser";
import type {
  DofusClassSlug,
  Dungeon,
  Locale,
  WeeklyChallenge,
} from "@/lib/domain/types";
import { getDictionary, pickLocalized } from "@/lib/i18n/dictionaries";

interface SubmitRunModalProps {
  open: boolean;
  onClose: () => void;
  dungeon: Dungeon;
  challenge: WeeklyChallenge | null;
  defaultClass: DofusClassSlug | null;
  locale: Locale;
}

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_RAW_BYTES = 16 * 1024 * 1024;

export function SubmitRunModal({
  open,
  onClose,
  dungeon,
  challenge,
  defaultClass,
  locale,
}: SubmitRunModalProps) {
  const router = useRouter();
  const dict = getDictionary(locale);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compressionInfo, setCompressionInfo] = useState<{
    originalBytes: number;
    compressedBytes: number;
    savedPercent: number;
  } | null>(null);
  const [compressing, setCompressing] = useState(false);

  const [time, setTime] = useState("");
  const [turns, setTurns] = useState("6");
  const [dofusClass, setDofusClass] = useState<DofusClassSlug>(
    defaultClass ?? "iop",
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const estimatedScore = useMemo(() => {
    const secs = parseDuration(time);
    const t = Number(turns);
    if (!secs || !Number.isFinite(t) || t < 1) return null;
    return calculateRunScore(secs, t);
  }, [time, turns]);

  if (!open) return null;

  async function handleFileChange(selected: File | null) {
    setError(null);
    setCompressionInfo(null);
    if (!selected) return;
    if (!ALLOWED_TYPES.includes(selected.type) || selected.size > MAX_RAW_BYTES) {
      setError(dict.submitModal.invalidFile);
      return;
    }

    setCompressing(true);
    try {
      const result = await compressScreenshot(selected);
      setFile(result.file);
      setPreviewUrl(result.previewUrl);
      if (result.savedPercent > 0) {
        setCompressionInfo({
          originalBytes: result.originalBytes,
          compressedBytes: result.compressedBytes,
          savedPercent: result.savedPercent,
        });
      }
    } catch {
      setError(dict.submitModal.invalidFile);
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!file) {
      setError(dict.submitModal.invalidFile);
      return;
    }
    const durationSeconds = parseDuration(time);
    if (durationSeconds === null) {
      setError(dict.submitModal.invalidTime);
      return;
    }

    const formData = new FormData();
    formData.append("screenshot", file);
    formData.append("time", time.trim());
    formData.append("turns", turns.trim());
    formData.append("dungeon_id", String(dungeon.id));
    if (challenge) formData.append("challenge_id", challenge.id);
    formData.append("dofus_class", dofusClass);
    if (note.trim()) formData.append("note", note.trim());

    setSubmitting(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        error?: string;
        dethroned?: boolean;
        brokeCrown?: boolean;
      };
      if (!res.ok) {
        setError(data.error ?? dict.submitModal.genericError);
        return;
      }

      const bigWin = Boolean(data.dethroned || data.brokeCrown);
      void confetti({
        particleCount: bigWin ? 160 : 90,
        spread: bigWin ? 100 : 75,
        origin: { y: 0.55 },
        colors: ["#f5b942", "#2ed573", "#38bdf8", "#ff5c5c", "#ffffff"],
      });

      const parts = [dict.submitModal.successTitle];
      if (data.dethroned) parts.push(dict.submitModal.dethronedToast);
      if (data.brokeCrown) parts.push(dict.submitModal.crownToast);
      setSuccessMsg(parts.join(" "));

      router.refresh();
      setTimeout(() => {
        setFile(null);
        setPreviewUrl(null);
        setCompressionInfo(null);
        setTime("");
        setNote("");
        setSuccessMsg(null);
        onClose();
      }, 1100);
    } catch {
      setError(dict.submitModal.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="game-card-gold animate-pop-in relative max-h-[92vh] w-full max-w-xl overflow-y-auto p-6"
      >
        <button
          type="button"
          onClick={onClose}
          className="game-btn game-btn-ghost absolute right-4 top-4 h-9 w-9 rounded-full p-0"
          aria-label={dict.common.close}
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-2xl font-bold text-white">
          ⚔️ {dict.submitModal.title}
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#c2b8d9]">
          {pickLocalized(locale, dungeon.name_fr, dungeon.name_en)}
          {!challenge ? ` — ${dict.submitModal.offWeekSubtitle}` : ""}
        </p>

        <div className="mt-5 space-y-4">
          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#f5b942]/60 bg-[#141120] p-4 text-center transition hover:border-[#f5b942] hover:bg-[#1c172e]"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFileChange(e.dataTransfer.files[0] ?? null);
            }}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
            {compressing ? (
              <span className="py-6 text-sm font-bold text-[#f5b942]">
                {dict.common.loading}
              </span>
            ) : previewUrl ? (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="mx-auto max-h-48 w-auto rounded-xl object-contain"
                />
                {compressionInfo && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#2ed573]/60 bg-[#2ed573]/15 px-3 py-0.5 text-[11px] font-extrabold text-[#8cf5b7]">
                    {dict.submitModal.compressedBadge} :{" "}
                    {formatBytesCompact(compressionInfo.originalBytes)} →{" "}
                    {formatBytesCompact(compressionInfo.compressedBytes)} (-
                    {compressionInfo.savedPercent}%)
                  </span>
                )}
              </div>
            ) : (
              <>
                <Upload className="mb-2 h-8 w-8 text-[#f5b942]" />
                <span className="font-display text-base font-bold text-white">
                  {dict.submitModal.screenshotLabel}
                </span>
                <span className="text-xs font-semibold text-[#a599c0]">
                  {dict.submitModal.screenshotHint} • Auto WebP
                </span>
              </>
            )}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.submitModal.timeLabel}
              </label>
              <input
                type="text"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder={dict.submitModal.timePlaceholder}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-[#f5b942]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
                {dict.submitModal.turnsLabel}
              </label>
              <input
                type="number"
                required
                min={1}
                value={turns}
                onChange={(e) => setTurns(e.target.value)}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 font-mono text-sm font-bold text-white tabular-nums outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          {/* Live Automatic Score Preview */}
          <div className="rounded-2xl border-2 border-[#f5b942]/50 bg-[#141120] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#f5b942]">
                  <Sparkles className="h-3.5 w-3.5" />
                  {dict.submitModal.autoScoreTitle}
                </p>
                <p className="text-[11px] font-semibold text-[#9f95ba]">
                  {dict.submitModal.autoScoreHint}
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="text-2xl font-black text-[#2ed573]">
                  {estimatedScore ? estimatedScore.total : "—"}
                </span>
                <span className="ml-1 text-xs font-bold text-[#9f95ba]">
                  / 1000 pts
                </span>
              </div>
            </div>
            {estimatedScore && (() => {
              const tier = getScoreTier(estimatedScore.total);
              return (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold text-white"
                    style={{
                      borderColor: `${tier.color}88`,
                      backgroundColor: `${tier.color}22`,
                    }}
                  >
                    {tier.emoji} {locale === "fr" ? tier.labelFr : tier.labelEn}
                  </span>
                  <span className="rounded-lg bg-[#1e1a2e] px-2.5 py-1 text-[#ffe29e]">
                    ⏱️ {dict.common.time} : {estimatedScore.timeScore}
                  </span>
                  <span className="rounded-lg bg-[#1e1a2e] px-2.5 py-1 text-[#7dd3fc]">
                    🔄 {dict.common.turns} : {estimatedScore.turnsScore}
                  </span>
                </div>
              );
            })()}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {dict.submitModal.classLabel}
            </label>
            <select
              value={dofusClass}
              onChange={(e) => setDofusClass(e.target.value as DofusClassSlug)}
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
            >
              {DOFUS_CLASSES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {locale === "fr" ? c.nameFr : c.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {dict.submitModal.noteLabel}
            </label>
            <textarea
              maxLength={200}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={dict.submitModal.notePlaceholder}
              className="w-full resize-none rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-3 py-2 text-sm font-bold text-[#ffb0b0]">
              {error}
            </p>
          )}
          {successMsg && (
            <p className="rounded-xl border border-[#2ed573]/60 bg-[#2ed573]/15 px-3 py-2 text-sm font-bold text-[#8cf5b7]">
              {successMsg}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="game-btn game-btn-ghost px-4 py-2.5 text-sm"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="game-btn game-btn-gold px-6 py-2.5 text-base"
            >
              {submitting
                ? dict.submitModal.submittingBtn
                : dict.submitModal.submitBtn}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
