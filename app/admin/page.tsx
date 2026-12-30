import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminClient } from "@/components/admin/AdminClient";
import { getAdminDashboardData } from "@/lib/data/queries";
import { getServerLocale } from "@/lib/i18n/server";
import { getCurrentAuthContext } from "@/lib/supabase/server";

async function AdminContent() {
  const { profile, isDemoMode } = await getCurrentAuthContext();
  if (!isDemoMode && (!profile || !profile.is_admin)) {
    redirect("/");
  }

  const [data, locale] = await Promise.all([
    getAdminDashboardData(profile),
    getServerLocale(profile?.locale),
  ]);

  const maxWeek = data.challenges.reduce(
    (max, ch) => Math.max(max, ch.week_number),
    0,
  );

  return (
    <AdminClient
      dungeons={data.dungeons}
      activeChallenge={data.activeChallenge}
      recentRuns={data.recentRuns}
      recentDungeonIds={data.recentDungeonIds}
      nextWeekNumber={maxWeek + 1}
      currentProfile={profile}
      characterPresets={data.characterPresets}
      locale={locale}
      isDemoMode={data.isDemoMode}
      defaultImportChannelId={process.env.DISCORD_SUBMISSIONS_CHANNEL_ID?.trim() ?? ""}
      currentSeason={data.currentSeason}
      pendingClassChangeRequests={data.pendingClassChangeRequests}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="game-card h-96 animate-pulse" />}>
      <AdminContent />
    </Suspense>
  );
}
