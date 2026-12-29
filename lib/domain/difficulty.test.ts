import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_LEVELS,
  IMPOSSIBLE_DIFFICULTY,
  getDifficultyInfo,
  matchesDifficultyFilter,
} from "./difficulty";

describe("getDifficultyInfo", () => {
  it("defines all 10 star levels with Khbyez at 1 and L9lawi la rbe7ti at 10", () => {
    expect(DIFFICULTY_LEVELS).toHaveLength(10);
    expect(getDifficultyInfo(1)?.label).toBe("Khbyez");
    expect(getDifficultyInfo(10)?.label).toBe("L9lawi la rbe7ti");
  });

  it("maps 100 to the special IMPOSSIBLE final-boss tier", () => {
    const impossible = getDifficultyInfo(IMPOSSIBLE_DIFFICULTY);
    expect(impossible?.label).toBe("IMPOSSIBLE");
    expect(impossible?.isImpossible).toBe(true);
  });

  it("returns null for null, undefined, or out-of-range values", () => {
    expect(getDifficultyInfo(null)).toBeNull();
    expect(getDifficultyInfo(undefined)).toBeNull();
    expect(getDifficultyInfo(0)).toBeNull();
    expect(getDifficultyInfo(11)).toBeNull();
    expect(getDifficultyInfo(99)).toBeNull();
  });
});

describe("matchesDifficultyFilter", () => {
  it("filters all, unset, ranges, exact stars, and impossible accurately", () => {
    expect(matchesDifficultyFilter(null, "all")).toBe(true);
    expect(matchesDifficultyFilter(null, "unset")).toBe(true);
    expect(matchesDifficultyFilter(5, "unset")).toBe(false);
    expect(matchesDifficultyFilter(null, "3-5")).toBe(false);
    expect(matchesDifficultyFilter(1, "1-2")).toBe(true);
    expect(matchesDifficultyFilter(4, "3-5")).toBe(true);
    expect(matchesDifficultyFilter(7, "6-8")).toBe(true);
    expect(matchesDifficultyFilter(10, "9-10")).toBe(true);
    expect(matchesDifficultyFilter(8, "9-10")).toBe(false);
    expect(matchesDifficultyFilter(100, "9-10")).toBe(false);
    expect(matchesDifficultyFilter(100, "impossible")).toBe(true);
    expect(matchesDifficultyFilter(10, "impossible")).toBe(false);
    expect(matchesDifficultyFilter(100, "exact:100")).toBe(true);
    expect(matchesDifficultyFilter(6, "exact:6")).toBe(true);
    expect(matchesDifficultyFilter(7, "exact:6")).toBe(false);
  });
});
