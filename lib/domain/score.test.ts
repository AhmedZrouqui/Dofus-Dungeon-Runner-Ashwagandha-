import { describe, expect, it } from "vitest";
import { calculateRunScore } from "./score";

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
