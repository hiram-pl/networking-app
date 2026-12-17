import { sqliteTrue } from "@evolu/common";
import { buildReminders, type Reminder } from "@networking-app/core";
import { useEffect, useState } from "react";
import { contactsQuery, followUpsQuery, interactionsQuery, meetingsQuery, myProfileQuery, useQueries, type ContactRow } from "./db.ts";
import { firstOutreachByContact, lastInteractionByContact, toCadenceContact, toOutreach } from "./model.ts";

/** Re-renders every `ms` so time-based reminders stay current while the app is open. */
export const useNow = (ms = 60_000): Date => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    const onVisible = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ms]);
  return now;
};

export interface ReminderData {
  readonly reminders: Reminder[];
  readonly contactsById: Map<string, ContactRow>;
  readonly now: Date;
}

export const useReminders = (): ReminderData => {
  const [contacts, interactions, followUps, meetings, profiles] = useQueries([
    contactsQuery,
    interactionsQuery,
    followUpsQuery,
    meetingsQuery,
    myProfileQuery,
  ]);
  const now = useNow();
  const last = lastInteractionByContact(interactions);
  const firstOutreach = firstOutreachByContact(interactions);
  const perWeek = profiles[0]?.firstOutreachPerWeek;
  const reminders = buildReminders({
    now,
    ...(perWeek != null ? { firstOutreachPerWeek: perWeek } : {}),
    outreach: interactions.map((i) => ({ id: i.id, ...toOutreach(i) })),
    contacts: contacts.map((c) => toCadenceContact(c, last.get(c.id) ?? null, firstOutreach.get(c.id) ?? null)),
    followUps: followUps.map((f) => ({
      id: f.id,
      contactId: f.contactId,
      dueAt: f.dueAt,
      done: f.done === sqliteTrue,
      description: f.description ?? "",
    })),
    meetings: meetings.map((m) => ({ id: m.id, contactId: m.contactId, at: m.at, done: m.done === sqliteTrue })),
  });
  return { reminders, contactsById: new Map<string, ContactRow>(contacts.map((c) => [c.id, c])), now };
};
