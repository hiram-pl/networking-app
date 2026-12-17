import {
  DEFAULT_DESIRED_CLOSENESS,
  reconnectDue,
  recheckDue,
  type CadenceContact,
  type DueStatus,
} from "./cadence.ts";
import {
  AWAITING_REPLY_AFTER_DAYS,
  AWAITING_REPLY_STOP_DAYS,
  FIRST_OUTREACH_PER_WEEK,
  firstOutreachQueue,
  neverContacted,
  startOfWeek,
} from "./firstOutreach.ts";
import type { OutreachInteraction } from "./outreach.ts";
import { addDays, DAY_MS, toMs, type Instant } from "./time.ts";

export type ReminderKind =
  | "reconnect"
  | "recheck"
  | "birthday"
  | "followUp"
  | "prep"
  | "debrief"
  | "firstReach"
  | "awaitingReply";

export interface Reminder {
  /** Stable key, e.g. for dismissing or de-duplicating notifications. */
  readonly key: string;
  readonly kind: ReminderKind;
  readonly contactId: string;
  readonly status: Exclude<DueStatus, "ok">;
  readonly dueAt: Date;
  /** Negative when past due. */
  readonly dueInDays: number;
  /** Extra context, e.g. a follow-up's description. */
  readonly detail?: string;
}

export interface FollowUp {
  readonly id: string;
  readonly contactId: string;
  readonly dueAt: Instant;
  readonly done: boolean;
  readonly description: string;
}

export interface PlannedMeeting {
  readonly id: string;
  readonly contactId: string;
  readonly at: Instant;
  /** Logged (or cancelled). */
  readonly done: boolean;
}

/** Prep reminders appear this many days before a meeting. */
export const PREP_WINDOW_DAYS = 2;

export interface BirthdayContact {
  readonly id: string;
  /** "MM-DD" or "YYYY-MM-DD". */
  readonly birthday: string | null;
}

const BIRTHDAY_RE = /^(?:\d{4}-)?(\d{2})-(\d{2})$/;

/** Start of the local calendar day containing `instant`. */
const startOfLocalDay = (instant: Instant): Date => {
  const d = new Date(toMs(instant));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * The next occurrence of a birthday on or after today's local date. Feb 29
 * birthdays fall on Feb 28 in non-leap years. Returns null for an unparseable
 * birthday.
 */
export const nextBirthday = (birthday: string, now: Instant): Date | null => {
  const m = BIRTHDAY_RE.exec(birthday);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const today = startOfLocalDay(now);
  const on = (year: number) =>
    month === 2 && day === 29 && !isLeapYear(year)
      ? new Date(year, 1, 28)
      : new Date(year, month - 1, day);
  const thisYear = on(today.getFullYear());
  // Reject impossible dates such as 04-31 (Date would roll them over).
  if (thisYear.getMonth() !== month - 1) return null;
  return thisYear >= today ? thisYear : on(today.getFullYear() + 1);
};

export const BIRTHDAY_WINDOW_DAYS = 7;
/** Follow-ups show this many days before they're due. */
export const FOLLOW_UP_WINDOW_DAYS = 2;
/** A follow-up is overdue this many days after its due date. Fralic: following through fast is top-quartile behavior. */
export const FOLLOW_UP_GRACE_DAYS = 2;
/** Default delay for the follow-up created automatically after a meeting. */
export const POST_MEETING_FOLLOW_UP_HOURS = 24;

export interface BuildRemindersInput {
  readonly contacts: ReadonlyArray<CadenceContact & BirthdayContact>;
  readonly followUps?: ReadonlyArray<FollowUp>;
  readonly meetings?: ReadonlyArray<PlannedMeeting>;
  /** Interactions (any order), for "no reply yet" nudges. */
  readonly outreach?: ReadonlyArray<OutreachInteraction & { readonly id: string }>;
  /** How many first messages to suggest per week (0 turns it off). */
  readonly firstOutreachPerWeek?: number;
  readonly now: Instant;
}

const STATUS_RANK: Record<Reminder["status"], number> = {
  overdue: 0,
  due: 1,
  upcoming: 2,
};

const KIND_RANK: Record<ReminderKind, number> = {
  prep: 0,
  debrief: 1,
  followUp: 2,
  awaitingReply: 3,
  birthday: 4,
  reconnect: 5,
  firstReach: 6,
  recheck: 7,
};

/**
 * Everything that needs your attention, most urgent first: open follow-ups,
 * birthdays this week, and reconnects and profile re-checks paced by each
 * contact's desired closeness.
 */
export const buildReminders = ({
  contacts,
  followUps = [],
  meetings = [],
  outreach = [],
  firstOutreachPerWeek = FIRST_OUTREACH_PER_WEEK,
  now,
}: BuildRemindersInput): Reminder[] => {
  const nowMs = toMs(now);
  const reminders: Reminder[] = [];
  const closenessById = new Map<string, number>();

  for (const c of contacts) {
    closenessById.set(c.id, c.desiredCloseness ?? DEFAULT_DESIRED_CLOSENESS);
    const snoozed = c.snoozedUntil != null && toMs(c.snoozedUntil) > nowMs;

    // Never contacted: no "reconnect" or re-check; the first-outreach queue handles them.
    if (!snoozed && !neverContacted(c)) {
      const reconnect = reconnectDue(c, now);
      if (reconnect.status !== "ok")
        reminders.push({
          key: `reconnect:${c.id}`,
          kind: "reconnect",
          contactId: c.id,
          status: reconnect.status,
          dueAt: reconnect.dueAt,
          dueInDays: reconnect.dueInDays,
        });

      const recheck = recheckDue(c, now);
      if (recheck.status !== "ok")
        reminders.push({
          key: `recheck:${c.id}`,
          kind: "recheck",
          contactId: c.id,
          status: recheck.status,
          dueAt: recheck.dueAt,
          dueInDays: recheck.dueInDays,
        });
    }

    if (c.birthday) {
      const next = nextBirthday(c.birthday, now);
      if (next) {
        const inDays = Math.round((next.getTime() - startOfLocalDay(now).getTime()) / DAY_MS);
        if (inDays <= BIRTHDAY_WINDOW_DAYS)
          reminders.push({
            key: `birthday:${c.id}:${next.getFullYear()}`,
            kind: "birthday",
            contactId: c.id,
            status: inDays === 0 ? "due" : "upcoming",
            dueAt: next,
            dueInDays: inDays,
          });
      }
    }
  }

  const weekStart = startOfWeek(now);
  for (const c of firstOutreachQueue(contacts, now, firstOutreachPerWeek))
    reminders.push({
      // Keyed by week, so it notifies at most once a week per person.
      key: `firstReach:${c.id}:${weekStart.toISOString().slice(0, 10)}`,
      kind: "firstReach",
      contactId: c.id,
      status: "due",
      dueAt: weekStart,
      dueInDays: 0,
    });

  // Your latest outreach to someone, unanswered for a week: follow up once, or record the reply.
  const latest = new Map<string, OutreachInteraction & { id: string }>();
  for (const i of outreach) {
    const prev = latest.get(i.contactId);
    if (!prev || toMs(i.at) > toMs(prev.at)) latest.set(i.contactId, i);
  }
  for (const i of latest.values()) {
    if (!i.initiatedByMe || i.gotReply != null || i.purpose === "meeting") continue;
    const age = (nowMs - toMs(i.at)) / DAY_MS;
    if (age < AWAITING_REPLY_AFTER_DAYS || age > AWAITING_REPLY_STOP_DAYS) continue;
    reminders.push({
      key: `awaitingReply:${i.id}`,
      kind: "awaitingReply",
      contactId: i.contactId,
      status: "due",
      dueAt: addDays(i.at, AWAITING_REPLY_AFTER_DAYS),
      dueInDays: -Math.floor(age - AWAITING_REPLY_AFTER_DAYS),
    });
  }

  for (const f of followUps) {
    if (f.done) continue;
    const dueMs = toMs(f.dueAt);
    const dueInDays = Math.floor((dueMs - nowMs) / DAY_MS);
    if (dueInDays > FOLLOW_UP_WINDOW_DAYS) continue;
    const status: Reminder["status"] =
      dueMs > nowMs
        ? "upcoming"
        : nowMs - dueMs > FOLLOW_UP_GRACE_DAYS * DAY_MS
          ? "overdue"
          : "due";
    reminders.push({
      key: `followUp:${f.id}`,
      kind: "followUp",
      contactId: f.contactId,
      status,
      dueAt: new Date(dueMs),
      dueInDays,
      detail: f.description,
    });
  }

  for (const m of meetings) {
    if (m.done) continue;
    const atMs = toMs(m.at);
    if (atMs > nowMs) {
      // Before the meeting: prep (read the dossier, set a goal).
      const dueInDays = Math.round((startOfLocalDay(atMs).getTime() - startOfLocalDay(now).getTime()) / DAY_MS);
      if (dueInDays > PREP_WINDOW_DAYS) continue;
      reminders.push({
        key: `prep:${m.id}`,
        kind: "prep",
        contactId: m.contactId,
        status: dueInDays === 0 ? "due" : "upcoming",
        dueAt: new Date(atMs),
        dueInDays,
      });
    } else {
      // After it: log how it went (which also creates the follow-up).
      reminders.push({
        key: `debrief:${m.id}`,
        kind: "debrief",
        contactId: m.contactId,
        status: nowMs - atMs > FOLLOW_UP_GRACE_DAYS * DAY_MS ? "overdue" : "due",
        dueAt: new Date(atMs),
        dueInDays: -Math.floor((nowMs - atMs) / DAY_MS),
      });
    }
  }

  return reminders.sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      (closenessById.get(b.contactId) ?? 0) - (closenessById.get(a.contactId) ?? 0) ||
      a.dueAt.getTime() - b.dueAt.getTime(),
  );
};
