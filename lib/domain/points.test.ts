import { describe, expect, it } from "vitest";
import { computeWeeklyResults, pointsForRank } from "./points";
import type { RankableRun } from "./types";

const makeRun = (overrides: Partial<RankableRun>): RankableRun => ({
  id: overrides.id ?? "r1",
  profile_id: overrides.profile_id ?? "p1",
  dungeon_id: overrides.dungeon_id ?? 42,
  challenge_id: overrides.challenge_id ?? "ch-1",
  duration_seconds: overrides.duration_seconds ?? 300,
  turns: overrides.turns ?? 10,
  score: overrides.score ?? null,
  created_at: overrides.created_at ?? "2026-12-29T10:00:00.000Z",
});

describe("pointsForRank", () => {
  it("returns exact season points table", () => {
    expect(pointsForRank(1)).toBe(25);
    expect(pointsForRank(2)).toBe(18);
    expect(pointsForRank(3)).toBe(15);
    expect(pointsForRank(4)).toBe(12);
    expect(pointsForRank(5)).toBe(10);
    expect(pointsForRank(6)).toBe(5);
    expect(pointsForRank(12)).toBe(5);
  });
});

describe("computeWeeklyResults", () => {
  it("returns empty array when challenge has no runs", () => {
    expect(
      computeWeeklyResults({
        challengeId: "ch-1",
        rankingMode: "time",
        challengeRuns: [],
        priorDungeonRuns: [],
      }),
    ).toEqual([]);
  });

  it("awards +3 bonus to players who broke or set the inaugural dungeon crown", () => {
    const priorRuns = [
      makeRun({ id: "old", profile_id: "p0", challenge_id: null, duration_seconds: 250, created_at: "2026-12-01T10:00:00.000Z" }),
    ];
    const challengeRuns = [
      makeRun({ id: "c1", profile_id: "p1", duration_seconds: 220 }),
      makeRun({ id: "c2", profile_id: "p2", duration_seconds: 240 }),
      makeRun({ id: "c3", profile_id: "p3", duration_seconds: 300 }),
    ];

    const results = computeWeeklyResults({
      challengeId: "ch-1",
      rankingMode: "time",
      challengeRuns,
      priorDungeonRuns: priorRuns,
    });

    expect(results).toEqual([
      { challenge_id: "ch-1", profile_id: "p1", best_run_id: "c1", rank: 1, points: 28, broke_crown: true },
      { challenge_id: "ch-1", profile_id: "p2", best_run_id: "c2", rank: 2, points: 21, broke_crown: true },
      { challenge_id: "ch-1", profile_id: "p3", best_run_id: "c3", rank: 3, points: 15, broke_crown: false },
    ]);
  });

  it("awards +3 crown bonus on an inaugural run when no prior dungeon run exists", () => {
    const challengeRuns = [
      makeRun({ id: "first", profile_id: "p1", duration_seconds: 310 }),
    ];

    const results = computeWeeklyResults({
      challengeId: "ch-1",
      rankingMode: "time",
      challengeRuns,
      priorDungeonRuns: [],
    });

    expect(results).toEqual([
      { challenge_id: "ch-1", profile_id: "p1", best_run_id: "first", rank: 1, points: 28, broke_crown: true },
    ]);
  });
});
