import { describe, expect, it } from "vitest";
import { IMPOSSIBLE_DIFFICULTY } from "./difficulty";
import { getNextMonday2359Utc, pickNextWeeklyDungeon } from "./progression";
import type { Dungeon } from "./types";

const makeDungeon = (id: number, difficulty: number | null): Dungeon => ({
  id,
  slug: `dungeon-${id}`,
  name_fr: `Donjon ${id}`,
  name_en: `Dungeon ${id}`,
  boss_name_fr: `Boss ${id}`,
  boss_name_en: `Boss ${id}`,
  area_fr: "Zone",
  area_en: "Area",
  level: 200,
  difficulty,
  boss_image_url: null,
});

describe("getNextMonday2359Utc", () => {
  it("picks the upcoming Monday 23:59 UTC from mid-week", () => {
    // Tuesday 2026-12-29 12:00 UTC -> Monday 2027-01-04 23:59 UTC
    const res = getNextMonday2359Utc(new Date("2026-12-29T12:00:00.000Z"));
    expect(res.toISOString()).toBe("2027-01-04T23:59:00.000Z");
  });

  it("advances a full week when called right before Monday 23:59 UTC", () => {
    // Monday 2027-01-04 23:59:10 UTC -> Monday 2027-01-11 23:59 UTC
    const res = getNextMonday2359Utc(new Date("2027-01-04T23:59:10.000Z"));
    expect(res.toISOString()).toBe("2027-01-11T23:59:00.000Z");
  });

  it("advances a full week when called Monday morning (less than 24h left)", () => {
    const res = getNextMonday2359Utc(new Date("2027-01-04T09:00:00.000Z"));
    expect(res.toISOString()).toBe("2027-01-11T23:59:00.000Z");
  });
});

describe("pickNextWeeklyDungeon", () => {
  it("picks an unplayed dungeon with same difficulty or +1, excluding current and IMPOSSIBLE (100)", () => {
    const current = makeDungeon(1, 1);
    const pool = [
      current,
      makeDungeon(2, 1),
      makeDungeon(3, 2),
      makeDungeon(4, 5),
      makeDungeon(5, IMPOSSIBLE_DIFFICULTY),
      makeDungeon(6, null),
    ];

    const picked = pickNextWeeklyDungeon({
      currentDungeon: current,
      allDungeons: pool,
      playedDungeonIds: [1],
      random: () => 0.9,
    });

    expect(picked?.id).toBe(3);
  });

  it("steps upward when all dungeons in [base, base + 1] have already been played", () => {
    const current = makeDungeon(1, 1);
    const pool = [
      current,
      makeDungeon(2, 1),
      makeDungeon(3, 2),
      makeDungeon(4, 3),
      makeDungeon(5, IMPOSSIBLE_DIFFICULTY),
    ];

    const picked = pickNextWeeklyDungeon({
      currentDungeon: current,
      allDungeons: pool,
      playedDungeonIds: [1, 2, 3],
      random: () => 0,
    });

    expect(picked?.id).toBe(4);
  });

  it("never picks 100 (IMPOSSIBLE) or unrated (null) dungeons", () => {
    const current = makeDungeon(1, 10);
    const pool = [
      current,
      makeDungeon(2, IMPOSSIBLE_DIFFICULTY),
      makeDungeon(3, null),
    ];

    const picked = pickNextWeeklyDungeon({
      currentDungeon: current,
      allDungeons: pool,
      playedDungeonIds: [1],
    });

    expect(picked).toBeNull();
  });
});
