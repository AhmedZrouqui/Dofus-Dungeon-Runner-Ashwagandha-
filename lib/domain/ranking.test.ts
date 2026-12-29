import { describe, expect, it } from "vitest";
import {
  compareRuns,
  didDethroneLeader,
  findDungeonCrown,
  getFinishOrder,
  rankChallengeRuns,
} from "./ranking";
import { calculateRunScore } from "./score";
import type { RankableRun } from "./types";

const makeRun = (overrides: Partial<RankableRun>): RankableRun => ({
  id: overrides.id ?? "run-1",
  profile_id: overrides.profile_id ?? "p1",
  dungeon_id: overrides.dungeon_id ?? 1,
  challenge_id: overrides.challenge_id ?? "ch-1",
  duration_seconds: overrides.duration_seconds ?? 300,
  turns: overrides.turns ?? 10,
  score: overrides.score ?? null,
  created_at: overrides.created_at ?? "2026-12-29T10:00:00.000Z",
});

describe("compareRuns", () => {
  it("ranks by duration asc, then turns asc, then created_at asc in time mode", () => {
    const faster = makeRun({ id: "a", duration_seconds: 200, turns: 15 });
    const slower = makeRun({ id: "b", duration_seconds: 250, turns: 8 });
    expect(compareRuns(faster, slower, "time")).toBeLessThan(0);

    const sameTimeFewerTurns = makeRun({ id: "c", duration_seconds: 200, turns: 10 });
    expect(compareRuns(sameTimeFewerTurns, faster, "time")).toBeLessThan(0);

    const earlier = makeRun({
      id: "d",
      duration_seconds: 200,
      turns: 10,
      created_at: "2026-12-29T09:00:00.000Z",
    });
    expect(compareRuns(earlier, sameTimeFewerTurns, "time")).toBeLessThan(0);
  });

  it("ranks by turns asc, then duration asc, then created_at asc in turns mode", () => {
    const fewerTurns = makeRun({ id: "a", turns: 5, duration_seconds: 500 });
    const fasterTime = makeRun({ id: "b", turns: 7, duration_seconds: 120 });
    expect(compareRuns(fewerTurns, fasterTime, "turns")).toBeLessThan(0);

    const sameTurnsFaster = makeRun({ id: "c", turns: 5, duration_seconds: 300 });
    expect(compareRuns(sameTurnsFaster, fewerTurns, "turns")).toBeLessThan(0);
  });

  it("ranks by score desc (falling back to computed Time+Turns score when null), then duration asc", () => {
    const highScore = makeRun({ id: "a", score: 750, duration_seconds: 500 });
    const lowScore = makeRun({ id: "b", score: 450, duration_seconds: 120 });
    const nullFast = makeRun({ id: "c", score: null, duration_seconds: 180, turns: 6 });
    const expectedNullScore = calculateRunScore(180, 6).total;
    const lowerExplicit = makeRun({
      id: "d",
      score: expectedNullScore - 10,
      duration_seconds: 180,
      turns: 6,
    });

    expect(compareRuns(highScore, lowScore, "score")).toBeLessThan(0);
    expect(compareRuns(nullFast, lowerExplicit, "score")).toBeLessThan(0);

    const tieFaster = makeRun({ id: "e", score: 750, duration_seconds: 300 });
    expect(compareRuns(tieFaster, highScore, "score")).toBeLessThan(0);
  });
});

describe("rankChallengeRuns", () => {
  it("deduplicates by personal best per player and tracks attemptCount", () => {
    const runs = [
      makeRun({ id: "r1", profile_id: "p1", duration_seconds: 400 }),
      makeRun({ id: "r2", profile_id: "p1", duration_seconds: 250 }),
      makeRun({ id: "r3", profile_id: "p1", duration_seconds: 300 }),
      makeRun({ id: "r4", profile_id: "p2", duration_seconds: 220 }),
      makeRun({ id: "r5", profile_id: "p3", duration_seconds: 260 }),
    ];

    const ranked = rankChallengeRuns(runs, "time");
    expect(
      ranked.map((e) => ({
        rank: e.rank,
        profileId: e.profileId,
        runId: e.bestRun.id,
        attempts: e.attemptCount,
      })),
    ).toEqual([
      { rank: 1, profileId: "p2", runId: "r4", attempts: 1 },
      { rank: 2, profileId: "p1", runId: "r2", attempts: 3 },
      { rank: 3, profileId: "p3", runId: "r5", attempts: 1 },
    ]);
  });

  it("returns empty array when given no runs", () => {
    expect(rankChallengeRuns([], "time")).toEqual([]);
  });
});

describe("findDungeonCrown", () => {
  it("always selects fastest duration, then fewest turns, then earliest submission", () => {
    expect(findDungeonCrown([])).toBeNull();
    const runs = [
      makeRun({ id: "slow-low-turns", duration_seconds: 300, turns: 5 }),
      makeRun({ id: "fast-high-turns", duration_seconds: 180, turns: 20 }),
      makeRun({ id: "fast-low-turns", duration_seconds: 180, turns: 12 }),
    ];
    expect(findDungeonCrown(runs)?.id).toBe("fast-low-turns");
  });
});

describe("didDethroneLeader", () => {
  it("detects when a different player takes #1", () => {
    const prevLeader = makeRun({ id: "old", profile_id: "p1", duration_seconds: 240 });
    const challenger = makeRun({ id: "new", profile_id: "p2", duration_seconds: 220 });
    const samePlayer = makeRun({ id: "pb", profile_id: "p1", duration_seconds: 210 });
    const slower = makeRun({ id: "slow", profile_id: "p2", duration_seconds: 260 });

    expect(didDethroneLeader(null, challenger, "time")).toBe(false);
    expect(didDethroneLeader(prevLeader, challenger, "time")).toBe(true);
    expect(didDethroneLeader(prevLeader, samePlayer, "time")).toBe(false);
    expect(didDethroneLeader(prevLeader, slower, "time")).toBe(false);
  });
});

describe("getFinishOrder", () => {
  it("tracks first and last player to finish based on earliest attempt per player", () => {
    expect(getFinishOrder([])).toEqual({
      firstFinisherId: null,
      lastFinisherId: null,
      finishOrderIds: [],
    });

    const runs = [
      makeRun({ id: "r1", profile_id: "p1", created_at: "2026-12-26T10:00:00Z" }),
      makeRun({ id: "r2", profile_id: "p2", created_at: "2026-12-27T10:00:00Z" }),
      makeRun({ id: "r3", profile_id: "p1", created_at: "2026-12-29T10:00:00Z" }),
      makeRun({ id: "r4", profile_id: "p3", created_at: "2026-12-28T10:00:00Z" }),
    ];

    expect(getFinishOrder(runs)).toEqual({
      firstFinisherId: "p1",
      lastFinisherId: "p3",
      finishOrderIds: ["p1", "p2", "p3"],
    });
  });

  it("returns null lastFinisherId when only one player has submitted", () => {
    const runs = [
      makeRun({ id: "r1", profile_id: "p1", created_at: "2026-12-26T10:00:00Z" }),
    ];
    expect(getFinishOrder(runs)).toEqual({
      firstFinisherId: "p1",
      lastFinisherId: null,
      finishOrderIds: ["p1"],
    });
  });
});
