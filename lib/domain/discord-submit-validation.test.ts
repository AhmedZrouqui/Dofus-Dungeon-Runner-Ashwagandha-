import { describe, expect, it } from "vitest";
import {
  doesCharacterNameMatch,
  parseThreeTabExtractionJson,
  validateThreeTabSubmission,
  type RawThreeTabExtraction,
} from "./discord-submit-validation";

const VALID_RAW: RawThreeTabExtraction = {
  hasPersonnageTab: true,
  hasResumeTab: true,
  hasStatistiquesTab: true,
  tabsBelongToSameFight: true,
  duration: "07:31",
  turns: 14,
  characterNameFromPersonnage: "Benlaphone",
  detectedClass: "bellaphone",
  winners: ["Benlaphone"],
  losers: ["Déni de la Juge", "Albâtrix", "Nacréléon"],
  winnerLevel: 125,
};

const TARGET = {
  bossNameFr: "Déni de la Juge",
  bossNameEn: "Judge's Denial",
  dungeonNameFr: "Cour de la Juge",
};

describe("discord-submit-validation", () => {
  it("accepts a clean matching 3-tab solo submission", () => {
    const res = validateThreeTabSubmission({
      raw: VALID_RAW,
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.duration).toBe("07:31");
      expect(res.durationSeconds).toBe(451);
      expect(res.turns).toBe(14);
      expect(res.matchedBossName).toBe("Déni de la Juge");
      expect(res.detectedPlayerName).toBe("Benlaphone");
      expect(res.detectedClass).toBe("bellaphone");
    }
  });

  it("allows uncertain class detection (null) when everything else matches", () => {
    const res = validateThreeTabSubmission({
      raw: { ...VALID_RAW, detectedClass: null },
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });
    expect(res.ok).toBe(true);
  });

  it("tolerates 1-char OCR typo on character name", () => {
    expect(doesCharacterNameMatch("Bianchl", "Bianchi")).toBe(true);
    expect(doesCharacterNameMatch("Zmed", "Bianchi")).toBe(false);
  });

  it("rejects missing tab", () => {
    const res = validateThreeTabSubmission({
      raw: { ...VALID_RAW, hasResumeTab: false },
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonsFr.some((r) => r.includes("Résumé"))).toBe(true);
    }
  });

  it("rejects mismatched fights across tabs", () => {
    const res = validateThreeTabSubmission({
      raw: { ...VALID_RAW, tabsBelongToSameFight: false },
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonsFr.some((r) => r.includes("même combat"))).toBe(true);
    }
  });

  it("rejects non-solo victory", () => {
    const res = validateThreeTabSubmission({
      raw: { ...VALID_RAW, winners: ["Benlaphone", "Zmed"] },
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonsFr.some((r) => r.includes("SOLO"))).toBe(true);
    }
  });

  it("rejects wrong boss", () => {
    const res = validateThreeTabSubmission({
      raw: VALID_RAW,
      expectedDungeon: { bossNameFr: "Merkator", dungeonNameFr: "Aquadôme de Merkator" },
      season: 1,
      registeredName: "Benlaphone",
      registeredClass: "bellaphone",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonsFr.some((r) => r.includes("Merkator"))).toBe(true);
    }
  });

  it("rejects wrong character name and wrong class", () => {
    const res = validateThreeTabSubmission({
      raw: {
        ...VALID_RAW,
        winners: ["AutrePerso"],
        characterNameFromPersonnage: "AutrePerso",
        detectedClass: "sram",
      },
      expectedDungeon: TARGET,
      season: 1,
      registeredName: "Bianchi",
      registeredClass: "forgelance",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reasonsFr.some((r) => r.includes("Mauvais personnage"))).toBe(true);
      expect(res.reasonsFr.some((r) => r.includes("Classe différente"))).toBe(true);
    }
  });

  it("parses fenced JSON safely", () => {
    const parsed = parseThreeTabExtractionJson(
      `\`\`\`json\n${JSON.stringify(VALID_RAW)}\n\`\`\``,
    );
    expect(parsed).toEqual(VALID_RAW);
    expect(parseThreeTabExtractionJson("broken")).toBeNull();
  });
});
