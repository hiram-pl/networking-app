import { expect, test } from "vitest";
import { badgeCount, notificationKey, pendingNotifications } from "./notify.ts";
import type { Reminder } from "./reminders.ts";

const r = (key: string, status: Reminder["status"], kind: Reminder["kind"] = "reconnect", dueInDays = 0): Reminder => ({
  key,
  kind,
  contactId: "c",
  status,
  dueAt: new Date("2026-12-17T00:00:00Z"),
  dueInDays,
});

test("only due/overdue (and tomorrow's birthdays) that weren't already notified", () => {
  const reminders = [
    r("a", "overdue"),
    r("b", "due"),
    r("c", "upcoming"),
    r("d", "upcoming", "birthday", 1),
    r("e", "upcoming", "birthday", 3),
  ];
  const notified = new Set([notificationKey(reminders[1]!)]);
  expect(pendingNotifications(reminders, notified).map((x) => x.key)).toEqual(["a", "d"]);
});

test("the key changes with the due date so the next cycle notifies again", () => {
  const first = r("a", "due");
  const next = { ...first, dueAt: new Date("2027-03-17T00:00:00Z") };
  expect(notificationKey(first)).not.toBe(notificationKey(next));
});

test("badge counts due and overdue", () => {
  expect(badgeCount([r("a", "overdue"), r("b", "due"), r("c", "upcoming")])).toBe(2);
});
