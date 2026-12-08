import { describe, it, expect } from "vitest";
import {
  getTodayISTInput,
  getNowISTInput,
  parseISTToISO,
  isFutureIST,
} from "@/lib/format";

describe("DuoLedger IST Date & Time Consistency", () => {
  it("formats IST date and datetime-local inputs accurately even at UTC midnight boundary", () => {
    // 2026-12-07T20:00:00Z is 2026-12-08 01:30 AM IST
    const utcNight = new Date("2026-12-07T20:00:00.000Z");
    expect(getTodayISTInput(utcNight)).toBe("2026-12-08");
    expect(getNowISTInput(utcNight)).toBe("2026-12-08T01:30");
  });

  it("parses datetime-local strings as Asia/Kolkata (+05:30) regardless of server timezone", () => {
    const iso = parseISTToISO("2026-12-08T22:00");
    expect(iso).toBe("2026-12-08T16:30:00.000Z");
  });

  it("rejects future IST timestamps beyond 2-minute buffer", () => {
    const refNow = new Date("2026-12-08T10:00:00.000Z"); // 15:30 IST
    expect(isFutureIST("2026-12-08T15:30", refNow)).toBe(false);
    expect(isFutureIST("2026-12-08T15:31", refNow)).toBe(false);
    expect(isFutureIST("2026-12-08T16:00", refNow)).toBe(true);
  });
});
