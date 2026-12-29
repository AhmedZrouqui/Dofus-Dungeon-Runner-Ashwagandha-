import { compareRuns, findDungeonCrown, rankChallengeRuns } from "./ranking";
import type { RankableRun, RankingMode, WeeklyResultDraft } from "./types";

const RANK_POINTS: Record<number, number> = {
  1: 25,
  2: 18,
  3: 15,
  4: 12,
  5: 10,
};

export const CROWN_BONUS_POINTS = 3;

export function pointsForRank(rank: number): number {
  return RANK_POINTS[rank] ?? 5;
}

export interface ComputeWeeklyResultsInput {
  challengeId: string;
  rankingMode: RankingMode;
  challengeRuns: RankableRun[];
  priorDungeonRuns: RankableRun[];
}

export function computeWeeklyResults(
  input: ComputeWeeklyResultsInput,
): WeeklyResultDraft[] {
  const { challengeId, rankingMode, challengeRuns, priorDungeonRuns } = input;
  const ranked = rankChallengeRuns(challengeRuns, rankingMode);
  if (ranked.length === 0) return [];

  const priorCrown = findDungeonCrown(priorDungeonRuns);

  return ranked.map((entry) => {
    const brokeCrown =
      priorCrown === null || compareRuns(entry.bestRun, priorCrown, "time") < 0;
    const basePoints = pointsForRank(entry.rank);

    return {
      challenge_id: challengeId,
      profile_id: entry.profileId,
      best_run_id: entry.bestRun.id,
      rank: entry.rank,
      points: basePoints + (brokeCrown ? CROWN_BONUS_POINTS : 0),
      broke_crown: brokeCrown,
    };
  });
}
