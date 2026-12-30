import { NextResponse } from "next/server";
import { closeChallengeAndNotify } from "@/lib/discord/rollover-service";
import type { Season, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCurrentAuthContext } from "@/lib/supabase/server";

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile?.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  const adminSupabase = createAdminSupabaseClient();

  const { data: activeSeasonRow } = await adminSupabase
    .from("seasons")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!activeSeasonRow) {
    return NextResponse.json(
      { error: "Aucune saison active à clôturer." },
      { status: 404 },
    );
  }
  const activeSeason = activeSeasonRow as Season;

  // Close any active weekly challenge in this season first
  const { data: activeChallengeRow } = await adminSupabase
    .from("weekly_challenges")
    .select("*")
    .eq("season", activeSeason.season)
    .eq("status", "active")
    .maybeSingle();

  if (activeChallengeRow) {
    await closeChallengeAndNotify((activeChallengeRow as WeeklyChallenge).id);
  }

  const nowIso = new Date().toISOString();
  await adminSupabase
    .from("seasons")
    .update({ status: "closed", ended_at: nowIso })
    .eq("season", activeSeason.season);

  const nextSeasonNum = activeSeason.season + 1;
  const { data: nextSeason, error: nextErr } = await adminSupabase
    .from("seasons")
    .upsert(
      {
        season: nextSeasonNum,
        title_fr: `Saison ${nextSeasonNum}`,
        title_en: `Season ${nextSeasonNum}`,
        status: "active",
        started_at: nowIso,
        ended_at: null,
      },
      { onConflict: "season" },
    )
    .select("*")
    .single();

  if (nextErr) {
    return NextResponse.json(
      { error: `Saison clôturée mais erreur ouverture S${nextSeasonNum} : ${nextErr.message}` },
      { status: 500 },
    );
  }

  return NextResponse.json({
    closedSeason: activeSeason.season,
    nextSeason,
  });
}
