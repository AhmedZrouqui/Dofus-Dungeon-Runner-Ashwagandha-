import { IMPOSSIBLE_DIFFICULTY } from "./difficulty";
import type { Dungeon } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the next Monday at 23:59:00.000Z after `from`.
 * If the upcoming Monday 23:59 UTC is less than 24 hours away (e.g. launching
 * late Monday evening), advances one full week so the challenge always runs ~7 days.
 */
export function getNextMonday2359Utc(from: Date = new Date()): Date {
  const target = new Date(
    Date.UTC(
      from.getUTCFullYear(),
      from.getUTCMonth(),
      from.getUTCDate(),
      23,
      59,
      0,
      0,
    ),
  );

  // JS getUTCDay(): 0=Sun, 1=Mon, ..., 6=Sat
  const day = target.getUTCDay();
  const daysUntilMonday = (8 - day) % 7;
  target.setUTCDate(target.getUTCDate() + daysUntilMonday);

  if (target.getTime() - from.getTime() < DAY_MS) {
    target.setUTCDate(target.getUTCDate() + 7);
  }

  return target;
}

export interface PickNextWeeklyDungeonInput {
  currentDungeon: Dungeon | null;
  allDungeons: Dungeon[];
  playedDungeonIds: Iterable<number>;
  random?: () => number;
}

function isEligibleRatedDungeon(d: Dungeon): boolean {
  return (
    d.difficulty !== null &&
    d.difficulty !== undefined &&
    d.difficulty >= 1 &&
    d.difficulty <= 10 &&
    d.difficulty !== IMPOSSIBLE_DIFFICULTY
  );
}

/**
 * Selects the next weekly challenge dungeon:
 * - Never repeats `currentDungeon.id`
 * - Never auto-picks `100` (IMPOSSIBLE) dungeons
 * - Prefers unplayed dungeons at `currentDifficulty` or `currentDifficulty + 1`
 * - Falls back upward (`+2..10`), then any unplayed rated dungeon, then any rated dungeon != current
 */
export function pickNextWeeklyDungeon(
  input: PickNextWeeklyDungeonInput,
): Dungeon | null {
  const {
    currentDungeon,
    allDungeons,
    playedDungeonIds,
    random = Math.random,
  } = input;

  const playedSet = new Set(playedDungeonIds);
  const currentId = currentDungeon?.id ?? null;

  const ratedPool = allDungeons.filter(
    (d) => d.id !== currentId && isEligibleRatedDungeon(d),
  );
  if (ratedPool.length === 0) return null;

  const rawBase =
    currentDungeon?.difficulty && currentDungeon.difficulty >= 1 && currentDungeon.difficulty <= 10
      ? currentDungeon.difficulty
      : 1;
  const maxStep = Math.min(10, rawBase + 1);

  const pickRandom = (list: Dungeon[]) =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))];

  // 1. Unplayed in [base, base + 1]
  const tier1 = ratedPool.filter(
    (d) =>
      !playedSet.has(d.id) &&
      d.difficulty! >= rawBase &&
      d.difficulty! <= maxStep,
  );
  if (tier1.length > 0) return pickRandom(tier1);

  // 2. Unplayed stepping upward one tier at a time
  for (let star = maxStep + 1; star <= 10; star += 1) {
    const candidates = ratedPool.filter(
      (d) => !playedSet.has(d.id) && d.difficulty === star,
    );
    if (candidates.length > 0) return pickRandom(candidates);
  }

  // 3. Any other unplayed rated dungeon
  const anyUnplayed = ratedPool.filter((d) => !playedSet.has(d.id));
  if (anyUnplayed.length > 0) return pickRandom(anyUnplayed);

  // 4. All rated dungeons were already played — prefer [base, base + 1], excluding current
  const repeatTier = ratedPool.filter(
    (d) => d.difficulty! >= rawBase && d.difficulty! <= maxStep,
  );
  if (repeatTier.length > 0) return pickRandom(repeatTier);

  return pickRandom(ratedPool);
}
