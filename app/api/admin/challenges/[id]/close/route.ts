import { NextResponse, type NextRequest } from "next/server";
import { sendWeekClosedWebhook } from "@/lib/discord/webhooks";
import { evaluateCloseWeekBadges } from "@/lib/domain/badges";
import { computeWeeklyResults } from "@/lib/domain/points";
import { rankChallengeRuns } from "@/lib/domain/ranking";
import type { Dungeon, Profile, Run, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: challengeId } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase pour clôturer la semaine." },
      { status: 503 },
    );
  }

  const { profile } = await getCurrentAuthContext();
  if (!profile || !profile.is_admin) {
    return NextResponse.json({ error: "Réservé aux admins" }, { status: 403 });
  }

  const adminSupabase = createAdminSupabaseClient();
  const { data: chData } = await adminSupabase
    .from("weekly_challenges")
    .select("*")
    .eq("id", challengeId)
    .maybeSingle();

  if (!chData) {
    return NextResponse.json({ error: "Défi introuvable" }, { status: 404 });
  }

  const challenge = chData as WeeklyChallenge;
  if (challenge.status === "closed") {
    return NextResponse.json({ error: "Déjà clôturé" }, { status: 409 });
  }

  const [challengeRunsRes, priorDungeonRunsRes, dungeonRes, profilesRes] =
    await Promise.all([
      adminSupabase
        .from("runs")
        .select("*")
        .eq("challenge_id", challenge.id),
      adminSupabase
        .from("runs")
        .select("*")
        .eq("dungeon_id", challenge.dungeon_id)
        .or(`challenge_id.is.null,challenge_id.neq.${challenge.id}`),
      adminSupabase
        .from("dungeons")
        .select("*")
        .eq("id", challenge.dungeon_id)
        .maybeSingle(),
      adminSupabase.from("profiles").select("*"),
    ]);

  const challengeRuns = (challengeRunsRes.data as Run[] | null) ?? [];
  const priorDungeonRuns = (priorDungeonRunsRes.data as Run[] | null) ?? [];
  const ranked = rankChallengeRuns(challengeRuns, challenge.ranking_mode);

  const results = computeWeeklyResults({
    challengeId: challenge.id,
    rankingMode: challenge.ranking_mode,
    challengeRuns,
    priorDungeonRuns,
  });

  if (results.length > 0) {
    await adminSupabase
      .from("weekly_results")
      .upsert(results, { onConflict: "challenge_id,profile_id" });
  }

  const closeBadges = evaluateCloseWeekBadges({
    challengeId: challenge.id,
    endsAt: challenge.ends_at,
    rankedEntries: ranked,
  });

  for (const badge of closeBadges) {
    await adminSupabase.from("user_badges").insert(badge).then(
      () => undefined,
      () => undefined,
    );
  }

  await adminSupabase
    .from("weekly_challenges")
    .update({ status: "closed" })
    .eq("id", challenge.id);

  if (dungeonRes.data) {
    const profiles = (profilesRes.data as Profile[] | null) ?? [];
    const profilesById = Object.fromEntries(profiles.map((p) => [p.id, p]));
    void sendWeekClosedWebhook({
      challenge,
      dungeon: dungeonRes.data as Dungeon,
      results,
      profilesById,
    });
  }

  return NextResponse.json({
    closed: true,
    resultsCount: results.length,
    badgesAwarded: closeBadges.length,
  });
}
