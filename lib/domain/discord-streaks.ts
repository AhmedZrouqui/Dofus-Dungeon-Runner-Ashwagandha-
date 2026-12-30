export interface DiscordMessageAttachment {
  id: string;
  url: string;
  filename: string;
  content_type?: string | null;
  size: number;
}

export interface DiscordChannelMessage {
  id: string;
  timestamp: string;
  content: string;
  author: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
  attachments: DiscordMessageAttachment[];
}

export interface StreakAttachment {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  size: number;
  messageId: string;
}

export interface MessageStreak {
  id: string;
  author: {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
  };
  messageIds: string[];
  firstTimestamp: string;
  lastTimestamp: string;
  attachments: StreakAttachment[];
}

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const DEFAULT_MAX_GAP_MS = 30 * 60 * 1000;

export function resolveImageMimeType(
  att: DiscordMessageAttachment,
): string | null {
  if (att.size <= 0 || att.size > MAX_ATTACHMENT_BYTES) {
    return null;
  }

  const normalizedMime = (att.content_type ?? "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  if (ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return normalizedMime;
  }

  const lowerName = (att.filename ?? "").toLowerCase();
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".webp")) return "image/webp";

  return null;
}

function compareSnowflakes(a: string, b: string): number {
  try {
    const ba = BigInt(a);
    const bb = BigInt(b);
    if (ba < bb) return -1;
    if (ba > bb) return 1;
    return 0;
  } catch {
    return a.localeCompare(b);
  }
}

export function groupMessagesIntoStreaks(
  messages: DiscordChannelMessage[],
  options?: { sinceMs?: number | null; maxGapMs?: number },
): MessageStreak[] {
  const sinceMs = options?.sinceMs ?? null;
  const maxGapMs = options?.maxGapMs ?? DEFAULT_MAX_GAP_MS;

  const filtered = messages
    .filter((msg) => {
      if (msg.author?.bot) return false;
      if (sinceMs !== null) {
        const ts = Date.parse(msg.timestamp);
        if (!Number.isFinite(ts) || ts < sinceMs) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ta = Date.parse(a.timestamp);
      const tb = Date.parse(b.timestamp);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
        return ta - tb;
      }
      return compareSnowflakes(a.id, b.id);
    });

  const streaks: MessageStreak[] = [];
  let current: MessageStreak | null = null;
  let lastImageTimeMs = 0;

  const flush = () => {
    if (current && current.attachments.length > 0) {
      streaks.push(current);
    }
    current = null;
    lastImageTimeMs = 0;
  };

  for (const msg of filtered) {
    const msgTimeMs = Date.parse(msg.timestamp);
    const validAttachments: StreakAttachment[] = [];

    for (const att of msg.attachments ?? []) {
      const mimeType = resolveImageMimeType(att);
      if (mimeType) {
        validAttachments.push({
          id: att.id,
          url: att.url,
          filename: att.filename,
          mimeType,
          size: att.size,
          messageId: msg.id,
        });
      }
    }

    if (validAttachments.length === 0) {
      if (current) {
        const differentAuthor = msg.author.id !== current.author.id;
        const gapTooLarge =
          Number.isFinite(msgTimeMs) && msgTimeMs - lastImageTimeMs > maxGapMs;
        if (differentAuthor || gapTooLarge) {
          flush();
        }
      }
      continue;
    }

    const canAppend =
      current !== null &&
      current.author.id === msg.author.id &&
      Number.isFinite(msgTimeMs) &&
      msgTimeMs - lastImageTimeMs <= maxGapMs;

    if (canAppend && current) {
      current.messageIds.push(msg.id);
      current.lastTimestamp = msg.timestamp;
      current.attachments.push(...validAttachments);
      lastImageTimeMs = msgTimeMs;
    } else {
      flush();
      current = {
        id: `${msg.author.id}-${msg.id}`,
        author: {
          id: msg.author.id,
          username: msg.author.username,
          global_name: msg.author.global_name ?? null,
          avatar: msg.author.avatar ?? null,
        },
        messageIds: [msg.id],
        firstTimestamp: msg.timestamp,
        lastTimestamp: msg.timestamp,
        attachments: validAttachments,
      };
      lastImageTimeMs = Number.isFinite(msgTimeMs) ? msgTimeMs : 0;
    }
  }

  flush();
  return streaks;
}
