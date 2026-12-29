const MM_SS_REGEX = /^(\d{1,3}):([0-5]\d)$/;
const HH_MM_SS_REGEX = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/;

export function parseDuration(input: string): number | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hmsMatch = HH_MM_SS_REGEX.exec(trimmed);
  if (hmsMatch) {
    const hours = Number.parseInt(hmsMatch[1], 10);
    const minutes = Number.parseInt(hmsMatch[2], 10);
    const seconds = Number.parseInt(hmsMatch[3], 10);
    const total = hours * 3600 + minutes * 60 + seconds;
    return total > 0 ? total : null;
  }

  const msMatch = MM_SS_REGEX.exec(trimmed);
  if (msMatch) {
    const minutes = Number.parseInt(msMatch[1], 10);
    const seconds = Number.parseInt(msMatch[2], 10);
    const total = minutes * 60 + seconds;
    return total > 0 ? total : null;
  }

  return null;
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "00:00";
  }

  const clamped = Math.floor(totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const ss = String(seconds).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}
