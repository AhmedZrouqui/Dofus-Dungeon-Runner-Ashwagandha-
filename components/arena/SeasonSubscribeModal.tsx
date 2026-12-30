"use client";

import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock, Sparkles, X } from "lucide-react";
import type { CharacterPreset, DofusClassSlug, Locale } from "@/lib/domain/types";
import { ClassChip } from "@/components/ui/ClassChip";
import { ClassPickerGrid } from "@/components/ui/ClassPickerGrid";

interface SeasonSubscribeModalProps {
  open: boolean;
  onClose: () => void;
  seasonNumber: number;
  presets: CharacterPreset[];
  initialName?: string | null;
  initialClass?: DofusClassSlug | null;
  locale: Locale;
}

export function SeasonSubscribeModal({
  open,
  onClose,
  seasonNumber,
  presets,
  initialName,
  initialClass,
  locale,
}: SeasonSubscribeModalProps) {
  const router = useRouter();
  const [dofusName, setDofusName] = useState(
    initialName ?? presets[0]?.dofus_name ?? "",
  );
  const [dofusClass, setDofusClass] = useState<DofusClassSlug>(
    initialClass ?? presets[0]?.dofus_class ?? "iop",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!dofusName.trim()) {
      setError(
        locale === "fr"
          ? "Entre ton pseudo en jeu (Dofus)."
          : "Enter your in-game Dofus name.",
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/seasons/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dofus_name: dofusName.trim(),
          dofus_class: dofusClass,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? (locale === "fr" ? "Erreur" : "Error"));
        return;
      }

      void confetti({
        particleCount: 110,
        spread: 85,
        origin: { y: 0.55 },
        colors: ["#2ed573", "#f5b942", "#38bdf8", "#ffffff"],
      });
      router.refresh();
      onClose();
    } catch {
      setError(
        locale === "fr"
          ? "Erreur réseau, réessaie."
          : "Network error, please retry.",
      );
    } finally {
      setSaving(false);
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
          aria-label={locale === "fr" ? "Fermer" : "Close"}
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-2xl font-bold text-white">
          🏆{" "}
          {locale === "fr"
            ? `S'inscrire à la Saison ${seasonNumber}`
            : `Join Season ${seasonNumber}`}
        </h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#ffe29e]">
          <Lock className="h-4 w-4 shrink-0 text-[#f5b942]" />
          {locale === "fr"
            ? `Ton pseudo et ta classe seront verrouillés pour toute la Saison ${seasonNumber} (1 seul changement possible via validation admin).`
            : `Your name and class will be locked for all of Season ${seasonNumber} (1 change allowed with admin approval).`}
        </p>

        {presets.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#f5b942]">
              <Sparkles className="h-3.5 w-3.5" />
              {locale === "fr" ? "Tes persos récents" : "Your recent characters"}
            </p>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => (
                <button
                  key={`${preset.dofus_name}-${preset.dofus_class}`}
                  type="button"
                  onClick={() => {
                    setDofusName(preset.dofus_name);
                    setDofusClass(preset.dofus_class);
                  }}
                  className={`inline-flex items-center gap-2 rounded-full border-2 px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    dofusName === preset.dofus_name &&
                    dofusClass === preset.dofus_class
                      ? "border-[#f5b942] bg-[#f5b942]/20 text-white"
                      : "border-[#3a3357] bg-[#161324] text-[#c2b8d9] hover:border-[#605689]"
                  }`}
                >
                  <span>{preset.dofus_name}</span>
                  <ClassChip classSlug={preset.dofus_class} locale={locale} />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {locale === "fr" ? "Pseudo en jeu (Dofus)" : "In-game name (Dofus)"}
            </label>
            <input
              type="text"
              required
              maxLength={64}
              value={dofusName}
              onChange={(e) => setDofusName(e.target.value)}
              placeholder="Ex. Ombre-Sram"
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-[#e5dcf7]">
              {locale === "fr"
                ? "Classe verrouillée pour la saison"
                : "Class locked for this season"}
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

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="game-btn game-btn-ghost px-4 py-2.5 text-sm"
            >
              {locale === "fr" ? "Annuler" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="game-btn game-btn-emerald px-6 py-2.5 text-sm"
            >
              {saving
                ? locale === "fr"
                  ? "Inscription..."
                  : "Subscribing..."
                : locale === "fr"
                  ? `Verrouiller & rejoindre la Saison ${seasonNumber}`
                  : `Lock & join Season ${seasonNumber}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
