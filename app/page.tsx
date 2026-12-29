import { Suspense } from "react";
import { ArenaClient } from "@/components/arena/ArenaClient";
import { getArenaData } from "@/lib/data/queries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

function ArenaSkeleton() {
  return (
    <div className="space-y-6">
      <div className="game-card h-56 animate-pulse bg-[#241f38]" />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="game-card h-44 animate-pulse" />
        <div className="game-card h-52 animate-pulse" />
        <div className="game-card h-44 animate-pulse" />
      </div>
    </div>
  );
}

async function ArenaContent({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; join?: string }>;
}) {
  const [{ week, join }, { profile }, locale] = await Promise.all([
    searchParams,
    getCurrentAuthContext(),
    getServerLocale(),
  ]);
  const data = await getArenaData(week, profile?.id ?? null);
  const arenaKey = `${data.selectedChallenge?.id ?? "none"}-${data.feedRuns.length}-${data.participants.length}-${data.isJoined ? 1 : 0}-${join === "1" ? 1 : 0}`;
  return (
    <ArenaClient
      key={arenaKey}
      data={data}
      currentProfile={profile}
      locale={locale}
      autoOpenJoin={join === "1"}
    />
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; join?: string }>;
}) {
  return (
    <Suspense fallback={<ArenaSkeleton />}>
      <ArenaContent searchParams={searchParams} />
    </Suspense>
  );
}
