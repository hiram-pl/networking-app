import type { Reminder } from "./reminders.ts";

/**
 * Key for one occurrence of a reminder. It includes the due date, so after you
 * reconnect and the next cycle comes due, you get notified again.
 */
export const notificationKey = (r: Reminder): string =>
  `${r.key}@${r.dueAt.toISOString().slice(0, 10)}`;

/**
 * Reminders worth a system notification that haven't been notified yet:
 * due or overdue ones, plus birthdays the day before. Upcoming reconnects and
 * re-checks only appear in the in-app list.
 */
export const pendingNotifications = (
  reminders: ReadonlyArray<Reminder>,
  alreadyNotified: ReadonlySet<string>,
): Reminder[] =>
  reminders.filter(
    (r) =>
      (r.status !== "upcoming" || (r.kind === "birthday" && r.dueInDays <= 1)) &&
      !alreadyNotified.has(notificationKey(r)),
  );

/** How many items to show on the app icon badge: everything due or overdue. */
export const badgeCount = (reminders: ReadonlyArray<Reminder>): number =>
  reminders.filter((r) => r.status !== "upcoming").length;
