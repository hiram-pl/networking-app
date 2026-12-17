import { describe, expect, test } from "vitest";
import {
  closenessGapFactor,
  dueInfo,
  recheckDue,
  recheckIntervalDays,
  reconnectDue,
  reconnectIntervalDays,
  type CadenceContact,
} from "./cadence.ts";
import { addDays } from "./time.ts";

const NOW = new Date("2026-12-17T12:00:00Z");

const contact = (overrides: Partial<CadenceContact> = {}): CadenceContact => ({
  id: "c1",
  createdAt: addDays(NOW, -400),
  currentCloseness: 3,
  desiredCloseness: 3,
  lastInteractionAt: null,
  lastRecheckAt: null,
  ...overrides,
});

describe("intervals", () => {
  test("higher desired closeness means more frequent reconnects", () => {
    const days = ([1, 2, 3, 4, 5] as const).map((d) =>
      reconnectIntervalDays(contact({ desiredCloseness: d, currentCloseness: d })),
    );
    expect(days).toEqual([365, 180, 90, 45, 21]);
  });

  test("wanting to get closer than you are shortens the interval", () => {
    expect(closenessGapFactor(5, 5)).toBe(1);
    expect(closenessGapFactor(1, 3)).toBeCloseTo(0.7);
    expect(closenessGapFactor(1, 5)).toBe(0.5); // floored
    expect(closenessGapFactor(5, 2)).toBe(1); // being closer than desired doesn't lengthen it
    expect(reconnectIntervalDays(contact({ currentCloseness: 1, desiredCloseness: 4 }))).toBe(25);
  });

  test("missing ratings fall back to sensible defaults", () => {
    const c = contact({ currentCloseness: null, desiredCloseness: null });
    // desired defaults to 2 (180d), current to 1 → gap 1 → ×0.85
    expect(reconnectIntervalDays(c)).toBe(153);
  });

  test("per-contact overrides win", () => {
    expect(reconnectIntervalDays(contact({ reconnectEveryDays: 14 }))).toBe(14);
    expect(recheckIntervalDays(contact({ recheckEveryDays: 10 }))).toBe(10);
    expect(reconnectIntervalDays(contact({ reconnectEveryDays: 0 }))).toBe(90);
  });

  test("re-checks are less frequent than reconnects", () => {
    for (const d of [1, 2, 3, 4, 5] as const) {
      const c = contact({ desiredCloseness: d, currentCloseness: d });
      expect(recheckIntervalDays(c)).toBeGreaterThan(reconnectIntervalDays(c));
    }
  });
});

describe("dueInfo", () => {
  test.each([
    [10, "ok"],
    [85, "upcoming"],
    [90, "due"],
    [134, "due"],
    [135, "overdue"],
  ] as const)("%i days into a 90-day interval is %s", (daysSince, status) => {
    expect(dueInfo(addDays(NOW, -daysSince), 90, NOW).status).toBe(status);
  });

  test("the upcoming window shrinks for short intervals", () => {
    // 21-day interval → window is ceil(21/4) = 6 days
    expect(dueInfo(addDays(NOW, -14), 21, NOW).status).toBe("ok");
    expect(dueInfo(addDays(NOW, -15), 21, NOW).status).toBe("upcoming");
  });
});

describe("anchors", () => {
  test("reconnect counts from the last interaction, else from when added", () => {
    expect(reconnectDue(contact({ lastInteractionAt: addDays(NOW, -5) }), NOW).daysSince).toBe(5);
    expect(reconnectDue(contact(), NOW).daysSince).toBe(400);
  });

  test("a recent conversation also resets the re-check clock", () => {
    const c = contact({
      lastRecheckAt: addDays(NOW, -200),
      lastInteractionAt: addDays(NOW, -3),
    });
    expect(recheckDue(c, NOW).daysSince).toBe(3);
  });
});
