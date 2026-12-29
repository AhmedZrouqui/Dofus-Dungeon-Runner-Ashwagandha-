import { NextResponse, type NextRequest } from "next/server";
import { sendTwoDayReminderWebhook } from "@/lib/discord/webhooks";
import { getEffectiveScore, rankChallengeRuns } from "@/lib/domain/ranking";
import type { Dungeon, Profile, Run, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentAuthContext } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const TWO_DAYS_MS = 48 * 60 * 60 * 1000;

async function isAuthorized(request: NextRequest): Promise<{
  ok: boolean;
  isAdmin: boolean;
}> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return { ok: true, isAdmin: false };
  }

  if (isSupabaseConfigured()) {
    const { profile } = await getCurrentAuthContext();
    if (profile?.is_admin) {
      return { ok: true, isAdmin: true };
    }
  }

  return { ok: false, isAdmin: false };
}

async function handleReminder(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Mode démo actif : configure Supabase & Discord." },
      { status: 503 },
    );
  }

  const auth = await isAuthorized(request);
  if (!auth.ok) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const force =
    auth.isAdmin && new URL(request.url).searchParams.get("force") === "1";

  const supabase = createAdminSupabaseClient();
  const { data: challengeData } = await supabase
    .from("weekly_challenges")
    .select("*")
    .eq("status", "active")
    .maybeSingle();

  if (!challengeData) {
    return NextResponse.json({ sent: false, reason: "no_active_challenge" });
  }

  const challenge = challengeData as WeeklyChallenge;
  const remainingMs = Date.parse(challenge.ends_at) - Date.now();

  if (!force) {
    if (challenge.reminder_2d_sent) {
      return NextResponse.json({ sent: false, reason: "already_sent" });
    }
    if (remainingMs <= 0 || remainingMs > TWO_DAYS_MS) {
      return NextResponse.json({ sent: false, reason: "outside_window" });
    }
  }

  const [dungeonRes, participantsRes, runsRes, profilesRes] = await Promise.all([
    supabase
      .from("dungeons")
      .select("*")
      .eq("id", challenge.dungeon_id)
      .maybeSingle(),
    supabase
      .from("challenge_participants")
      .select("profile_id, dofus_name")
      .eq("challenge_id", challenge.id),
    supabase.from("runs").select("*").eq("challenge_id", challenge.id),
    supabase.from("profiles").select("*"),
  ]);

  if (!dungeonRes.data) {
    return NextResponse.json({ sent: false, reason: "dungeon_missing" });
  }

  const profiles = (profilesRes.data as Profile[] | null) ?? [];
  const profilesById = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const runs = (runsRes.data as Run[] | null) ?? [];
  const submittedIds = new Set(runs.map((r) => r.profile_id));

  const participants =
    (participantsRes.data as Array<{
      profile_id: string;
      dofus_name: string | null;
    }> | null) ?? [];

  const pendingNames = participants
    .filter((p) => !submittedIds.has(p.profile_id))
    .map((p) => {
      const prof = profilesById[p.profile_id];
      return (
        p.dofus_name ||
        prof?.dofus_name ||
        prof?.discord_nickname ||
        "Aventurier"
      );
    });

  const ranked = rankChallengeRuns(runs, challenge.ranking_mode);
  const top = ranked[0] ?? null;
  const topProfile = top ? profilesById[top.profileId] : null;

  await sendTwoDayReminderWebhook({
    challenge,
    dungeon: dungeonRes.data as Dungeon,
    leaderName: topProfile
      ? topProfile.dofus_name || topProfile.discord_nickname
      : null,
    leaderScore: top ? getEffectiveScore(top.bestRun) : null,
    submittedCount: ranked.length,
    pendingNames,
  });

  await supabase
    .from("weekly_challenges")
    .update({ reminder_2d_sent: true })
    .eq("id", challenge.id);

  return NextResponse.json({ sent: true, pendingCount: pendingNames.length });
}

export async function GET(request: NextRequest) {
  return handleReminder(request);
}

export async function POST(request: NextRequest) {
  return handleReminder(request);
}
