import { describe, expect, it } from "vitest";
import { computeWeeklyResults, pointsForRank } from "./points";
import { calculateRunScore } from "./score";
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
  it("keeps legacy rank points table exported", () => {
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
        rankingMode: "score",
        challengeRuns: [],
        priorDungeonRuns: [],
      }),
    ).toEqual([]);
  });

  it("uses actual run scores as weekly points and marks only the single fastest run as broke_crown", () => {
    const priorRuns = [
      makeRun({
        id: "old",
        profile_id: "p0",
        challenge_id: null,
        duration_seconds: 250,
        created_at: "2026-12-01T10:00:00.000Z",
      }),
    ];
    const challengeRuns = [
      makeRun({ id: "c1", profile_id: "p1", duration_seconds: 96, turns: 7, score: 711 }),
      makeRun({ id: "c2", profile_id: "p2", duration_seconds: 223, turns: 8, score: 609 }),
      makeRun({ id: "c3", profile_id: "p3", duration_seconds: 212, turns: 12, score: 565 }),
    ];

    const results = computeWeeklyResults({
      challengeId: "ch-1",
      rankingMode: "score",
      challengeRuns,
      priorDungeonRuns: priorRuns,
    });

    expect(results).toEqual([
      { challenge_id: "ch-1", profile_id: "p1", best_run_id: "c1", rank: 1, points: 711, broke_crown: true },
      { challenge_id: "ch-1", profile_id: "p2", best_run_id: "c2", rank: 2, points: 609, broke_crown: false },
      { challenge_id: "ch-1", profile_id: "p3", best_run_id: "c3", rank: 3, points: 565, broke_crown: false },
    ]);
  });

  it("awards broke_crown only to the single fastest run on an inaugural dungeon with no prior runs", () => {
    const challengeRuns = [
      makeRun({ id: "r-slow", profile_id: "p1", duration_seconds: 310, turns: 10 }),
      makeRun({ id: "r-fast", profile_id: "p2", duration_seconds: 180, turns: 8 }),
    ];

    const results = computeWeeklyResults({
      challengeId: "ch-1",
      rankingMode: "score",
      challengeRuns,
      priorDungeonRuns: [],
    });

    expect(results).toEqual([
      {
        challenge_id: "ch-1",
        profile_id: "p2",
        best_run_id: "r-fast",
        rank: 1,
        points: calculateRunScore(180, 8).total,
        broke_crown: true,
      },
      {
        challenge_id: "ch-1",
        profile_id: "p1",
        best_run_id: "r-slow",
        rank: 2,
        points: calculateRunScore(310, 10).total,
        broke_crown: false,
      },
    ]);
  });
});
