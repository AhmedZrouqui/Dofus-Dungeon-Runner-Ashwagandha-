"use client";

import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sparkles, Swords, Trash2, X } from "lucide-react";
import { getDofusClass, getDofusClassName } from "@/lib/data/classes";
import type { CharacterPreset, DofusClassSlug, Locale } from "@/lib/domain/types";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { ClassPickerGrid } from "@/components/ui/ClassPickerGrid";

interface JoinChallengeModalProps {
  open: boolean;
  onClose: () => void;
  challengeId: string;
  challengeTitle: string;
  presets: CharacterPreset[];
  initialName?: string | null;
  initialClass?: DofusClassSlug | null;
  isAlreadyJoined?: boolean;
  locale: Locale;
  onJoined?: (entry: { dofus_name: string; dofus_class: DofusClassSlug }) => void;
  onLeft?: () => void;
}

export function JoinChallengeModal({
  open,
  onClose,
  challengeId,
  challengeTitle,
  presets,
  initialName,
  initialClass,
  isAlreadyJoined = false,
  locale,
  onJoined,
  onLeft,
}: JoinChallengeModalProps) {
  const router = useRouter();
  const dict = getDictionary(locale);
  const [dofusName, setDofusName] = useState(
    initialName ?? presets[0]?.dofus_name ?? "",
  );
  const [dofusClass, setDofusClass] = useState<DofusClassSlug>(
    initialClass ?? presets[0]?.dofus_class ?? "iop",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = dofusName.trim();
    if (trimmed.length < 2 || trimmed.length > 30) {
      setError(
        locale === "fr"
          ? "Entre un pseudo en jeu (2 à 30 caractères)."
          : "Enter an in-game name (2–30 chars).",
      );
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/challenges/${challengeId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dofus_name: trimmed,
          dofus_class: dofusClass,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Erreur");
        return;
      }

      if (!isAlreadyJoined) {
        void confetti({
          particleCount: 90,
          spread: 75,
          origin: { y: 0.6 },
          colors: ["#2ed573", "#f5b942", "#38bdf8"],
        });
      }

      onJoined?.({ dofus_name: trimmed, dofus_class: dofusClass });
      router.refresh();
      onClose();
    } catch {
      setError("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    setBusy(true);
    try {
      await fetch(`/api/challenges/${challengeId}/join`, { method: "DELETE" });
      onLeft?.();
      router.refresh();
      onClose();
    } finally {
      setBusy(false);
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
        className="game-card-gold animate-pop-in relative max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6"
      >
        <button
          type="button"
          onClick={onClose}
          className="game-btn game-btn-ghost absolute right-4 top-4 h-9 w-9 rounded-full p-0"
          aria-label={dict.common.close}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#2ed573] bg-[#2ed573]/20 text-[#2ed573]">
            <Swords className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {isAlreadyJoined ? dict.joinModal.editTitle : dict.joinModal.title}
            </h2>
            <p className="text-sm font-semibold text-[#c2b8d9]">
              {challengeTitle} — {dict.joinModal.subtitle}
            </p>
          </div>
        </div>

        {/* Previously used characters quick-pick */}
        {presets.length > 0 && (
          <div className="mb-5 rounded-2xl border-2 border-[#3a3357] bg-[#161324] p-3.5">
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#f5b942]">
              <Sparkles className="h-3.5 w-3.5" />
              {dict.joinModal.presetsTitle}
            </p>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => {
                const info = getDofusClass(preset.dofus_class);
                const selected =
                  dofusName.trim().toLowerCase() ===
                    preset.dofus_name.toLowerCase() &&
                  dofusClass === preset.dofus_class;
                return (
                  <button
                    key={`${preset.dofus_name}-${preset.dofus_class}`}
                    type="button"
                    onClick={() => {
                      setDofusName(preset.dofus_name);
                      setDofusClass(preset.dofus_class);
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      selected
                        ? "border-[#2ed573] bg-[#2ed573]/20 text-white"
                        : "border-[#3a3357] bg-[#1e1a2e] text-[#e5dcf7] hover:border-[#f5b942]"
                    }`}
                  >
                    {info && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={info.imageUrl}
                        alt={info.nameFr}
                        className="h-6 w-6 rounded-lg bg-[#141120] p-0.5 object-contain"
                      />
                    )}
                    <div className="text-left leading-tight">
                      <div>{preset.dofus_name}</div>
                      <div className="text-[10px] font-semibold text-[#a599c0]">
                        {getDofusClassName(preset.dofus_class, locale)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-[#e5dcf7]">
              {dict.joinModal.nameLabel}
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={30}
              value={dofusName}
              onChange={(e) => setDofusName(e.target.value)}
              placeholder={dict.joinModal.namePlaceholder}
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold text-[#e5dcf7]">
              {dict.joinModal.classLabel}
            </label>
            <ClassPickerGrid
              value={dofusClass}
              onChange={setDofusClass}
              locale={locale}
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-3 py-2 text-sm font-bold text-[#ffb0b0]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div>
              {isAlreadyJoined && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLeave}
                  className="game-btn game-btn-ghost px-3.5 py-2 text-xs text-[#ff8787]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {dict.joinModal.leaveBtn}
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="game-btn game-btn-ghost px-4 py-2.5 text-sm"
              >
                {dict.common.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="game-btn game-btn-emerald px-6 py-2.5 text-base"
              >
                {busy
                  ? dict.joinModal.savingBtn
                  : isAlreadyJoined
                    ? dict.joinModal.updateBtn
                    : dict.joinModal.joinBtn}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
