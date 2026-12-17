import { describe, expect, test } from "vitest";
import {
  askWarningMessage,
  checkBeforeAsk,
  responseRate,
  type OutreachInteraction,
} from "./outreach.ts";
import { addDays } from "./time.ts";

const NOW = new Date("2026-12-17T12:00:00Z");

const sent = (
  daysAgo: number,
  gotReply: boolean | null,
  purpose: OutreachInteraction["purpose"] = "ask",
  initiatedByMe = true,
): OutreachInteraction => ({
  contactId: "c1",
  at: addDays(NOW, -daysAgo),
  initiatedByMe,
  purpose,
  gotReply,
});

describe("responseRate", () => {
  test("counts replies on outreach you initiated; recent unanswered messages are pending", () => {
    const r = responseRate(
      [
        ...Array.from({ length: 8 }, () => sent(30, true)),
        sent(30, false),
        sent(30, null), // old, never answered → counts as no reply
        sent(2, null), // still within grace → pending
        sent(30, true, "catchUp", false), // they reached out → ignored
      ],
      NOW,
    );
    expect(r).toMatchObject({ replied: 8, counted: 10, pending: 1, rate: 0.8, status: "onTrack" });
  });

  test("statuses follow Fralic's thresholds", () => {
    const many = (replies: number, total: number) =>
      Array.from({ length: total }, (_, i) => sent(30, i < replies));
    expect(responseRate(many(3, 5), NOW).status).toBe("notEnoughData");
    expect(responseRate(many(0, 12), NOW).status).toBe("reputationRisk");
    expect(responseRate(many(6, 12), NOW).status).toBe("belowGoal");
    expect(responseRate(many(12, 12), NOW).status).toBe("notAskingEnough");
  });

  test("sinceDays limits the window", () => {
    const r = responseRate([sent(10, true), sent(400, false)], NOW, { sinceDays: 90 });
    expect(r.counted).toBe(1);
    expect(r.rate).toBe(1);
  });

  test("no data", () => {
    expect(responseRate([], NOW)).toMatchObject({ rate: null, status: "notEnoughData" });
  });
});

describe("checkBeforeAsk", () => {
  test("cold ask", () => {
    const check = checkBeforeAsk([], 90, NOW);
    expect(check.warnings).toEqual([{ type: "coldAsk" }]);
    expect(check.daysSinceLast).toBeNull();
  });

  test("out of touch, asked recently, and only asks", () => {
    const check = checkBeforeAsk([sent(120, true), sent(150, true)], 90, NOW);
    expect(check.warnings).toEqual([
      { type: "outOfTouch", daysSinceLast: 120 },
      { type: "onlyAsks", consecutiveAsks: 2 },
    ]);

    const recent = checkBeforeAsk([sent(10, true), sent(60, true, "give")], 90, NOW);
    expect(recent.warnings).toEqual([{ type: "askedRecently", daysSinceAsk: 10 }]);
  });

  test("a give in between resets the streak, and their messages don't break it", () => {
    const check = checkBeforeAsk(
      [sent(40, true), sent(45, true, "catchUp", false), sent(50, true, "give"), sent(60, true)],
      90,
      NOW,
    );
    expect(check.warnings).toEqual([]);
    expect(check.asksInLastYear).toBe(2);
    expect(check.givesInLastYear).toBe(1);
  });

  test("every warning has a message", () => {
    for (const w of checkBeforeAsk([sent(120, true), sent(150, true)], 90, NOW).warnings)
      expect(askWarningMessage(w)).toMatch(/\w/);
  });
});
