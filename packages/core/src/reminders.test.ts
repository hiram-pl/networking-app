import { describe, expect, test } from "vitest";
import { buildReminders, nextBirthday } from "./reminders.ts";
import { addDays } from "./time.ts";

// Local-time noon, so calendar-day math is timezone-independent.
const NOW = new Date(2026, 11, 17, 12, 0, 0);

describe("nextBirthday", () => {
  test("later this year, today, and next year", () => {
    expect(nextBirthday("12-20", NOW)).toEqual(new Date(2026, 11, 20));
    expect(nextBirthday("1990-12-17", NOW)).toEqual(new Date(2026, 11, 17));
    expect(nextBirthday("03-01", NOW)).toEqual(new Date(2027, 2, 1));
  });

  test("Feb 29 falls on Feb 28 in non-leap years", () => {
    expect(nextBirthday("02-29", NOW)).toEqual(new Date(2027, 1, 28));
    expect(nextBirthday("02-29", new Date(2027, 11, 1))).toEqual(new Date(2028, 1, 29));
  });

  test("invalid dates return null", () => {
    expect(nextBirthday("04-31", NOW)).toBeNull();
    expect(nextBirthday("13-01", NOW)).toBeNull();
    expect(nextBirthday("tomorrow", NOW)).toBeNull();
  });
});

describe("buildReminders", () => {
  const base = {
    createdAt: addDays(NOW, -1000),
    currentCloseness: 3 as const,
    desiredCloseness: 3 as const,
    lastRecheckAt: addDays(NOW, -1),
    birthday: null,
  };

  test("collects reconnects, re-checks, birthdays and follow-ups, most urgent first", () => {
    const reminders = buildReminders({
      now: NOW,
      contacts: [
        { ...base, id: "fresh", lastInteractionAt: addDays(NOW, -1) },
        { ...base, id: "due", lastInteractionAt: addDays(NOW, -95) },
        { ...base, id: "overdue", lastInteractionAt: addDays(NOW, -200), lastRecheckAt: null },
        { ...base, id: "bday", lastInteractionAt: addDays(NOW, -1), birthday: "12-19" },
      ],
      followUps: [
        { id: "f1", contactId: "fresh", dueAt: addDays(NOW, -1), done: false, description: "Send the deck" },
        { id: "f2", contactId: "fresh", dueAt: addDays(NOW, -1), done: true, description: "Done" },
        { id: "f3", contactId: "fresh", dueAt: addDays(NOW, 10), done: false, description: "Later" },
      ],
    });

    expect(reminders.map((r) => r.key)).toEqual([
      "reconnect:overdue",
      "recheck:overdue",
      "followUp:f1",
      "reconnect:due",
      "birthday:bday:2026",
    ]);
    expect(reminders.find((r) => r.kind === "followUp")?.detail).toBe("Send the deck");
  });

  test("snoozed contacts are skipped, but their birthdays still show", () => {
    const reminders = buildReminders({
      now: NOW,
      contacts: [
        {
          ...base,
          id: "snoozed",
          lastInteractionAt: addDays(NOW, -300),
          snoozedUntil: addDays(NOW, 3),
          birthday: "12-17",
        },
      ],
    });
    expect(reminders.map((r) => r.kind)).toEqual(["birthday"]);
    expect(reminders[0]?.status).toBe("due");
  });

  test("among equally urgent reminders, contacts you want to be closer to come first", () => {
    const reminders = buildReminders({
      now: NOW,
      contacts: [
        { ...base, id: "low", desiredCloseness: 1, currentCloseness: 1, lastInteractionAt: addDays(NOW, -380) },
        { ...base, id: "high", desiredCloseness: 5, currentCloseness: 5, lastInteractionAt: addDays(NOW, -22) },
      ],
    });
    expect(reminders.map((r) => r.key)).toEqual(["reconnect:high", "reconnect:low"]);
  });
});

describe("meetings", () => {
  const contacts = [{ id: "c", createdAt: NOW, currentCloseness: 3 as const, desiredCloseness: 3 as const, lastInteractionAt: NOW, lastRecheckAt: NOW, birthday: null }];
  const at = (hours: number) => new Date(NOW.getTime() + hours * 3600_000);

  test("prep shows up to 2 days before, due on the day; debrief after; done hides both", () => {
    const reminders = buildReminders({
      now: NOW,
      contacts,
      meetings: [
        { id: "today", contactId: "c", at: at(3), done: false },
        { id: "in2", contactId: "c", at: at(48), done: false },
        { id: "in5", contactId: "c", at: at(120), done: false },
        { id: "past", contactId: "c", at: at(-5), done: false },
        { id: "longpast", contactId: "c", at: at(-24 * 5), done: false },
        { id: "logged", contactId: "c", at: at(-5), done: true },
      ],
    });
    expect(reminders.map((r) => `${r.key}:${r.status}`)).toEqual([
      "debrief:longpast:overdue",
      "prep:today:due",
      "debrief:past:due",
      "prep:in2:upcoming",
    ]);
  });
});
