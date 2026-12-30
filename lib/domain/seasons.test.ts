import { describe, expect, it } from "vitest";
import { computeSeasonStreaks, getSeasonCatchupStatus } from "./seasons";
import type { RankableRun, WeeklyChallenge } from "./types";

function makeChallenge(overrides: Partial<WeeklyChallenge>): WeeklyChallenge {
  return {
    id: overrides.id ?? "ch-1",
    season: overrides.season ?? 1,
    week_number: overrides.week_number ?? 1,
    dungeon_id: overrides.dungeon_id ?? 10,
    title_fr: overrides.title_fr ?? "Défi",
    title_en: overrides.title_en ?? "Challenge",
    twist_fr: null,
    twist_en: null,
    ranking_mode: "score",
    starts_at: overrides.starts_at ?? "2026-12-01T00:00:00.000Z",
    ends_at: overrides.ends_at ?? "2026-12-08T00:00:00.000Z",
    status: overrides.status ?? "closed",
    created_by: null,
    created_at: overrides.created_at ?? "2026-12-01T00:00:00.000Z",
  };
}

function makeRun(overrides: Partial<RankableRun>): RankableRun {
  return {
    id: overrides.id ?? "r1",
    profile_id: overrides.profile_id ?? "p1",
    dungeon_id: overrides.dungeon_id ?? 10,
    challenge_id: overrides.challenge_id ?? null,
    duration_seconds: overrides.duration_seconds ?? 200,
    turns: overrides.turns ?? 8,
    score: overrides.score ?? 600,
    created_at: overrides.created_at ?? "2026-12-15T12:00:00.000Z",
  };
}

describe("getSeasonCatchupStatus", () => {
  it("allows subscribing immediately during week 1 when no closed weeks exist", () => {
    const ch1 = makeChallenge({ id: "w1", week_number: 1, dungeon_id: 10, status: "active" });
    const status = getSeasonCatchupStatus({ seasonChallenges: [ch1], userRuns: [] });
    expect(status.canSubscribe).toBe(true);
    expect(status.requiredWeeks).toHaveLength(0);
    expect(status.missingWeeks).toHaveLength(0);
  });

  it("blocks late joiner in week 3 until both closed week dungeons are cleared", () => {
    const w1 = makeChallenge({ id: "w1", week_number: 1, dungeon_id: 10, status: "closed", starts_at: "2026-12-01T00:00:00Z" });
    const w2 = makeChallenge({ id: "w2", week_number: 2, dungeon_id: 20, status: "closed", starts_at: "2026-12-08T00:00:00Z" });
    const w3 = makeChallenge({ id: "w3", week_number: 3, dungeon_id: 30, status: "active", starts_at: "2026-12-15T00:00:00Z" });

    const missingBoth = getSeasonCatchupStatus({
      seasonChallenges: [w1, w2, w3],
      userRuns: [],
    });
    expect(missingBoth.canSubscribe).toBe(false);
    expect(missingBoth.missingWeeks.map((w) => w.id)).toEqual(["w1", "w2"]);

    // Off-week run on dungeon 10 after season start clears w1
    const clearedOne = getSeasonCatchupStatus({
      seasonChallenges: [w1, w2, w3],
      userRuns: [makeRun({ dungeon_id: 10, challenge_id: null, created_at: "2026-12-16T10:00:00Z" })],
    });
    expect(clearedOne.canSubscribe).toBe(false);
    expect(clearedOne.missingWeeks.map((w) => w.id)).toEqual(["w2"]);

    // Clearing dungeon 20 unlocks season subscription
    const clearedAll = getSeasonCatchupStatus({
      seasonChallenges: [w1, w2, w3],
      userRuns: [
        makeRun({ id: "r1", dungeon_id: 10, challenge_id: null, created_at: "2026-12-16T10:00:00Z" }),
        makeRun({ id: "r2", dungeon_id: 20, challenge_id: null, created_at: "2026-12-16T11:00:00Z" }),
      ],
    });
    expect(clearedAll.canSubscribe).toBe(true);
    expect(clearedAll.missingWeeks).toHaveLength(0);
  });

  it("ignores old off-week runs from before the season started", () => {
    const w1 = makeChallenge({
      id: "w1",
      week_number: 1,
      dungeon_id: 10,
      status: "closed",
      starts_at: "2026-12-10T00:00:00Z",
    });
    const oldRun = makeRun({
      dungeon_id: 10,
      challenge_id: null,
      created_at: "2026-11-01T00:00:00Z",
    });

    const status = getSeasonCatchupStatus({ seasonChallenges: [w1], userRuns: [oldRun] });
    expect(status.canSubscribe).toBe(false);
    expect(status.missingWeeks).toHaveLength(1);
  });
});

describe("computeSeasonStreaks", () => {
  it("tracks completed weeks and flags perfect streaks", () => {
    const w1 = makeChallenge({ id: "w1", week_number: 1, status: "closed" });
    const w2 = makeChallenge({ id: "w2", week_number: 2, status: "active" });

    const streaks = computeSeasonStreaks({
      seasonChallenges: [w1, w2],
      seasonRuns: [
        makeRun({ id: "r1", profile_id: "p1", challenge_id: "w1" }),
        makeRun({ id: "r2", profile_id: "p1", challenge_id: "w1" }), // duplicate week attempt
        makeRun({ id: "r3", profile_id: "p1", challenge_id: "w2" }),
        makeRun({ id: "r4", profile_id: "p2", challenge_id: "w2" }),
        makeRun({ id: "r5", profile_id: "p2", challenge_id: null }), // catch-up run doesn't count as streak
      ],
    });

    expect(streaks.p1).toEqual({
      completedWeeks: 2,
      totalWeeks: 2,
      isPerfectStreak: true,
    });
    expect(streaks.p2).toEqual({
      completedWeeks: 1,
      totalWeeks: 2,
      isPerfectStreak: false,
    });
  });
});
