import { describe, expect, it } from "vitest";
import { calculateRunScore, getScoreTier } from "./score";

describe("calculateRunScore", () => {
  it("splits points symmetrically between time and turns around benchmarks", () => {
    const mid = calculateRunScore(360, 12);
    expect(mid.timeScore).toBe(250);
    expect(mid.turnsScore).toBe(250);
    expect(mid.total).toBe(500);
  });

  it("gives strictly higher score to faster clears and fewer turns", () => {
    const fast = calculateRunScore(180, 6);
    const medium = calculateRunScore(360, 12);
    const slow = calculateRunScore(900, 24);

    expect(fast.total).toBeGreaterThan(medium.total);
    expect(medium.total).toBeGreaterThan(slow.total);
    expect(fast.total).toBeLessThanOrEqual(1000);
    expect(slow.total).toBeGreaterThanOrEqual(1);
  });

  it("clamps invalid zero/negative values safely to >= 1", () => {
    const clamped = calculateRunScore(0, 0);
    expect(clamped.total).toBeGreaterThanOrEqual(1);
    expect(clamped.total).toBeLessThanOrEqual(1000);
  });
});

describe("getScoreTier", () => {
  it("maps every score bracket to the right playful tier", () => {
    expect(getScoreTier(850).key).toBe("legendary");
    expect(getScoreTier(800).key).toBe("legendary");
    expect(getScoreTier(720).key).toBe("master");
    expect(getScoreTier(680).key).toBe("master");
    expect(getScoreTier(600).key).toBe("champion");
    expect(getScoreTier(560).key).toBe("champion");
    expect(getScoreTier(500).key).toBe("adventurer");
    expect(getScoreTier(440).key).toBe("adventurer");
    expect(getScoreTier(350).key).toBe("apprentice");
    expect(getScoreTier(320).key).toBe("apprentice");
    expect(getScoreTier(319).key).toBe("survivor");
    expect(getScoreTier(100).key).toBe("survivor");
  });
});
