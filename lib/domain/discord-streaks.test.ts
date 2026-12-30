import { describe, expect, it } from "vitest";
import {
  groupMessagesIntoStreaks,
  resolveImageMimeType,
  type DiscordChannelMessage,
} from "./discord-streaks";

function makeMsg(
  overrides: Partial<DiscordChannelMessage> & { id: string; authorId: string; timestamp: string },
): DiscordChannelMessage {
  return {
    id: overrides.id,
    timestamp: overrides.timestamp,
    content: overrides.content ?? "",
    author: {
      id: overrides.authorId,
      username: `user_${overrides.authorId}`,
      global_name: `User ${overrides.authorId}`,
      avatar: null,
      bot: overrides.author?.bot ?? false,
    },
    attachments: overrides.attachments ?? [],
  };
}

function makeImg(id: string, filename = "shot.png", contentType: string | null = "image/png", size = 100_000) {
  return {
    id,
    url: `https://cdn.discordapp.com/attachments/1/${id}/${filename}`,
    filename,
    content_type: contentType,
    size,
  };
}

describe("discord-streaks", () => {
  it("resolves valid image MIME types and rejects invalid/oversized files", () => {
    expect(resolveImageMimeType(makeImg("1", "a.png", "image/png", 1024))).toBe("image/png");
    expect(resolveImageMimeType(makeImg("2", "a.JPG", null, 1024))).toBe("image/jpeg");
    expect(resolveImageMimeType(makeImg("3", "a.webp", "application/octet-stream", 1024))).toBe("image/webp");
    expect(resolveImageMimeType(makeImg("4", "a.gif", "image/gif", 1024))).toBeNull();
    expect(resolveImageMimeType(makeImg("5", "a.png", "image/png", 9 * 1024 * 1024))).toBeNull();
  });

  it("groups multi-image single messages and consecutive single-image messages by same author", () => {
    const base = Date.parse("2026-12-30T10:00:00Z");
    const messages = [
      // Unsorted input intentionally
      makeMsg({
        id: "102",
        authorId: "A",
        timestamp: new Date(base + 60_000).toISOString(),
        attachments: [makeImg("img2")],
      }),
      makeMsg({
        id: "101",
        authorId: "A",
        timestamp: new Date(base).toISOString(),
        attachments: [makeImg("img1")],
      }),
      makeMsg({
        id: "103",
        authorId: "B",
        timestamp: new Date(base + 120_000).toISOString(),
        attachments: [makeImg("img3"), makeImg("img4"), makeImg("img5")],
      }),
    ];

    const streaks = groupMessagesIntoStreaks(messages);
    expect(streaks).toHaveLength(2);
    expect(streaks[0].author.id).toBe("A");
    expect(streaks[0].messageIds).toEqual(["101", "102"]);
    expect(streaks[0].attachments.map((a) => a.id)).toEqual(["img1", "img2"]);
    expect(streaks[1].author.id).toBe("B");
    expect(streaks[1].attachments.map((a) => a.id)).toEqual(["img3", "img4", "img5"]);
  });

  it("splits streaks when another user comments in between", () => {
    const base = Date.parse("2026-12-30T10:00:00Z");
    const messages = [
      makeMsg({
        id: "1",
        authorId: "A",
        timestamp: new Date(base).toISOString(),
        attachments: [makeImg("i1")],
      }),
      makeMsg({
        id: "2",
        authorId: "B",
        timestamp: new Date(base + 30_000).toISOString(),
        content: "gg!",
      }),
      makeMsg({
        id: "3",
        authorId: "A",
        timestamp: new Date(base + 60_000).toISOString(),
        attachments: [makeImg("i2")],
      }),
    ];

    const streaks = groupMessagesIntoStreaks(messages);
    expect(streaks).toHaveLength(2);
    expect(streaks[0].attachments.map((a) => a.id)).toEqual(["i1"]);
    expect(streaks[1].attachments.map((a) => a.id)).toEqual(["i2"]);
  });

  it("splits streaks when the gap exceeds 30 minutes", () => {
    const base = Date.parse("2026-12-30T10:00:00Z");
    const messages = [
      makeMsg({
        id: "1",
        authorId: "A",
        timestamp: new Date(base).toISOString(),
        attachments: [makeImg("i1")],
      }),
      makeMsg({
        id: "2",
        authorId: "A",
        timestamp: new Date(base + 31 * 60_000).toISOString(),
        attachments: [makeImg("i2")],
      }),
    ];

    const streaks = groupMessagesIntoStreaks(messages);
    expect(streaks).toHaveLength(2);
  });

  it("keeps streak open when same author posts text between screenshots within gap", () => {
    const base = Date.parse("2026-12-30T10:00:00Z");
    const messages = [
      makeMsg({
        id: "1",
        authorId: "A",
        timestamp: new Date(base).toISOString(),
        attachments: [makeImg("i1")],
      }),
      makeMsg({
        id: "2",
        authorId: "A",
        timestamp: new Date(base + 15_000).toISOString(),
        content: "voici le résumé",
      }),
      makeMsg({
        id: "3",
        authorId: "A",
        timestamp: new Date(base + 30_000).toISOString(),
        attachments: [makeImg("i2")],
      }),
    ];

    const streaks = groupMessagesIntoStreaks(messages);
    expect(streaks).toHaveLength(1);
    expect(streaks[0].attachments.map((a) => a.id)).toEqual(["i1", "i2"]);
  });

  it("filters out bot messages and messages before sinceMs", () => {
    const base = Date.parse("2026-12-30T10:00:00Z");
    const messages = [
      makeMsg({
        id: "1",
        authorId: "A",
        timestamp: new Date(base - 60_000).toISOString(),
        attachments: [makeImg("old")],
      }),
      makeMsg({
        id: "2",
        authorId: "bot1",
        timestamp: new Date(base + 10_000).toISOString(),
        author: { id: "bot1", username: "bot", bot: true },
        attachments: [makeImg("botimg")],
      }),
      makeMsg({
        id: "3",
        authorId: "C",
        timestamp: new Date(base + 20_000).toISOString(),
        attachments: [makeImg("ok")],
      }),
    ];

    const streaks = groupMessagesIntoStreaks(messages, { sinceMs: base });
    expect(streaks).toHaveLength(1);
    expect(streaks[0].author.id).toBe("C");
    expect(streaks[0].attachments[0].id).toBe("ok");
  });
});
