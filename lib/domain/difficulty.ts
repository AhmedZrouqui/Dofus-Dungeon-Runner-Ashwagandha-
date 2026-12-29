export interface DifficultyInfo {
  stars: number;
  label: string;
  color: string;
  textColor: string;
  isImpossible?: boolean;
}

export const IMPOSSIBLE_DIFFICULTY = 100;

export const IMPOSSIBLE_DIFFICULTY_INFO: DifficultyInfo = {
  stars: IMPOSSIBLE_DIFFICULTY,
  label: "IMPOSSIBLE",
  color: "#F43F5E",
  textColor: "#FFF1F2",
  isImpossible: true,
};

export const DIFFICULTY_LEVELS: DifficultyInfo[] = [
  { stars: 1, label: "Khbyez", color: "#94A3B8", textColor: "#E2E8F0" },
  { stars: 2, label: "Très facile", color: "#CBD5E1", textColor: "#F1F5F9" },
  { stars: 3, label: "Facile", color: "#FDE047", textColor: "#FEF9C3" },
  { stars: 4, label: "Moyen", color: "#FACC15", textColor: "#FEF08A" },
  { stars: 5, label: "Gérable", color: "#F5B942", textColor: "#FFE8A8" },
  { stars: 6, label: "Corsé", color: "#FB923C", textColor: "#FFEDD5" },
  { stars: 7, label: "Difficile", color: "#F97316", textColor: "#FED7AA" },
  { stars: 8, label: "Très difficile", color: "#EA580C", textColor: "#FDBA74" },
  { stars: 9, label: "Cauchemar", color: "#EF4444", textColor: "#FECACA" },
  { stars: 10, label: "L9lawi la rbe7ti", color: "#DC2626", textColor: "#FCA5A5" },
];

const BY_STARS = new Map<number, DifficultyInfo>(
  DIFFICULTY_LEVELS.map((d) => [d.stars, d]),
);

export function getDifficultyInfo(
  difficulty: number | null | undefined,
): DifficultyInfo | null {
  if (difficulty === null || difficulty === undefined) return null;
  if (difficulty === IMPOSSIBLE_DIFFICULTY) return IMPOSSIBLE_DIFFICULTY_INFO;
  return BY_STARS.get(difficulty) ?? null;
}

export type DifficultyFilterKey =
  | "all"
  | "unset"
  | "1-2"
  | "3-5"
  | "6-8"
  | "9-10"
  | "impossible"
  | `exact:${number}`;

export const DIFFICULTY_GROUPS: Array<{
  key: DifficultyFilterKey;
  labelFr: string;
  labelEn: string;
}> = [
  { key: "all", labelFr: "Toutes", labelEn: "All" },
  { key: "unset", labelFr: "Non définie", labelEn: "Unset" },
  { key: "1-2", labelFr: "1–2★", labelEn: "1–2★" },
  { key: "3-5", labelFr: "3–5★", labelEn: "3–5★" },
  { key: "6-8", labelFr: "6–8★", labelEn: "6–8★" },
  { key: "9-10", labelFr: "9–10★", labelEn: "9–10★" },
  { key: "impossible", labelFr: "💀 IMPOSSIBLE", labelEn: "💀 IMPOSSIBLE" },
];

export function matchesDifficultyFilter(
  difficulty: number | null | undefined,
  filter: string,
): boolean {
  if (!filter || filter === "all") return true;
  if (filter === "unset") return difficulty === null || difficulty === undefined;
  if (difficulty === null || difficulty === undefined) return false;
  if (filter === "impossible") return difficulty === IMPOSSIBLE_DIFFICULTY;
  if (filter.startsWith("exact:")) {
    const target = Number.parseInt(filter.slice(6), 10);
    return difficulty === target;
  }
  if (filter === "1-2") return difficulty >= 1 && difficulty <= 2;
  if (filter === "3-5") return difficulty >= 3 && difficulty <= 5;
  if (filter === "6-8") return difficulty >= 6 && difficulty <= 8;
  if (filter === "9-10") return difficulty >= 9 && difficulty <= 10;
  return true;
}
