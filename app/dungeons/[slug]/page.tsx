import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DungeonDetailClient } from "@/components/dungeons/DungeonDetailClient";
import { getDungeonDetailData } from "@/lib/data/queries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function DungeonDetailContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, { profile }] = await Promise.all([
    params,
    getCurrentAuthContext(),
  ]);
  const [data, locale] = await Promise.all([
    getDungeonDetailData(slug, profile?.id ?? null),
    getServerLocale(profile?.locale),
  ]);

  if (!data.dungeon) {
    notFound();
  }

  return (
    <DungeonDetailClient
      dungeon={data.dungeon}
      crownRun={data.crownRun}
      runs={data.runs}
      activeChallenge={data.activeChallenge}
      catchupForSeason={data.catchupForSeason}
      currentProfile={profile}
      locale={locale}
    />
  );
}

export default function DungeonDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<div className="game-card h-64 animate-pulse" />}>
      <DungeonDetailContent params={params} />
    </Suspense>
  );
}
