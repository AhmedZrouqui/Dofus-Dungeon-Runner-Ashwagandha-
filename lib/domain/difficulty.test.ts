import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_LEVELS,
  getDifficultyInfo,
  matchesDifficultyFilter,
} from "./difficulty";

describe("getDifficultyInfo", () => {
  it("defines all 10 star levels with Khbyez at 1 and L9lawi la rbe7ti at 10", () => {
    expect(DIFFICULTY_LEVELS).toHaveLength(10);
    expect(getDifficultyInfo(1)?.label).toBe("Khbyez");
    expect(getDifficultyInfo(10)?.label).toBe("L9lawi la rbe7ti");
  });

  it("returns null for null, undefined, or out-of-range values", () => {
    expect(getDifficultyInfo(null)).toBeNull();
    expect(getDifficultyInfo(undefined)).toBeNull();
    expect(getDifficultyInfo(0)).toBeNull();
    expect(getDifficultyInfo(11)).toBeNull();
  });
});

describe("matchesDifficultyFilter", () => {
  it("filters all, unset, ranges, and exact star values accurately", () => {
    expect(matchesDifficultyFilter(null, "all")).toBe(true);
    expect(matchesDifficultyFilter(null, "unset")).toBe(true);
    expect(matchesDifficultyFilter(5, "unset")).toBe(false);
    expect(matchesDifficultyFilter(null, "3-5")).toBe(false);
    expect(matchesDifficultyFilter(1, "1-2")).toBe(true);
    expect(matchesDifficultyFilter(4, "3-5")).toBe(true);
    expect(matchesDifficultyFilter(7, "6-8")).toBe(true);
    expect(matchesDifficultyFilter(10, "9-10")).toBe(true);
    expect(matchesDifficultyFilter(8, "9-10")).toBe(false);
    expect(matchesDifficultyFilter(6, "exact:6")).toBe(true);
    expect(matchesDifficultyFilter(7, "exact:6")).toBe(false);
  });
});
