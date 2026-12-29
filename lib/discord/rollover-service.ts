import { getDofusClassName } from "@/lib/data/classes";
import { evaluateCloseWeekBadges } from "@/lib/domain/badges";
import { computeWeeklyResults } from "@/lib/domain/points";
import {
  getNextMonday2359Utc,
  pickNextWeeklyDungeon,
} from "@/lib/domain/progression";
import {
  getEffectiveScore,
  getFinishOrder,
  rankChallengeRuns,
} from "@/lib/domain/ranking";
import type { Dungeon, Profile, Run, WeeklyChallenge } from "@/lib/domain/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  sendChallengeLaunchedWebhook,
  sendWeekEndedAnnouncementWebhook,
  sendWeekFinalClassementWebhook,
} from "./webhooks";

const GRACE_WINDOW_MS = 90 * 60 * 1000;

export async function closeChallengeAndNotify(challengeId: string): Promise<{
  closed: boolean;
  alreadyClosed?: boolean;
  resultsCount: number;
  badgesAwarded: number;
}> {
  const adminSupabase = createAdminSupabaseClient();
  const { data: chData } = await adminSupabase
    .from("weekly_challenges")
    .select("*")
    .eq("id", challengeId)
    .maybeSingle();

  if (!chData) {
    throw new Error("Défi introuvable");
  }

  const challenge = chData as WeeklyChallenge;
  if (challenge.status === "closed") {
    return { closed: false, alreadyClosed: true, resultsCount: 0, badgesAwarded: 0 };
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
    const dungeon = dungeonRes.data as Dungeon;
    const profiles = (profilesRes.data as Profile[] | null) ?? [];
    const profilesById = Object.fromEntries(profiles.map((p) => [p.id, p]));
    const runsById = Object.fromEntries(challengeRuns.map((r) => [r.id, r]));
    const finishOrder = getFinishOrder(challengeRuns);
    const firstProf = finishOrder.firstFinisherId
      ? profilesById[finishOrder.firstFinisherId]
      : null;
    const lastProf = finishOrder.lastFinisherId
      ? profilesById[finishOrder.lastFinisherId]
      : null;

    const winnerEntry = ranked[0] ?? null;
    const winnerProf = winnerEntry ? profilesById[winnerEntry.profileId] : null;

    // 1. Playful "Week Ended" announcement in Announcements channel
    await sendWeekEndedAnnouncementWebhook({
      challenge,
      dungeon,
      winnerName: winnerProf
        ? winnerProf.dofus_name || winnerProf.discord_nickname
        : null,
      winnerClassFr: winnerEntry
        ? getDofusClassName(
            winnerEntry.bestRun.dofus_class ?? winnerProf?.dofus_class,
            "fr",
          )
        : null,
      winnerScore: winnerEntry ? getEffectiveScore(winnerEntry.bestRun) : null,
      totalPlayers: ranked.length,
      totalRuns: challengeRuns.length,
    });

    // 2. Playful Final Classement in Classement / Scores channel
    await sendWeekFinalClassementWebhook({
      challenge,
      dungeon,
      results,
      runsById,
      profilesById,
      firstFinisherName: firstProf
        ? firstProf.dofus_name || firstProf.discord_nickname
        : null,
      lastFinisherName: lastProf
        ? lastProf.dofus_name || lastProf.discord_nickname
        : null,
    });
  }

  return {
    closed: true,
    resultsCount: results.length,
    badgesAwarded: closeBadges.length,
  };
}

export async function runWeeklyRollover(input: {
  force?: boolean;
  createdByProfileId?: string | null;
}): Promise<
  | {
      rolledOver: false;
      reason: string;
    }
  | {
      rolledOver: true;
      closedChallengeId: string | null;
      newChallenge: WeeklyChallenge;
      nextDungeon: Dungeon;
    }
> {
  const { force = false, createdByProfileId = null } = input;
  const adminSupabase = createAdminSupabaseClient();

  const [challengesRes, dungeonsRes] = await Promise.all([
    adminSupabase
      .from("weekly_challenges")
      .select("*")
      .order("season", { ascending: false })
      .order("week_number", { ascending: false }),
    adminSupabase.from("dungeons").select("*"),
  ]);

  const challenges = (challengesRes.data as WeeklyChallenge[] | null) ?? [];
  const allDungeons = (dungeonsRes.data as Dungeon[] | null) ?? [];
  const dungeonsById = new Map(allDungeons.map((d) => [d.id, d]));

  const activeChallenge = challenges.find((c) => c.status === "active") ?? null;
  const referenceChallenge = activeChallenge ?? challenges[0] ?? null;

  if (!force) {
    if (!activeChallenge) {
      return { rolledOver: false, reason: "no_active_challenge" };
    }
    const endsAtMs = Date.parse(activeChallenge.ends_at);
    if (endsAtMs > Date.now() + GRACE_WINDOW_MS) {
      return { rolledOver: false, reason: "not_due_yet" };
    }
  }

  const currentDungeon = referenceChallenge
    ? dungeonsById.get(referenceChallenge.dungeon_id) ?? null
    : null;
  const playedDungeonIds = challenges.map((c) => c.dungeon_id);

  const nextDungeon = pickNextWeeklyDungeon({
    currentDungeon,
    allDungeons,
    playedDungeonIds,
  });

  if (!nextDungeon) {
    return { rolledOver: false, reason: "no_eligible_dungeon" };
  }

  let closedChallengeId: string | null = null;
  if (activeChallenge) {
    await closeChallengeAndNotify(activeChallenge.id);
    closedChallengeId = activeChallenge.id;
  }

  const now = new Date();
  const nextEndsAt = getNextMonday2359Utc(now);
  const season = referenceChallenge?.season ?? 1;
  const nextWeekNumber = (referenceChallenge?.week_number ?? 0) + 1;

  const { data: created, error: insertError } = await adminSupabase
    .from("weekly_challenges")
    .insert({
      season,
      week_number: nextWeekNumber,
      dungeon_id: nextDungeon.id,
      title_fr: nextDungeon.name_fr,
      title_en: nextDungeon.name_en,
      twist_fr: null,
      twist_en: null,
      ranking_mode: "score",
      starts_at: now.toISOString(),
      ends_at: nextEndsAt.toISOString(),
      status: "active",
      created_by: createdByProfileId,
    })
    .select("*")
    .single();

  if (insertError || !created) {
    throw new Error(
      `Failed creating next weekly challenge: ${insertError?.message ?? "unknown"}`,
    );
  }

  const newChallenge = created as WeeklyChallenge;
  const messageId = await sendChallengeLaunchedWebhook(newChallenge, nextDungeon);
  if (messageId) {
    await adminSupabase
      .from("weekly_challenges")
      .update({ discord_message_id: messageId })
      .eq("id", newChallenge.id);
    newChallenge.discord_message_id = messageId;
  }

  return {
    rolledOver: true,
    closedChallengeId,
    newChallenge,
    nextDungeon,
  };
}
