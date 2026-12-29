import { calculateRunScore } from "./score";
import type { RankableRun, RankedEntry, RankingMode } from "./types";

function compareTimestampsAsc(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (ta !== tb) return ta - tb;
  return a.localeCompare(b);
}

export function getEffectiveScore(run: RankableRun): number {
  if (run.score !== null && run.score !== undefined) {
    return run.score;
  }
  return calculateRunScore(run.duration_seconds, run.turns).total;
}

export function compareRuns(
  a: RankableRun,
  b: RankableRun,
  mode: RankingMode,
): number {
  if (mode === "turns") {
    if (a.turns !== b.turns) return a.turns - b.turns;
    if (a.duration_seconds !== b.duration_seconds) {
      return a.duration_seconds - b.duration_seconds;
    }
    return compareTimestampsAsc(a.created_at, b.created_at);
  }

  if (mode === "score") {
    const scoreA = getEffectiveScore(a);
    const scoreB = getEffectiveScore(b);
    if (scoreA !== scoreB) return scoreB - scoreA;
    if (a.duration_seconds !== b.duration_seconds) {
      return a.duration_seconds - b.duration_seconds;
    }
    if (a.turns !== b.turns) return a.turns - b.turns;
    return compareTimestampsAsc(a.created_at, b.created_at);
  }

  // Default: time mode
  if (a.duration_seconds !== b.duration_seconds) {
    return a.duration_seconds - b.duration_seconds;
  }
  if (a.turns !== b.turns) return a.turns - b.turns;
  return compareTimestampsAsc(a.created_at, b.created_at);
}

export function rankChallengeRuns<T extends RankableRun>(
  runs: T[],
  mode: RankingMode,
): RankedEntry<T>[] {
  if (runs.length === 0) return [];

  const byProfile = new Map<string, { best: T; count: number }>();

  for (const run of runs) {
    const existing = byProfile.get(run.profile_id);
    if (!existing) {
      byProfile.set(run.profile_id, { best: run, count: 1 });
    } else {
      existing.count += 1;
      if (compareRuns(run, existing.best, mode) < 0) {
        existing.best = run;
      }
    }
  }

  return Array.from(byProfile.entries())
    .sort(([, a], [, b]) => compareRuns(a.best, b.best, mode))
    .map(([profileId, entry], idx) => ({
      rank: idx + 1,
      profileId,
      bestRun: entry.best,
      attemptCount: entry.count,
    }));
}

export function findDungeonCrown<T extends RankableRun>(runs: T[]): T | null {
  if (runs.length === 0) return null;
  let best = runs[0];
  for (let i = 1; i < runs.length; i += 1) {
    if (compareRuns(runs[i], best, "time") < 0) {
      best = runs[i];
    }
  }
  return best;
}

export function didDethroneLeader(
  previousLeaderRun: RankableRun | null,
  candidateRun: RankableRun,
  mode: RankingMode,
): boolean {
  if (!previousLeaderRun) return false;
  if (previousLeaderRun.profile_id === candidateRun.profile_id) return false;
  return compareRuns(candidateRun, previousLeaderRun, mode) < 0;
}

export interface FinishOrderSummary {
  firstFinisherId: string | null;
  lastFinisherId: string | null;
  finishOrderIds: string[];
}

/**
 * Tracks who finished first and last during a challenge week based on each player's
 * earliest valid submission. Purely informational — never affects scores.
 */
export function getFinishOrder(runs: RankableRun[]): FinishOrderSummary {
  if (runs.length === 0) {
    return { firstFinisherId: null, lastFinisherId: null, finishOrderIds: [] };
  }

  const earliestByProfile = new Map<string, string>();
  for (const run of runs) {
    const prev = earliestByProfile.get(run.profile_id);
    if (!prev || compareTimestampsAsc(run.created_at, prev) < 0) {
      earliestByProfile.set(run.profile_id, run.created_at);
    }
  }

  const ordered = Array.from(earliestByProfile.entries())
    .sort(([, ta], [, tb]) => compareTimestampsAsc(ta, tb))
    .map(([profileId]) => profileId);

  return {
    firstFinisherId: ordered[0] ?? null,
    lastFinisherId: ordered.length > 1 ? ordered[ordered.length - 1] : null,
    finishOrderIds: ordered,
  };
}
