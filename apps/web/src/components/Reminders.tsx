import { DateIso, sqliteTrue } from "@evolu/common";
import { addDays, responseRate, type Reminder } from "@networking-app/core";
import type { FC } from "react";
import {
  followUpsQuery,
  interactionsQuery,
  nowIso,
  profileEventsQuery,
  useEvolu,
  useQueries,
  type ContactRow,
  type FollowUpRow,
} from "../db.ts";
import { useReminders } from "../hooks.ts";
import { formatDays, toOutreach } from "../model.ts";
import { useNav } from "../nav.tsx";
import { ProfileEventCard } from "./ContactDetail.tsx";
import { EnableNotifications } from "./Notifier.tsx";
import { Button, Card, Muted } from "./ui.tsx";

const KIND_LABEL: Record<Reminder["kind"], string> = {
  reconnect: "Reconnect",
  recheck: "Re-check profile",
  birthday: "Birthday",
  followUp: "Follow up",
  prep: "Meeting prep",
  debrief: "How did it go?",
};

const STATUS_STYLE: Record<Reminder["status"], string> = {
  overdue: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  due: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  upcoming: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const RATE_NOTE = {
  notEnoughData: "not enough data yet",
  reputationRisk: "very low: rethink how you ask",
  belowGoal: "below goal: make asks shorter and more relevant to them",
  onTrack: "on track",
  notAskingEnough: "100%: you may not be asking enough",
} as const;

export const Reminders: FC = () => {
  const [interactions, followUps, events] = useQueries([interactionsQuery, followUpsQuery, profileEventsQuery]);
  const { reminders, contactsById, now } = useReminders();
  const rate = responseRate(interactions.map(toOutreach), now, { sinceDays: 365 });
  const followUpByKey = new Map(followUps.map((f) => [`followUp:${f.id}`, f.id]));
  const openEvents = events.filter((e) => e.handled !== sqliteTrue);

  return (
    <div className="space-y-3">
      <EnableNotifications />
      <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium">Response rate (12 months)</h2>
          <span className="text-xs text-slate-500">goal {Math.round(rate.goal * 100)}%</span>
        </div>
        <p className="mt-1 text-2xl font-semibold tabular-nums">
          {rate.rate == null ? "—" : `${Math.round(rate.rate * 100)}%`}
        </p>
        <p className="text-xs text-slate-500">
          {rate.replied} replied of {rate.counted} · {rate.pending} pending · {RATE_NOTE[rate.status]}
        </p>
      </Card>

      {openEvents.map((e) => {
        const c = contactsById.get(e.contactId);
        return c ? <ProfileEventCard key={e.id} event={e} contact={c} /> : null;
      })}

      {reminders.length === 0 && openEvents.length === 0 ? (
        <Muted>Nothing due. A good day to send someone something useful, with no ask.</Muted>
      ) : (
        reminders.map((r) => {
          const c = contactsById.get(r.contactId);
          return c ? <ReminderRow key={r.key} reminder={r} contact={c} followUpId={followUpByKey.get(r.key)} /> : null;
        })
      )}
    </div>
  );
};

const ReminderRow: FC<{
  reminder: Reminder;
  contact: ContactRow;
  followUpId: FollowUpRow["id"] | undefined;
}> = ({ reminder: r, contact: c, followUpId }) => {
  const { insert, update } = useEvolu();
  const { openContact, openDossier } = useNav();
  const logCatchUp = () =>
    insert("interaction", { contactId: c.id, at: nowIso(), purpose: "catchUp", initiatedByMe: sqliteTrue, gotReply: null });
  const snooze = () =>
    update("contact", { id: c.id, snoozedUntil: DateIso.orThrow(addDays(new Date(), 7).toISOString()) });

  return (
    <Card>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>
        {KIND_LABEL[r.kind]} ·{" "}
        {r.kind === "prep" || r.kind === "debrief"
          ? r.dueAt.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
          : formatDays(r.dueInDays)}
      </span>
      <button className="mt-1.5 block text-left" onClick={() => openContact(c.id)}>
        <h3 className="font-medium hover:underline">{c.name}</h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {r.detail ?? ([c.title, c.company].filter(Boolean).join(" · ") || "")}
        </p>
      </button>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {r.kind === "reconnect" && (
          <Button variant="primary" onClick={logCatchUp}>
            Reached out
          </Button>
        )}
        {r.kind === "recheck" && (
          <>
            {c.linkedinUrl && (
              <a
                href={c.linkedinUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-sky-700 ring-1 ring-slate-300 dark:text-sky-400 dark:ring-slate-700"
              >
                Open LinkedIn
              </a>
            )}
            <Button variant="primary" onClick={() => update("contact", { id: c.id, lastRecheckAt: nowIso() })}>
              No changes
            </Button>
            <Button onClick={() => openContact(c.id)}>Something changed…</Button>
          </>
        )}
        {r.kind === "birthday" && (
          <Button variant="primary" onClick={logCatchUp}>
            Sent wishes
          </Button>
        )}
        {r.kind === "followUp" && followUpId && (
          <Button variant="primary" onClick={() => update("followUp", { id: followUpId, done: sqliteTrue })}>
            Done
          </Button>
        )}
        {r.kind === "prep" && (
          <Button variant="primary" onClick={() => openDossier(c.id, r.key.slice("prep:".length))}>
            Open dossier
          </Button>
        )}
        {r.kind === "debrief" && (
          <Button variant="primary" onClick={() => openContact(c.id)}>
            Log how it went
          </Button>
        )}
        {(r.kind === "reconnect" || r.kind === "recheck") && <Button onClick={snooze}>Snooze 7 days</Button>}
      </div>
    </Card>
  );
};
