"use client";

import confetti from "canvas-confetti";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import type { DofusClassSlug, Locale, Profile } from "@/lib/domain/types";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { ClassPickerGrid } from "./ClassPickerGrid";

interface OnboardingModalProps {
  profile: Profile;
  locale: Locale;
  isDemoMode: boolean;
  mandatory?: boolean;
  onClose?: () => void;
}

export function OnboardingModal({
  profile,
  locale,
  isDemoMode,
  mandatory = false,
  onClose,
}: OnboardingModalProps) {
  const router = useRouter();
  const dict = getDictionary(locale);
  const [dofusName, setDofusName] = useState(profile.dofus_name ?? "");
  const [dofusClass, setDofusClass] = useState<DofusClassSlug>(
    profile.dofus_class ?? "iop",
  );
  const [dofusServer, setDofusServer] = useState(profile.dofus_server ?? "");
  const [selectedLocale, setSelectedLocale] = useState<Locale>(locale);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (dofusName.trim().length < 2) {
      setError(
        locale === "fr"
          ? "Entre un pseudo Dofus (au moins 2 caractères)."
          : "Enter a Dofus character name (at least 2 chars).",
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dofus_name: dofusName.trim(),
          dofus_class: dofusClass,
          dofus_server: dofusServer.trim() || null,
          locale: selectedLocale,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Erreur de sauvegarde");
        return;
      }

      void confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#f5b942", "#2ed573", "#38bdf8", "#ff5c5c"],
      });

      router.refresh();
      onClose?.();
    } catch {
      setError("Erreur réseau");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={mandatory ? undefined : onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="game-card-gold animate-pop-in relative max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6"
      >
        {!mandatory && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="game-btn game-btn-ghost absolute right-4 top-4 h-9 w-9 rounded-full p-0"
            aria-label={dict.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#f5b942] bg-[#f5b942]/20 text-[#f5b942]">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {dict.onboarding.title}
            </h2>
            <p className="text-sm font-semibold text-[#c2b8d9]">
              {dict.onboarding.subtitle}
              {isDemoMode ? " (Démo locale)" : ""}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#e5dcf7]">
                {dict.onboarding.nameLabel}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={30}
                value={dofusName}
                onChange={(e) => setDofusName(e.target.value)}
                placeholder={dict.onboarding.namePlaceholder}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#e5dcf7]">
                {dict.onboarding.serverLabel}
              </label>
              <input
                type="text"
                maxLength={40}
                value={dofusServer}
                onChange={(e) => setDofusServer(e.target.value)}
                placeholder={dict.onboarding.serverPlaceholder}
                className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-bold text-[#e5dcf7]">
              {dict.onboarding.classLabel}
            </label>
            <ClassPickerGrid
              value={dofusClass}
              onChange={setDofusClass}
              locale={selectedLocale}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-bold text-[#e5dcf7]">
              {dict.onboarding.localeLabel}
            </label>
            <div className="flex gap-2">
              {(["fr", "en"] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocale(loc)}
                  className={`game-btn px-4 py-2 text-sm ${
                    selectedLocale === loc ? "game-btn-gold" : "game-btn-ghost"
                  }`}
                >
                  {loc === "fr" ? "🇫🇷 Français" : "🇬🇧 English"}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-3 py-2 text-sm font-bold text-[#ffb0b0]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            {!mandatory && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="game-btn game-btn-ghost px-4 py-2.5 text-sm"
              >
                {dict.common.cancel}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="game-btn game-btn-emerald px-6 py-2.5 text-base"
            >
              {saving ? dict.onboarding.savingBtn : dict.onboarding.saveBtn}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
