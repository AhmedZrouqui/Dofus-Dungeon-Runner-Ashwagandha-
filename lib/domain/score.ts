export interface RunScoreBreakdown {
  total: number;
  timeScore: number;
  turnsScore: number;
}

export interface ScoreTier {
  key:
    | "legendary"
    | "master"
    | "champion"
    | "adventurer"
    | "apprentice"
    | "survivor";
  emoji: string;
  labelFr: string;
  labelEn: string;
  color: string;
}

/**
 * Computes a fair 1–1000 score purely from clear time (seconds) and turns.
 * Half of the score (max 500) comes from speed; half (max 500) from low turn count.
 * Finishing earlier or later during the week never affects this score.
 */
export function calculateRunScore(
  durationSeconds: number,
  turns: number,
): RunScoreBreakdown {
  const safeSeconds = Math.max(1, Math.round(durationSeconds));
  const safeTurns = Math.max(1, Math.round(turns));

  const timeScore = Math.round(500 / (1 + safeSeconds / 360));
  const turnsScore = Math.round(500 / (1 + safeTurns / 12));
  const total = Math.max(1, timeScore + turnsScore);

  return { total, timeScore, turnsScore };
}

export function getScoreTier(score: number): ScoreTier {
  if (score >= 800) {
    return {
      key: "legendary",
      emoji: "🔥",
      labelFr: "Légendaire",
      labelEn: "Legendary",
      color: "#ff5c5c",
    };
  }
  if (score >= 680) {
    return {
      key: "master",
      emoji: "💎",
      labelFr: "Maître du Donjon",
      labelEn: "Dungeon Master",
      color: "#38bdf8",
    };
  }
  if (score >= 560) {
    return {
      key: "champion",
      emoji: "⚔️",
      labelFr: "Champion",
      labelEn: "Champion",
      color: "#f5b942",
    };
  }
  if (score >= 440) {
    return {
      key: "adventurer",
      emoji: "🛡️",
      labelFr: "Aventurier",
      labelEn: "Adventurer",
      color: "#2ed573",
    };
  }
  if (score >= 320) {
    return {
      key: "apprentice",
      emoji: "🌱",
      labelFr: "Apprenti",
      labelEn: "Apprentice",
      color: "#a78bfa",
    };
  }
  return {
    key: "survivor",
    emoji: "🐢",
    labelFr: "Survivant",
    labelEn: "Survivor",
    color: "#94a3b8",
  };
}
