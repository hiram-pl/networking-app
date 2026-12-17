import { NonEmptyTrimmedString1000 } from "@evolu/common";
import { badgeCount, notificationKey, pendingNotifications, type Reminder } from "@networking-app/core";
import { useEffect, useState, type FC } from "react";
import { notificationLogQuery, useEvolu, useQuery, type ContactRow } from "../db.ts";
import { useReminders } from "../hooks.ts";
import { Button, Card } from "./ui.tsx";

const supported = typeof window !== "undefined" && "Notification" in window;

const titleFor = (r: Reminder, c: ContactRow): string => {
  switch (r.kind) {
    case "reconnect":
      return `Time to reconnect with ${c.name}`;
    case "recheck":
      return `Re-check ${c.name}'s profile`;
    case "birthday":
      return r.dueInDays === 0 ? `It's ${c.name}'s birthday` : `${c.name}'s birthday is ${r.dueInDays === 1 ? "tomorrow" : `in ${r.dueInDays} days`}`;
    case "followUp":
      return `Follow up with ${c.name}`;
    case "prep":
      return `Prep for your meeting with ${c.name}`;
    case "debrief":
      return `How did it go with ${c.name}? Log notes and follow up`;
    case "firstReach":
      return `Reach out to ${c.name} for the first time`;
    case "awaitingReply":
      return `No reply from ${c.name} yet: follow up once?`;
  }
};

const show = async (title: string, body: string, url: string, tag: string) => {
  // Through the service worker where possible (required on mobile, and lets a
  // click open the contact); otherwise a page notification.
  const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification(title, { body, tag, data: { url }, icon: "/icon.svg" });
  else new Notification(title, { body, tag });
};

/**
 * Turns due reminders into system notifications while the app is open (or
 * when it's next opened), once per reminder occurrence on this device, and
 * keeps the app icon badge current. Renders nothing.
 */
export const Notifier: FC = () => {
  const { reminders, contactsById } = useReminders();
  const log = useQuery(notificationLogQuery);
  const { insert } = useEvolu();

  useEffect(() => {
    const count = badgeCount(reminders);
    if ("setAppBadge" in navigator) void (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge());
    if (!supported || Notification.permission !== "granted") return;
    const notified = new Set(log.map((l) => l.key));
    for (const r of pendingNotifications(reminders, notified)) {
      const c = contactsById.get(r.contactId);
      if (!c) continue;
      const key = notificationKey(r);
      insert("_notificationLog", { key: NonEmptyTrimmedString1000.orThrow(key) });
      void show(titleFor(r, c), r.detail ?? [c.title, c.company].filter(Boolean).join(" · "), `/?contact=${c.id}`, key);
    }
  }, [reminders, contactsById, log, insert]);

  return null;
};

/** Asks for notification permission (browsers require a click). */
export const EnableNotifications: FC = () => {
  const [permission, setPermission] = useState(supported ? Notification.permission : "denied");
  if (!supported || permission !== "default") return null;
  return (
    <Card>
      <p className="text-sm">Get notified when it&apos;s time to reconnect, re-check a profile, or follow up.</p>
      <p className="mt-1 text-xs text-slate-500">
        On iPhone, first add this app to your Home Screen. Notifications fire while the app is open or the next time
        you open it; the phone app will add true background reminders.
      </p>
      <div className="mt-3">
        <Button variant="primary" onClick={() => void Notification.requestPermission().then(setPermission)}>
          Turn on notifications
        </Button>
      </div>
    </Card>
  );
};
