import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import { verifyDiscordSignature } from "./verify";

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

describe("verifyDiscordSignature", () => {
  const keyPair = nacl.sign.keyPair();
  const publicKeyHex = toHex(keyPair.publicKey);
  const timestamp = "1735473600";
  const body = JSON.stringify({ type: 1 });
  const message = new TextEncoder().encode(timestamp + body);
  const validSignature = toHex(nacl.sign.detached(message, keyPair.secretKey));

  it("returns true for a valid signature", () => {
    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: validSignature,
        timestamp,
        publicKey: publicKeyHex,
      }),
    ).toBe(true);
  });

  it("returns false for a tampered body or wrong timestamp", () => {
    expect(
      verifyDiscordSignature({
        rawBody: JSON.stringify({ type: 2 }),
        signature: validSignature,
        timestamp,
        publicKey: publicKeyHex,
      }),
    ).toBe(false);

    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: validSignature,
        timestamp: "1735473601",
        publicKey: publicKeyHex,
      }),
    ).toBe(false);
  });

  it("returns false for missing or malformed headers/keys", () => {
    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: null,
        timestamp,
        publicKey: publicKeyHex,
      }),
    ).toBe(false);

    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: "not-hex",
        timestamp,
        publicKey: publicKeyHex,
      }),
    ).toBe(false);

    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: validSignature,
        timestamp: null,
        publicKey: publicKeyHex,
      }),
    ).toBe(false);

    expect(
      verifyDiscordSignature({
        rawBody: body,
        signature: validSignature,
        timestamp,
        publicKey: "",
      }),
    ).toBe(false);
  });
});
