import { Suspense } from "react";
import { PassportClient } from "@/components/dungeons/PassportClient";
import { getDungeonsPassportData } from "@/lib/data/queries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

function PassportSkeleton() {
  return (
    <div className="space-y-6">
      <div className="game-card h-40 animate-pulse" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="game-card h-36 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

async function PassportContent() {
  const [{ profile }, data] = await Promise.all([
    getCurrentAuthContext(),
    getDungeonsPassportData(),
  ]);
  const locale = await getServerLocale(profile?.locale);

  return (
    <PassportClient
      items={data.items}
      clearedCount={data.clearedCount}
      totalCount={data.totalCount}
      locale={locale}
    />
  );
}

export default function DungeonsPage() {
  return (
    <Suspense fallback={<PassportSkeleton />}>
      <PassportContent />
    </Suspense>
  );
}
