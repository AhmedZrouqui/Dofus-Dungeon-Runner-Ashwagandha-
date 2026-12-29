import { describe, expect, it } from "vitest";
import { formatDuration, parseDuration } from "./time-parser";

describe("parseDuration", () => {
  it("parses MM:SS strings", () => {
    expect(parseDuration("04:12")).toBe(252);
    expect(parseDuration("4:05")).toBe(245);
    expect(parseDuration("15:00")).toBe(900);
    expect(parseDuration(" 00:45 ")).toBe(45);
  });

  it("parses HH:MM:SS strings", () => {
    expect(parseDuration("1:05:30")).toBe(3930);
    expect(parseDuration("00:12:09")).toBe(729);
  });

  it("rejects zero, negative, out-of-range, and malformed inputs", () => {
    expect(parseDuration("00:00")).toBeNull();
    expect(parseDuration("0:00:00")).toBeNull();
    expect(parseDuration("01:60")).toBeNull();
    expect(parseDuration("1:99")).toBeNull();
    expect(parseDuration("01:60:00")).toBeNull();
    expect(parseDuration("-5:00")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
    expect(parseDuration("12")).toBeNull();
    expect(parseDuration("1:2:3:4")).toBeNull();
    expect(parseDuration("")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("formats sub-hour durations as MM:SS with leading zeros", () => {
    expect(formatDuration(45)).toBe("00:45");
    expect(formatDuration(252)).toBe("04:12");
    expect(formatDuration(3599)).toBe("59:59");
  });

  it("formats durations of an hour or more as H:MM:SS", () => {
    expect(formatDuration(3600)).toBe("1:00:00");
    expect(formatDuration(3930)).toBe("1:05:30");
  });

  it("clamps negative or non-finite numbers to 00:00", () => {
    expect(formatDuration(-10)).toBe("00:00");
    expect(formatDuration(Number.NaN)).toBe("00:00");
  });
});
