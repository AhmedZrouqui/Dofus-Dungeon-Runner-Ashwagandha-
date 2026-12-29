import Link from "next/link";
import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getServerLocale } from "@/lib/i18n/server";

async function UnauthorizedContent() {
  const locale = await getServerLocale();
  const dict = getDictionary(locale);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-6 py-12">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#ff5c5c]/15 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-[#f5b942]/12 blur-[120px]" />

      <div className="absolute right-6 top-6 z-10">
        <LocaleToggle locale={locale} />
      </div>

      <div className="game-card relative z-10 w-full max-w-md border-[#ff5c5c]/60 p-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/ashwagandha-icon.png"
          alt="Ashwagandha Dungeon Runner"
          className="mx-auto mb-4 h-20 w-20 object-contain opacity-90 drop-shadow-[0_6px_18px_rgba(46,213,115,0.3)]"
        />
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#ff5c5c] bg-[#ff5c5c]/20 text-[#ff8787]">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-white">
          {dict.auth.unauthorizedTitle}
        </h1>
        <p className="mt-2 text-sm font-semibold text-[#c2b8d9]">
          {dict.auth.unauthorizedDesc}
        </p>
        <Link
          href="/login"
          className="game-btn game-btn-discord mt-6 w-full py-3 text-base"
        >
          {dict.auth.retryBtn}
        </Link>
      </div>
    </div>
  );
}

export default function UnauthorizedPage() {
  return (
    <Suspense fallback={<div className="min-h-screen w-full" />}>
      <UnauthorizedContent />
    </Suspense>
  );
}
