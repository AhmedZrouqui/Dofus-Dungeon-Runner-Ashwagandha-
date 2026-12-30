"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { DofusClassSlug, Locale, SeasonRegistration } from "@/lib/domain/types";
import { ClassChip } from "@/components/ui/ClassChip";
import { ClassPickerGrid } from "@/components/ui/ClassPickerGrid";

interface ClassChangeModalProps {
  open: boolean;
  onClose: () => void;
  registration: SeasonRegistration;
  locale: Locale;
}

export function ClassChangeModal({
  open,
  onClose,
  registration,
  locale,
}: ClassChangeModalProps) {
  const router = useRouter();
  const [toName, setToName] = useState(registration.dofus_name);
  const [toClass, setToClass] = useState<DofusClassSlug>(
    registration.dofus_class ?? "iop",
  );
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!toName.trim()) {
      setError(
        locale === "fr"
          ? "Entre ton nouveau pseudo en jeu."
          : "Enter your new character name.",
      );
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/seasons/class-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to_name: toName.trim(),
          to_class: toClass,
          reason: reason.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? (locale === "fr" ? "Erreur" : "Error"));
        return;
      }
      router.refresh();
      onClose();
    } catch {
      setError(
        locale === "fr"
          ? "Erreur réseau, réessaie."
          : "Network error, please retry.",
      );
    } finally {
      setSending(false);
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
          🔄{" "}
          {locale === "fr"
            ? "Demander un changement de classe (1× / saison)"
            : "Request a class change (1× / season)"}
        </h2>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-[#c2b8d9]">
          <span>{locale === "fr" ? "Perso actuel :" : "Current character:"}</span>
          <span className="text-white">{registration.dofus_name}</span>
          <ClassChip classSlug={registration.dofus_class} locale={locale} />
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#f5b942]/60 bg-[#f5b942]/10 px-3 py-2 text-xs font-bold text-[#ffe29e]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#f5b942]" />
          <span>
            {locale === "fr"
              ? `Attention : une fois approuvé par un admin, ce changement est définitif — tu ne pourras plus changer pour le reste de la Saison ${registration.season}.`
              : `Warning: once approved by an admin, this change is final — you cannot change again for the rest of Season ${registration.season}.`}
          </span>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {locale === "fr" ? "Nouveau pseudo en jeu" : "New in-game name"}
            </label>
            <input
              type="text"
              required
              maxLength={64}
              value={toName}
              onChange={(e) => setToName(e.target.value)}
              className="w-full rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2.5 text-sm font-bold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-[#e5dcf7]">
              {locale === "fr" ? "Nouvelle classe" : "New class"}
            </label>
            <ClassPickerGrid
              value={toClass}
              onChange={setToClass}
              locale={locale}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#e5dcf7]">
              {locale === "fr" ? "Raison (optionnel)" : "Reason (optional)"}
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                locale === "fr"
                  ? "Ex. Je reroll pour la suite de la saison..."
                  : "e.g. Rerolling for the rest of the season..."
              }
              className="w-full resize-none rounded-xl border-2 border-[#3a3357] bg-[#141120] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-[#f5b942]"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-[#ff5c5c]/60 bg-[#ff5c5c]/15 px-3 py-2 text-sm font-bold text-[#ffb0b0]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="game-btn game-btn-ghost px-4 py-2.5 text-sm"
            >
              {locale === "fr" ? "Annuler" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={sending}
              className="game-btn game-btn-gold px-5 py-2.5 text-sm"
            >
              {sending
                ? locale === "fr"
                  ? "Envoi..."
                  : "Sending..."
                : locale === "fr"
                  ? "Envoyer aux admins"
                  : "Send to admins"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
