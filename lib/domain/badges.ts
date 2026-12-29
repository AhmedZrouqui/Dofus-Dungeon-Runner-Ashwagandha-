import { compareRuns, didDethroneLeader, rankChallengeRuns } from "./ranking";
import type {
  BadgeAward,
  BadgeKey,
  RankableRun,
  RankedEntry,
  RankingMode,
} from "./types";

const PHOTO_FINISH_WINDOW_MS = 2 * 60 * 60 * 1000;

const EXPLORER_MILESTONES: Array<{ threshold: number; key: BadgeKey }> = [
  { threshold: 5, key: "explorer_5" },
  { threshold: 15, key: "explorer_15" },
  { threshold: 30, key: "explorer_30" },
];

export interface EvaluateSubmissionBadgesInput {
  run: RankableRun;
  challengeId: string | null;
  rankingMode: RankingMode;
  priorChallengeRuns: RankableRun[];
  profileUniqueDungeonIds: number[];
}

export function evaluateSubmissionBadges(
  input: EvaluateSubmissionBadgesInput,
): BadgeAward[] {
  const {
    run,
    challengeId,
    rankingMode,
    priorChallengeRuns,
    profileUniqueDungeonIds,
  } = input;

  const awards: BadgeAward[] = [];

  if (challengeId) {
    if (priorChallengeRuns.length === 0) {
      awards.push({
        profile_id: run.profile_id,
        badge_key: "first_blood",
        challenge_id: challengeId,
      });
    } else {
      const rankedBefore = rankChallengeRuns(priorChallengeRuns, rankingMode);
      const previousLeaderRun = rankedBefore[0]?.bestRun ?? null;
      if (didDethroneLeader(previousLeaderRun, run, rankingMode)) {
        awards.push({
          profile_id: run.profile_id,
          badge_key: "crown_stealer",
          challenge_id: challengeId,
        });
      }
    }

    const playerPriorRuns = priorChallengeRuns
      .filter((r) => r.profile_id === run.profile_id)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

    if (playerPriorRuns.length > 0) {
      let currentPb = playerPriorRuns[0];
      let improvements = 0;

      for (let i = 1; i < playerPriorRuns.length; i += 1) {
        if (compareRuns(playerPriorRuns[i], currentPb, rankingMode) < 0) {
          improvements += 1;
          currentPb = playerPriorRuns[i];
        }
      }

      if (compareRuns(run, currentPb, rankingMode) < 0) {
        improvements += 1;
      }

      if (improvements >= 3) {
        awards.push({
          profile_id: run.profile_id,
          badge_key: "grinder",
          challenge_id: challengeId,
        });
      }
    }
  }

  const uniqueCount = new Set(profileUniqueDungeonIds).size;
  for (const milestone of EXPLORER_MILESTONES) {
    if (uniqueCount >= milestone.threshold) {
      awards.push({
        profile_id: run.profile_id,
        badge_key: milestone.key,
        challenge_id: null,
      });
    }
  }

  return awards;
}

export interface EvaluateCloseWeekBadgesInput {
  challengeId: string;
  endsAt: string;
  rankedEntries: RankedEntry[];
}

export function evaluateCloseWeekBadges(
  input: EvaluateCloseWeekBadgesInput,
): BadgeAward[] {
  const { challengeId, endsAt, rankedEntries } = input;
  const endsAtMs = Date.parse(endsAt);
  const windowStartMs = endsAtMs - PHOTO_FINISH_WINDOW_MS;

  const awards: BadgeAward[] = [];

  for (const entry of rankedEntries) {
    if (entry.rank > 3) continue;
    const submittedMs = Date.parse(entry.bestRun.created_at);
    if (submittedMs >= windowStartMs && submittedMs <= endsAtMs) {
      awards.push({
        profile_id: entry.profileId,
        badge_key: "photo_finish",
        challenge_id: challengeId,
      });
    }
  }

  return awards;
}
