export interface RunScoreBreakdown {
  total: number;
  timeScore: number;
  turnsScore: number;
}

/**
 * Computes a fair 1–1000 score purely from clear time (seconds) and turns.
 * Half of the score (max 500) comes from speed; half (max 500) from low turn count.
 * Finishing earlier or later during the week never affects this score.
 *
 * Benchmarks:
 * - 3m00s (180s) → 333 time pts   |  6 turns  → 333 turn pts  (≈ 666 total)
 * - 6m00s (360s) → 250 time pts   | 12 turns  → 250 turn pts  (≈ 500 total)
 * - 12m00s (720s) → 167 time pts  | 24 turns  → 167 turn pts  (≈ 334 total)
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
