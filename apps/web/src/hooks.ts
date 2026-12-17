import { sqliteTrue } from "@evolu/common";
import { buildReminders, type Reminder } from "@networking-app/core";
import { useEffect, useState } from "react";
import { contactsQuery, followUpsQuery, interactionsQuery, meetingsQuery, useQueries, type ContactRow } from "./db.ts";
import { lastInteractionByContact, toCadenceContact } from "./model.ts";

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
  const [contacts, interactions, followUps, meetings] = useQueries([
    contactsQuery,
    interactionsQuery,
    followUpsQuery,
    meetingsQuery,
  ]);
  const now = useNow();
  const last = lastInteractionByContact(interactions);
  const reminders = buildReminders({
    now,
    contacts: contacts.map((c) => toCadenceContact(c, last.get(c.id) ?? null)),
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
