import { DateIso, sqliteTrue } from "@evolu/common";
import { addDays, buildReminders, responseRate, type Reminder } from "@networking-app/core";
import type { FC } from "react";
import {
  contactsQuery,
  followUpsQuery,
  interactionsQuery,
  nowIso,
  useEvolu,
  useQueries,
  type ContactRow,
  type FollowUpRow,
} from "../db.ts";
import { formatDays, lastInteractionByContact, toCadenceContact, toOutreach } from "../model.ts";
import { Button, Card, Muted } from "./ui.tsx";

const KIND_LABEL: Record<Reminder["kind"], string> = {
  reconnect: "Reconnect",
  recheck: "Re-check profile",
  birthday: "Birthday",
  followUp: "Follow up",
};

const STATUS_STYLE: Record<Reminder["status"], string> = {
  overdue: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  due: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  upcoming: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

export const Reminders: FC = () => {
  const [contacts, interactions, followUps] = useQueries([
    contactsQuery,
    interactionsQuery,
    followUpsQuery,
  ]);
  const now = new Date();
  const last = lastInteractionByContact(interactions);
  const byId = new Map<string, ContactRow>(contacts.map((c) => [c.id, c]));
  const followUpByKey = new Map(followUps.map((f) => [`followUp:${f.id}`, f.id]));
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
  });
  const rate = responseRate(interactions.map(toOutreach), now, { sinceDays: 365 });

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium">Response rate (12 months)</h2>
          <span className="text-xs text-slate-500">goal {Math.round(rate.goal * 100)}%</span>
        </div>
        <p className="mt-1 text-2xl font-semibold tabular-nums">
          {rate.rate == null ? "—" : `${Math.round(rate.rate * 100)}%`}
        </p>
        <p className="text-xs text-slate-500">
          {rate.replied} replied of {rate.counted} · {rate.pending} pending ·{" "}
          {
            {
              notEnoughData: "not enough data yet",
              reputationRisk: "very low: rethink how you ask",
              belowGoal: "below goal: make asks shorter and more relevant to them",
              onTrack: "on track",
              notAskingEnough: "100%: you may not be asking enough",
            }[rate.status]
          }
        </p>
      </Card>

      {reminders.length === 0 ? (
        <Muted>Nothing due. Nice.</Muted>
      ) : (
        reminders.map((r) => {
          const c = byId.get(r.contactId);
          return c ? (
            <ReminderRow key={r.key} reminder={r} contact={c} followUpId={followUpByKey.get(r.key)} />
          ) : null;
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
  const logCatchUp = () =>
    insert("interaction", {
      contactId: c.id,
      at: nowIso(),
      purpose: "catchUp",
      initiatedByMe: sqliteTrue,
      gotReply: null,
    });
  const snooze = () =>
    update("contact", { id: c.id, snoozedUntil: DateIso.orThrow(addDays(new Date(), 7).toISOString()) });

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>
            {KIND_LABEL[r.kind]} · {formatDays(r.dueInDays)}
          </span>
          <h3 className="mt-1.5 font-medium">{c.name}</h3>
          {r.detail && <p className="text-sm text-slate-600 dark:text-slate-400">{r.detail}</p>}
        </div>
      </div>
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
              Checked: no changes
            </Button>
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
        {r.kind !== "followUp" && r.kind !== "birthday" && <Button onClick={snooze}>Snooze 7 days</Button>}
      </div>
    </Card>
  );
};
