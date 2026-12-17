// Fictional people only.
import { describe, expect, test } from "vitest";
import type { CadenceContact } from "./cadence.ts";
import { firstMessageDraft, firstOutreachQueue, greetByFirstName, startOfWeek } from "./firstOutreach.ts";
import { buildReminders } from "./reminders.ts";
import { addDays } from "./time.ts";

const NOW = new Date(2026, 11, 17, 12); // Thursday
const c = (id: string, extra: Partial<CadenceContact> = {}): CadenceContact & { birthday: null } => ({
  id,
  createdAt: addDays(NOW, -30),
  currentCloseness: 1,
  desiredCloseness: 3,
  lastInteractionAt: null,
  lastRecheckAt: null,
  birthday: null,
  ...extra,
});

describe("first outreach", () => {
  test("week starts on Monday", () => {
    expect(startOfWeek(NOW)).toEqual(new Date(2026, 11, 14));
  });

  test("queue: closeness, then warm, then longest waiting; skips contacted and snoozed", () => {
    const q = firstOutreachQueue(
      [
        c("cold-old", { createdAt: addDays(NOW, -90) }),
        c("warm", { warm: true }),
        c("inner", { desiredCloseness: 5 }),
        c("talked", { lastInteractionAt: addDays(NOW, -3) }),
        c("snoozed", { desiredCloseness: 5, snoozedUntil: addDays(NOW, 5) }),
        c("cold-new"),
      ],
      NOW,
      3,
    );
    expect(q.map((x) => x.id)).toEqual(["inner", "warm", "cold-old"]);
  });

  test("first messages sent this week use up the weekly slots", () => {
    const contacts = [
      c("a"),
      c("b"),
      c("sent1", { lastInteractionAt: addDays(NOW, -1), firstOutreachAt: addDays(NOW, -1) }),
      c("sent-last-week", { lastInteractionAt: addDays(NOW, -8), firstOutreachAt: addDays(NOW, -8) }),
    ];
    expect(firstOutreachQueue(contacts, NOW, 2).map((x) => x.id)).toEqual(["a"]);
  });

  test("reminders: never-contacted people get first-reach, not reconnect", () => {
    const r = buildReminders({ now: NOW, contacts: [c("new"), c("old", { lastInteractionAt: addDays(NOW, -400), lastRecheckAt: NOW })] });
    expect(r.map((x) => `${x.kind}:${x.contactId}`)).toEqual(["reconnect:old", "firstReach:new"]);
    expect(r[1]!.key).toBe(`firstReach:new:${startOfWeek(NOW).toISOString().slice(0, 10)}`);
  });

  test("no reply after a week → nudge; replied, too new, too old, or later contact → none", () => {
    const contacts = ["a", "b", "d", "e", "f"].map((id) => c(id, { lastInteractionAt: addDays(NOW, -1), lastRecheckAt: NOW, currentCloseness: 3 }));
    const o = (id: string, contactId: string, daysAgo: number, extra: object = {}) => ({
      id, contactId, at: addDays(NOW, -daysAgo), initiatedByMe: true, purpose: "catchUp" as const, gotReply: null, ...extra,
    });
    const r = buildReminders({
      now: NOW,
      contacts,
      firstOutreachPerWeek: 0,
      outreach: [
        o("i1", "a", 10),
        o("i2", "b", 10, { gotReply: true }),
        o("i3", "d", 3),
        o("i4", "e", 45),
        o("i5", "f", 10),
        o("i6", "f", 2, { initiatedByMe: false }),
      ],
    });
    expect(r.filter((x) => x.kind === "awaitingReply").map((x) => x.key)).toEqual(["awaitingReply:i1"]);
  });
});

describe("first message draft", () => {
  test("leads with giving when there's a match, no ask", () => {
    const d = firstMessageDraft({
      name: "Noor Haddad",
      introducedBy: "Sam Ortiz",
      myOneLiner: "I'm a student building tools for nonprofits",
      give: { need: "Hiring a founding designer", offer: "Intros to product designers" },
    });
    expect(d.subject).toBe("Intro via Sam Ortiz");
    expect(d.body).toBe(
      "Hi Noor,\n\nSam Ortiz suggested I reach out. I'm a student building tools for nonprofits.\n\nI heard you're hiring a founding designer. I can help with intros to product designers if that's useful, no strings attached.\n\nBest,",
    );
  });

  test("without anything to give, ends with a low-lift ask", () => {
    const d = firstMessageDraft({ name: "Noor", howWeMet: "The climate meetup in Oakland", reason: "Grid storage startups" });
    expect(d.subject).toBe("Quick hello");
    expect(d.body).toContain("Following up from the climate meetup in Oakland.");
    expect(d.body).toContain("I'd love to connect about grid storage startups.");
    expect(d.body).toContain("20-minute call");
  });
});


test("greetByFirstName shortens only the greeting", () => {
  expect(greetByFirstName("Hi Noor Haddad,\n\nNoor Haddad's work…", "Noor Haddad")).toBe("Hi Noor,\n\nNoor Haddad's work…");
  expect(greetByFirstName("Dear noor haddad,", "Noor Haddad")).toBe("Dear Noor,");
  expect(greetByFirstName("Hi Noor,", "Noor")).toBe("Hi Noor,");
});
