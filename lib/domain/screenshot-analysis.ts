import { DOFUS_CLASSES } from "@/lib/data/classes";
import { formatDuration, parseDuration } from "@/lib/domain/time-parser";
import type { DofusClassSlug } from "@/lib/domain/types";

export type ScreenshotWarningCode =
  | "not_fight_screen"
  | "not_solo"
  | "no_winner"
  | "wrong_boss"
  | "missing_time"
  | "missing_turns";

export type StreakIgnoreReason =
  | "not_fight_screen"
  | "missing_summary_tab"
  | "wrong_boss"
  | "no_winner"
  | "not_solo"
  | "missing_stats";

export interface RawScreenshotExtraction {
  isEndOfFightScreen: boolean;
  duration: string | null;
  turns: number | null;
  winners: string[];
  losers: string[];
  winnerLevel: number | null;
}

export interface RawStreakFight extends RawScreenshotExtraction {
  detectedClass: string | null;
  summaryImageIndex: number | null;
  characterImageIndex: number | null;
}

export interface EvaluatedStreakFight extends ScreenshotVerification {
  detectedClass: DofusClassSlug | null;
  summaryImageIndex: number | null;
  characterImageIndex: number | null;
  importStatus: "ready" | "ignored";
  ignoreReason: StreakIgnoreReason | null;
}

export interface ExpectedDungeonTarget {
  bossNameFr: string;
  bossNameEn?: string | null;
  dungeonNameFr?: string | null;
  dungeonNameEn?: string | null;
}

export interface ScreenshotVerification {
  status: "verified" | "warning" | "not_fight_screen";
  isEndOfFightScreen: boolean;
  duration: string | null;
  durationSeconds: number | null;
  turns: number | null;
  winners: string[];
  losers: string[];
  winnerLevel: number | null;
  isSoloWin: boolean;
  bossMatched: boolean;
  matchedBossName: string | null;
  warnings: ScreenshotWarningCode[];
}

export function normalizeDofusName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(?:niv|lvl|niveau)\.?\s*\d+\b/gi, " ")
    .replace(/['’`\-_.,:;!?()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeWords(haystack: string, needle: string): boolean {
  const pattern = new RegExp(`(?:^|\\s)${escapeRegExp(needle)}(?:$|\\s)`);
  return pattern.test(haystack);
}

export function findMatchingBossInLosers(
  losers: string[],
  target: ExpectedDungeonTarget,
): string | null {
  const candidateBosses = [target.bossNameFr, target.bossNameEn]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => normalizeDofusName(v))
    .filter((v) => v.length > 0);

  if (candidateBosses.length === 0) {
    return null;
  }

  for (const originalLoser of losers) {
    const normLoser = normalizeDofusName(originalLoser);
    if (!normLoser) continue;

    for (const normBoss of candidateBosses) {
      if (normLoser === normBoss) {
        return originalLoser;
      }
      if (normBoss.length >= 4 && containsWholeWords(normLoser, normBoss)) {
        return originalLoser;
      }
      const minLen = Math.min(normLoser.length, normBoss.length);
      if (minLen >= 6) {
        const maxAllowedDistance = minLen >= 10 ? 2 : 1;
        if (levenshteinDistance(normLoser, normBoss) <= maxAllowedDistance) {
          return originalLoser;
        }
      }
    }
  }

  return null;
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

function sanitizePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
  }
  return null;
}

export function parseRawExtractionJson(
  rawText: string,
): RawScreenshotExtraction | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  const rawDuration =
    typeof record.duration === "string" && record.duration.trim().length > 0
      ? record.duration.trim()
      : null;

  return {
    isEndOfFightScreen: Boolean(record.isEndOfFightScreen),
    duration: rawDuration,
    turns: sanitizePositiveInt(record.turns),
    winners: sanitizeStringArray(record.winners),
    losers: sanitizeStringArray(record.losers),
    winnerLevel: sanitizePositiveInt(record.winnerLevel),
  };
}

function sanitizeNonNegativeInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

const CLASS_NAME_TO_SLUG: Map<string, DofusClassSlug> = (() => {
  const map = new Map<string, DofusClassSlug>();
  for (const cls of DOFUS_CLASSES) {
    map.set(normalizeDofusName(cls.slug), cls.slug);
    map.set(normalizeDofusName(cls.nameFr), cls.slug);
    map.set(normalizeDofusName(cls.nameEn), cls.slug);
  }
  return map;
})();

export function normalizeDetectedClass(
  raw: string | null | undefined,
): DofusClassSlug | null {
  if (!raw) return null;
  const normalized = normalizeDofusName(raw);
  if (!normalized) return null;
  return CLASS_NAME_TO_SLUG.get(normalized) ?? null;
}

function sanitizeRawFightObject(
  record: Record<string, unknown>,
): RawStreakFight {
  const rawDuration =
    typeof record.duration === "string" && record.duration.trim().length > 0
      ? record.duration.trim()
      : null;

  return {
    isEndOfFightScreen: Boolean(record.isEndOfFightScreen),
    duration: rawDuration,
    turns: sanitizePositiveInt(record.turns),
    winners: sanitizeStringArray(record.winners),
    losers: sanitizeStringArray(record.losers),
    winnerLevel: sanitizePositiveInt(record.winnerLevel),
    detectedClass:
      typeof record.detectedClass === "string" &&
      record.detectedClass.trim().length > 0
        ? record.detectedClass.trim()
        : null,
    summaryImageIndex: sanitizeNonNegativeInt(record.summaryImageIndex),
    characterImageIndex: sanitizeNonNegativeInt(record.characterImageIndex),
  };
}

export function parseStreakExtractionJson(rawText: string): RawStreakFight[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return [];
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.fights)) {
      list = obj.fights;
    } else if ("isEndOfFightScreen" in obj) {
      list = [obj];
    }
  }

  return list
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item),
    )
    .map(sanitizeRawFightObject);
}

export function evaluateStreakFight(
  raw: RawStreakFight,
  target: ExpectedDungeonTarget,
  imageCount: number,
): EvaluatedStreakFight {
  const base = evaluateScreenshotExtraction(raw, target);
  const detectedClass = normalizeDetectedClass(raw.detectedClass);
  const summaryImageIndex =
    raw.summaryImageIndex !== null &&
    raw.summaryImageIndex >= 0 &&
    raw.summaryImageIndex < imageCount
      ? raw.summaryImageIndex
      : null;
  const characterImageIndex =
    raw.characterImageIndex !== null &&
    raw.characterImageIndex >= 0 &&
    raw.characterImageIndex < imageCount
      ? raw.characterImageIndex
      : null;

  let ignoreReason: StreakIgnoreReason | null = null;
  if (!base.isEndOfFightScreen) {
    ignoreReason = "not_fight_screen";
  } else if (base.losers.length === 0 && !base.bossMatched) {
    ignoreReason = "missing_summary_tab";
  } else if (!base.bossMatched) {
    ignoreReason = "wrong_boss";
  } else if (base.winners.length === 0) {
    ignoreReason = "no_winner";
  } else if (base.winners.length > 1) {
    ignoreReason = "not_solo";
  } else if (base.durationSeconds === null || base.turns === null) {
    ignoreReason = "missing_stats";
  }

  return {
    ...base,
    detectedClass,
    summaryImageIndex,
    characterImageIndex,
    importStatus: ignoreReason === null ? "ready" : "ignored",
    ignoreReason,
  };
}

export function evaluateScreenshotExtraction(
  raw: RawScreenshotExtraction,
  target: ExpectedDungeonTarget | null,
): ScreenshotVerification {
  const parsedDurationSeconds = raw.duration ? parseDuration(raw.duration) : null;
  const durationSeconds =
    parsedDurationSeconds !== null && parsedDurationSeconds > 0
      ? parsedDurationSeconds
      : null;
  const duration = durationSeconds !== null ? formatDuration(durationSeconds) : null;
  const turns =
    typeof raw.turns === "number" && Number.isInteger(raw.turns) && raw.turns >= 1
      ? raw.turns
      : null;
  const winnerLevel =
    typeof raw.winnerLevel === "number" &&
    Number.isInteger(raw.winnerLevel) &&
    raw.winnerLevel >= 1
      ? raw.winnerLevel
      : null;
  const winners = raw.winners.map((w) => w.trim()).filter(Boolean);
  const losers = raw.losers.map((l) => l.trim()).filter(Boolean);

  if (!raw.isEndOfFightScreen) {
    return {
      status: "not_fight_screen",
      isEndOfFightScreen: false,
      duration,
      durationSeconds,
      turns,
      winners,
      losers,
      winnerLevel,
      isSoloWin: false,
      bossMatched: false,
      matchedBossName: null,
      warnings: ["not_fight_screen"],
    };
  }

  const isSoloWin = winners.length === 1;
  const matchedBossName = target ? findMatchingBossInLosers(losers, target) : null;
  const bossMatched = target ? matchedBossName !== null : true;

  const warnings: ScreenshotWarningCode[] = [];
  if (winners.length === 0) {
    warnings.push("no_winner");
  } else if (winners.length > 1) {
    warnings.push("not_solo");
  }
  if (target && !bossMatched) {
    warnings.push("wrong_boss");
  }
  if (durationSeconds === null) {
    warnings.push("missing_time");
  }
  if (turns === null) {
    warnings.push("missing_turns");
  }

  return {
    status: warnings.length === 0 ? "verified" : "warning",
    isEndOfFightScreen: true,
    duration,
    durationSeconds,
    turns,
    winners,
    losers,
    winnerLevel,
    isSoloWin,
    bossMatched,
    matchedBossName,
    warnings,
  };
}
