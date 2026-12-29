import { describe, expect, it } from "vitest";
import { evaluateCloseWeekBadges, evaluateSubmissionBadges } from "./badges";
import type { RankableRun } from "./types";

const makeRun = (overrides: Partial<RankableRun>): RankableRun => ({
  id: overrides.id ?? "r1",
  profile_id: overrides.profile_id ?? "p1",
  dungeon_id: overrides.dungeon_id ?? 1,
  challenge_id: overrides.challenge_id ?? "ch-1",
  duration_seconds: overrides.duration_seconds ?? 300,
  turns: overrides.turns ?? 10,
  score: overrides.score ?? null,
  created_at: overrides.created_at ?? "2026-12-29T10:00:00.000Z",
});

describe("evaluateSubmissionBadges", () => {
  it("awards first_blood on the very first weekly run", () => {
    const run = makeRun({ id: "r1", profile_id: "p1" });
    const awards = evaluateSubmissionBadges({
      run,
      challengeId: "ch-1",
      rankingMode: "time",
      priorChallengeRuns: [],
      profileUniqueDungeonIds: [1],
    });

    expect(awards).toEqual([
      { profile_id: "p1", badge_key: "first_blood", challenge_id: "ch-1" },
    ]);
  });

  it("awards crown_stealer when displacing another leader from #1", () => {
    const prior = [makeRun({ id: "r0", profile_id: "p0", duration_seconds: 250 })];
    const run = makeRun({ id: "r1", profile_id: "p1", duration_seconds: 200 });
    const awards = evaluateSubmissionBadges({
      run,
      challengeId: "ch-1",
      rankingMode: "time",
      priorChallengeRuns: prior,
      profileUniqueDungeonIds: [1],
    });

    expect(awards).toContainEqual({
      profile_id: "p1",
      badge_key: "crown_stealer",
      challenge_id: "ch-1",
    });
  });

  it("awards grinder only after 3+ personal best improvements in a single week", () => {
    const priorImproving = [
      makeRun({ id: "r1", duration_seconds: 500, created_at: "2026-12-29T08:00:00Z" }),
      makeRun({ id: "r2", duration_seconds: 400, created_at: "2026-12-29T09:00:00Z" }),
      makeRun({ id: "r3", duration_seconds: 300, created_at: "2026-12-29T10:00:00Z" }),
    ];
    const runImproving = makeRun({ id: "r4", duration_seconds: 200, created_at: "2026-12-29T11:00:00Z" });
    expect(
      evaluateSubmissionBadges({
        run: runImproving,
        challengeId: "ch-1",
        rankingMode: "time",
        priorChallengeRuns: priorImproving,
        profileUniqueDungeonIds: [1],
      }),
    ).toContainEqual({ profile_id: "p1", badge_key: "grinder", challenge_id: "ch-1" });

    const priorNonImproving = [
      makeRun({ id: "r1", duration_seconds: 200, created_at: "2026-12-29T08:00:00Z" }),
      makeRun({ id: "r2", duration_seconds: 250, created_at: "2026-12-29T09:00:00Z" }),
      makeRun({ id: "r3", duration_seconds: 240, created_at: "2026-12-29T10:00:00Z" }),
    ];
    const runSlower = makeRun({ id: "r4", duration_seconds: 230, created_at: "2026-12-29T11:00:00Z" });
    expect(
      evaluateSubmissionBadges({
        run: runSlower,
        challengeId: "ch-1",
        rankingMode: "time",
        priorChallengeRuns: priorNonImproving,
        profileUniqueDungeonIds: [1],
      }).map((b) => b.badge_key),
    ).not.toContain("grinder");
  });

  it("awards explorer milestone badges with null challenge_id", () => {
    const run = makeRun({ id: "r1", profile_id: "p1", challenge_id: null });
    const ids30 = Array.from({ length: 30 }, (_, i) => i + 1);
    const awards = evaluateSubmissionBadges({
      run,
      challengeId: null,
      rankingMode: "time",
      priorChallengeRuns: [],
      profileUniqueDungeonIds: ids30,
    });

    expect(awards).toEqual([
      { profile_id: "p1", badge_key: "explorer_5", challenge_id: null },
      { profile_id: "p1", badge_key: "explorer_15", challenge_id: null },
      { profile_id: "p1", badge_key: "explorer_30", challenge_id: null },
    ]);
  });
});

describe("evaluateCloseWeekBadges", () => {
  it("awards photo_finish only to podium entries within 2 hours of endsAt", () => {
    const endsAt = "2026-12-29T20:00:00.000Z";
    const awards = evaluateCloseWeekBadges({
      challengeId: "ch-1",
      endsAt,
      rankedEntries: [
        { rank: 1, profileId: "p1", attemptCount: 1, bestRun: makeRun({ id: "a", profile_id: "p1", created_at: "2026-12-29T18:00:00.000Z" }) },
        { rank: 2, profileId: "p2", attemptCount: 1, bestRun: makeRun({ id: "b", profile_id: "p2", created_at: "2026-12-29T17:59:59.000Z" }) },
        { rank: 3, profileId: "p3", attemptCount: 1, bestRun: makeRun({ id: "c", profile_id: "p3", created_at: "2026-12-29T19:45:00.000Z" }) },
        { rank: 4, profileId: "p4", attemptCount: 1, bestRun: makeRun({ id: "d", profile_id: "p4", created_at: "2026-12-29T19:50:00.000Z" }) },
      ],
    });

    expect(awards).toEqual([
      { profile_id: "p1", badge_key: "photo_finish", challenge_id: "ch-1" },
      { profile_id: "p3", badge_key: "photo_finish", challenge_id: "ch-1" },
    ]);
  });
});
