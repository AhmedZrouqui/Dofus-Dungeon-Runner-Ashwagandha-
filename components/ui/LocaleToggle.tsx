"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Locale } from "@/lib/domain/types";

export function LocaleToggle({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function switchLocale(next: Locale) {
    if (next === locale || busy) return;
    setBusy(true);
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex items-center rounded-xl border-2 border-[#3a3357] bg-[#161324] p-0.5 text-xs font-extrabold">
      <button
        type="button"
        disabled={busy}
        onClick={() => switchLocale("fr")}
        className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
          locale === "fr"
            ? "bg-[#f5b942] text-[#1d1504] shadow-sm"
            : "text-[#b6abc9] hover:text-white"
        }`}
      >
        FR
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => switchLocale("en")}
        className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
          locale === "en"
            ? "bg-[#f5b942] text-[#1d1504] shadow-sm"
            : "text-[#b6abc9] hover:text-white"
        }`}
      >
        EN
      </button>
    </div>
  );
}
