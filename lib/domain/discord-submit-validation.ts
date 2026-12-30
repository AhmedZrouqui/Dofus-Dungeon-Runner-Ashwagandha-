import { getDofusClassName } from "@/lib/data/classes";
import {
  findMatchingBossInLosers,
  levenshteinDistance,
  normalizeDetectedClass,
  normalizeDofusName,
  type ExpectedDungeonTarget,
} from "@/lib/domain/screenshot-analysis";
import { formatDuration, parseDuration } from "@/lib/domain/time-parser";
import type { DofusClassSlug } from "@/lib/domain/types";

export interface RawThreeTabExtraction {
  hasPersonnageTab: boolean;
  hasResumeTab: boolean;
  hasStatistiquesTab: boolean;
  tabsBelongToSameFight: boolean;
  duration: string | null;
  turns: number | null;
  characterNameFromPersonnage: string | null;
  detectedClass: string | null;
  winners: string[];
  losers: string[];
  winnerLevel: number | null;
}

export interface ThreeTabValidationInput {
  raw: RawThreeTabExtraction;
  expectedDungeon: ExpectedDungeonTarget;
  season: number;
  registeredName: string;
  registeredClass: DofusClassSlug | null;
}

export type ThreeTabValidationResult =
  | {
      ok: true;
      duration: string;
      durationSeconds: number;
      turns: number;
      matchedBossName: string;
      detectedPlayerName: string;
      detectedClass: DofusClassSlug | null;
      winnerLevel: number | null;
    }
  | {
      ok: false;
      reasonsFr: string[];
    };

export function doesCharacterNameMatch(
  detected: string,
  expected: string,
): boolean {
  const normDetected = normalizeDofusName(detected);
  const normExpected = normalizeDofusName(expected);
  if (!normDetected || !normExpected) return false;
  if (normDetected === normExpected) return true;

  const minLen = Math.min(normDetected.length, normExpected.length);
  if (minLen >= 5 && levenshteinDistance(normDetected, normExpected) <= 1) {
    return true;
  }

  return false;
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

export function parseThreeTabExtractionJson(
  rawText: string,
): RawThreeTabExtraction | null {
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

  const r = parsed as Record<string, unknown>;
  const rawDuration =
    typeof r.duration === "string" && r.duration.trim().length > 0
      ? r.duration.trim()
      : null;
  const rawCharName =
    typeof r.characterNameFromPersonnage === "string" &&
    r.characterNameFromPersonnage.trim().length > 0
      ? r.characterNameFromPersonnage.trim()
      : null;
  const rawClass =
    typeof r.detectedClass === "string" && r.detectedClass.trim().length > 0
      ? r.detectedClass.trim()
      : null;

  return {
    hasPersonnageTab: Boolean(r.hasPersonnageTab),
    hasResumeTab: Boolean(r.hasResumeTab),
    hasStatistiquesTab: Boolean(r.hasStatistiquesTab),
    tabsBelongToSameFight: Boolean(r.tabsBelongToSameFight),
    duration: rawDuration,
    turns: sanitizePositiveInt(r.turns),
    characterNameFromPersonnage: rawCharName,
    detectedClass: rawClass,
    winners: sanitizeStringArray(r.winners),
    losers: sanitizeStringArray(r.losers),
    winnerLevel: sanitizePositiveInt(r.winnerLevel),
  };
}

export function validateThreeTabSubmission(
  input: ThreeTabValidationInput,
): ThreeTabValidationResult {
  const { raw, expectedDungeon, season, registeredName, registeredClass } = input;
  const reasonsFr: string[] = [];

  const missingTabs: string[] = [];
  if (!raw.hasPersonnageTab) missingTabs.push("Personnage");
  if (!raw.hasResumeTab) missingTabs.push("Résumé");
  if (!raw.hasStatistiquesTab) missingTabs.push("Statistiques");

  if (missingTabs.length > 0) {
    reasonsFr.push(
      `📸 Onglet(s) manquant(s) ou mal placé(s) : **${missingTabs.join(", ")}**. Vérifie bien que tu as mis chaque capture dans le bon champ !`,
    );
  }

  if (missingTabs.length === 0 && !raw.tabsBelongToSameFight) {
    reasonsFr.push(
      "🕵️ Tes 3 captures ne semblent pas provenir du même combat (temps ou tours différents entre les onglets).",
    );
  }

  let matchedBossName: string | null = null;
  if (raw.hasResumeTab) {
    if (raw.winners.length === 0) {
      reasonsFr.push(
        "💀 Aucun gagnant détecté sur l'onglet **Résumé** (défaite ou capture illisible).",
      );
    } else if (raw.winners.length > 1) {
      reasonsFr.push(
        `🚫 Ce défi doit être réalisé en **SOLO**, mais l'onglet Résumé affiche **${raw.winners.length} gagnants** (${raw.winners.join(", ")}).`,
      );
    }

    matchedBossName = findMatchingBossInLosers(raw.losers, expectedDungeon);
    if (!matchedBossName) {
      reasonsFr.push(
        `👹 Mauvais donjon ! Le boss de cette semaine est **${expectedDungeon.bossNameFr}** (${expectedDungeon.dungeonNameFr ?? expectedDungeon.bossNameFr}), mais il n'apparaît pas dans les PERDANTS (détecté : ${raw.losers.join(", ") || "aucun"}).`,
      );
    }
  }

  const detectedPlayerName =
    raw.winners[0] || raw.characterNameFromPersonnage || null;
  if (
    detectedPlayerName &&
    registeredName.trim() &&
    !doesCharacterNameMatch(detectedPlayerName, registeredName)
  ) {
    reasonsFr.push(
      `🎭 Mauvais personnage ! Tu es inscrit à la Saison ${season} avec **${registeredName}**, mais ta capture montre **${detectedPlayerName}** (1 seul personnage verrouillé par saison).`,
    );
  }

  const detectedClass = normalizeDetectedClass(raw.detectedClass);
  if (
    registeredClass &&
    detectedClass &&
    detectedClass !== registeredClass
  ) {
    reasonsFr.push(
      `⚔️ Classe différente détectée ! Tu es inscrit à la Saison ${season} en **${getDofusClassName(registeredClass, "fr")}**, mais l'onglet Personnage montre un(e) **${getDofusClassName(detectedClass, "fr")}**. (Tu peux demander 1 changement de classe par saison sur le site.)`,
    );
  }

  const parsedSeconds = raw.duration ? parseDuration(raw.duration) : null;
  const durationSeconds =
    parsedSeconds !== null && parsedSeconds > 0 ? parsedSeconds : null;
  const turns =
    typeof raw.turns === "number" && Number.isInteger(raw.turns) && raw.turns >= 1
      ? raw.turns
      : null;

  if (durationSeconds === null || turns === null) {
    reasonsFr.push(
      "⏱️ Impossible de lire le temps ou le nombre de tours en haut à droite de la capture. Envoie des captures nettes et non coupées !",
    );
  }

  if (reasonsFr.length > 0 || durationSeconds === null || turns === null || !matchedBossName || !detectedPlayerName) {
    return {
      ok: false,
      reasonsFr:
        reasonsFr.length > 0
          ? reasonsFr
          : ["❌ Les captures n'ont pas pu être validées. Vérifie qu'il s'agit bien d'une victoire solo sur le boss de la semaine."],
    };
  }

  return {
    ok: true,
    duration: formatDuration(durationSeconds),
    durationSeconds,
    turns,
    matchedBossName,
    detectedPlayerName,
    detectedClass,
    winnerLevel: raw.winnerLevel,
  };
}
