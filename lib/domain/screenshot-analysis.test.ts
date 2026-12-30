import { describe, expect, it } from "vitest";
import {
  evaluateScreenshotExtraction,
  evaluateStreakFight,
  findMatchingBossInLosers,
  normalizeDetectedClass,
  normalizeDofusName,
  parseRawExtractionJson,
  parseStreakExtractionJson,
} from "./screenshot-analysis";

describe("screenshot-analysis", () => {
  it("normalizes accents, apostrophes, punctuation, and level suffixes", () => {
    expect(normalizeDofusName("L'Éternel Conflit Niv.220")).toBe("l eternel conflit");
    expect(normalizeDofusName("Dantinéa (lvl 212)")).toBe("dantinea");
    expect(normalizeDofusName("Comte Harebourg - Niveau 200")).toBe("comte harebourg");
  });

  it("verifies a clean solo Merkator victory", () => {
    const result = evaluateScreenshotExtraction(
      {
        isEndOfFightScreen: true,
        duration: "05:50",
        turns: 17,
        winners: ["Bianchi"],
        losers: ["Merkator", "Cyclophandre", "Eskoglyphe", "Harpo"],
        winnerLevel: 163,
      },
      {
        bossNameFr: "Merkator",
        bossNameEn: "Merkator",
        dungeonNameFr: "Aquadôme de Merkator",
        dungeonNameEn: "Merkator's Aquadome",
      },
    );

    expect(result.status).toBe("verified");
    expect(result.duration).toBe("05:50");
    expect(result.durationSeconds).toBe(350);
    expect(result.turns).toBe(17);
    expect(result.isSoloWin).toBe(true);
    expect(result.bossMatched).toBe(true);
    expect(result.matchedBossName).toBe("Merkator");
    expect(result.winnerLevel).toBe(163);
    expect(result.warnings).toEqual([]);
  });

  it("matches accented, apostrophized, level-tagged, and English boss names", () => {
    expect(
      findMatchingBossInLosers(["L'Eternel Conflit Niv.220"], {
        bossNameFr: "L'Éternel Conflit",
      }),
    ).toBe("L'Eternel Conflit Niv.220");

    expect(
      findMatchingBossInLosers(["Dantinea"], {
        bossNameFr: "Dantinéa",
      }),
    ).toBe("Dantinea");

    expect(
      findMatchingBossInLosers(["Count Harebourg"], {
        bossNameFr: "Comte Harebourg",
        bossNameEn: "Count Harebourg",
      }),
    ).toBe("Count Harebourg");
  });

  it("handles minor OCR typos on long boss names without short-word false positives", () => {
    expect(
      findMatchingBossInLosers(["Larve de Koutolou"], {
        bossNameFr: "Larve de Koutoulou",
      }),
    ).toBe("Larve de Koutolou");

    expect(
      findMatchingBossInLosers(["Guerrier"], {
        bossNameFr: "Guerre",
      }),
    ).toBeNull();
  });

  it("flags duo/group wins as not_solo", () => {
    const result = evaluateScreenshotExtraction(
      {
        isEndOfFightScreen: true,
        duration: "04:12",
        turns: 9,
        winners: ["Bianchi", "Zmed"],
        losers: ["Merkator"],
        winnerLevel: 200,
      },
      { bossNameFr: "Merkator" },
    );

    expect(result.status).toBe("warning");
    expect(result.isSoloWin).toBe(false);
    expect(result.warnings).toContain("not_solo");
  });

  it("flags wrong boss", () => {
    const result = evaluateScreenshotExtraction(
      {
        isEndOfFightScreen: true,
        duration: "03:00",
        turns: 8,
        winners: ["Bianchi"],
        losers: ["Klime", "Boufton"],
        winnerLevel: 200,
      },
      { bossNameFr: "Merkator" },
    );

    expect(result.status).toBe("warning");
    expect(result.bossMatched).toBe(false);
    expect(result.matchedBossName).toBeNull();
    expect(result.warnings).toContain("wrong_boss");
  });

  it("flags defeat (no winners)", () => {
    const result = evaluateScreenshotExtraction(
      {
        isEndOfFightScreen: true,
        duration: "02:30",
        turns: 5,
        winners: [],
        losers: ["Merkator"],
        winnerLevel: null,
      },
      { bossNameFr: "Merkator" },
    );

    expect(result.status).toBe("warning");
    expect(result.isSoloWin).toBe(false);
    expect(result.warnings).toContain("no_winner");
  });

  it("returns not_fight_screen when image is not an end-of-fight screen", () => {
    const result = evaluateScreenshotExtraction(
      {
        isEndOfFightScreen: false,
        duration: null,
        turns: null,
        winners: [],
        losers: [],
        winnerLevel: null,
      },
      { bossNameFr: "Merkator" },
    );

    expect(result.status).toBe("not_fight_screen");
    expect(result.isEndOfFightScreen).toBe(false);
    expect(result.isSoloWin).toBe(false);
    expect(result.bossMatched).toBe(false);
    expect(result.warnings).toEqual(["not_fight_screen"]);
  });

  it("parses fenced JSON safely and rejects malformed input", () => {
    const parsed = parseRawExtractionJson(
      '```json\n{"isEndOfFightScreen":true,"duration":"05:50","turns":17,"winners":[" Bianchi ",""],"losers":["Merkator"],"winnerLevel":163}\n```',
    );
    expect(parsed).toEqual({
      isEndOfFightScreen: true,
      duration: "05:50",
      turns: 17,
      winners: ["Bianchi"],
      losers: ["Merkator"],
      winnerLevel: 163,
    });

    expect(parseRawExtractionJson("not json at all")).toBeNull();
    expect(parseRawExtractionJson("[]")).toBeNull();
  });

  it("normalizes FR/EN Dofus class names and slugs", () => {
    expect(normalizeDetectedClass("Roublard")).toBe("rogue");
    expect(normalizeDetectedClass("Féca")).toBe("feca");
    expect(normalizeDetectedClass("Zobal")).toBe("masqueraider");
    expect(normalizeDetectedClass("Steamer")).toBe("foggernaut");
    expect(normalizeDetectedClass("Bellaphone")).toBe("bellaphone");
    expect(normalizeDetectedClass("Sacrier")).toBe("sacrier");
    expect(normalizeDetectedClass("UnknownClass")).toBeNull();
  });

  it("parses and evaluates multi-screenshot streak JSON strictly", () => {
    const fights = parseStreakExtractionJson(
      JSON.stringify({
        fights: [
          {
            isEndOfFightScreen: true,
            duration: "07:31",
            turns: 14,
            winners: ["Benlaphone"],
            losers: ["Déni de la Juge", "Albâtrix", "Nacréléon"],
            winnerLevel: 125,
            detectedClass: "Bellaphone",
            summaryImageIndex: 1,
            characterImageIndex: 0,
          },
        ],
      }),
    );

    expect(fights).toHaveLength(1);

    // Matches Déni de la Juge -> ready
    const ready = evaluateStreakFight(
      fights[0],
      { bossNameFr: "Déni de la Juge" },
      3,
    );
    expect(ready.importStatus).toBe("ready");
    expect(ready.ignoreReason).toBeNull();
    expect(ready.summaryImageIndex).toBe(1);
    expect(ready.characterImageIndex).toBe(0);
    expect(ready.detectedClass).toBe("bellaphone");

    // Different active boss (Merkator) -> ignored wrong_boss
    const wrongBoss = evaluateStreakFight(
      fights[0],
      { bossNameFr: "Merkator" },
      3,
    );
    expect(wrongBoss.importStatus).toBe("ignored");
    expect(wrongBoss.ignoreReason).toBe("wrong_boss");

    // Missing Résumé tab (no losers list) -> ignored missing_summary_tab
    const noSummary = evaluateStreakFight(
      {
        isEndOfFightScreen: true,
        duration: "07:31",
        turns: 14,
        winners: ["Benlaphone"],
        losers: [],
        winnerLevel: 125,
        detectedClass: "Bellaphone",
        summaryImageIndex: null,
        characterImageIndex: 0,
      },
      { bossNameFr: "Merkator" },
      2,
    );
    expect(noSummary.importStatus).toBe("ignored");
    expect(noSummary.ignoreReason).toBe("missing_summary_tab");

    // Non-solo win -> ignored not_solo
    const nonSolo = evaluateStreakFight(
      {
        ...fights[0],
        winners: ["Benlaphone", "Bianchi"],
      },
      { bossNameFr: "Déni de la Juge" },
      3,
    );
    expect(nonSolo.importStatus).toBe("ignored");
    expect(nonSolo.ignoreReason).toBe("not_solo");
  });
});
