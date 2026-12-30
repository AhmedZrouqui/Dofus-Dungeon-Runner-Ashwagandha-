import type { RankableRun, WeeklyChallenge } from "./types";

export interface SeasonCatchupStatus {
  requiredWeeks: WeeklyChallenge[];
  missingWeeks: WeeklyChallenge[];
  canSubscribe: boolean;
}

export interface SeasonStreakInfo {
  completedWeeks: number;
  totalWeeks: number;
  isPerfectStreak: boolean;
}

const SEASON_START_GRACE_MS = 24 * 60 * 60 * 1000;

export function getSeasonStartMs(seasonChallenges: WeeklyChallenge[]): number {
  if (seasonChallenges.length === 0) return 0;
  let earliest = Infinity;
  for (const ch of seasonChallenges) {
    const ts = Date.parse(ch.starts_at);
    if (Number.isFinite(ts) && ts < earliest) {
      earliest = ts;
    }
  }
  if (!Number.isFinite(earliest)) return 0;
  return Math.max(0, earliest - SEASON_START_GRACE_MS);
}

export function getSeasonCatchupStatus(input: {
  seasonChallenges: WeeklyChallenge[];
  userRuns: RankableRun[];
}): SeasonCatchupStatus {
  const closedWeeks = input.seasonChallenges
    .filter((c) => c.status === "closed")
    .sort((a, b) => a.week_number - b.week_number);

  if (closedWeeks.length === 0) {
    return {
      requiredWeeks: [],
      missingWeeks: [],
      canSubscribe: true,
    };
  }

  const seasonStartMs = getSeasonStartMs(input.seasonChallenges);

  const missingWeeks = closedWeeks.filter((week) => {
    return !input.userRuns.some((run) => {
      if (run.challenge_id === week.id) return true;
      if (run.dungeon_id === week.dungeon_id) {
        const runTs = Date.parse(run.created_at);
        return Number.isFinite(runTs) && runTs >= seasonStartMs;
      }
      return false;
    });
  });

  return {
    requiredWeeks: closedWeeks,
    missingWeeks,
    canSubscribe: missingWeeks.length === 0,
  };
}

export function computeSeasonStreaks(input: {
  seasonChallenges: WeeklyChallenge[];
  seasonRuns: RankableRun[];
}): Record<string, SeasonStreakInfo> {
  const countableWeeks = input.seasonChallenges.filter(
    (c) => c.status === "closed" || c.status === "active",
  );
  const totalWeeks = countableWeeks.length;
  const challengeIds = new Set(countableWeeks.map((c) => c.id));

  const weeksByProfile = new Map<string, Set<string>>();
  for (const run of input.seasonRuns) {
    if (!run.challenge_id || !challengeIds.has(run.challenge_id)) continue;
    const set = weeksByProfile.get(run.profile_id) ?? new Set<string>();
    set.add(run.challenge_id);
    weeksByProfile.set(run.profile_id, set);
  }

  const out: Record<string, SeasonStreakInfo> = {};
  for (const [profileId, set] of weeksByProfile.entries()) {
    const completedWeeks = set.size;
    out[profileId] = {
      completedWeeks,
      totalWeeks,
      isPerfectStreak: totalWeeks > 0 && completedWeeks === totalWeeks,
    };
  }
  return out;
}
