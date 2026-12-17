import { addDays, daysBetween, latest, toMs, type Instant } from "./time.ts";

/**
 * 1 = acquaintance, 5 = inner circle. Used both for how close you are now
 * (`currentCloseness`) and how close you want to get (`desiredCloseness`).
 */
export type Closeness = 1 | 2 | 3 | 4 | 5;

export const CLOSENESS_LABELS: Record<Closeness, string> = {
  1: "Acquaintance",
  2: "Loose tie",
  3: "Warm",
  4: "Close",
  5: "Inner circle",
};

/** Base reconnect interval in days by desired closeness. */
export const BASE_RECONNECT_DAYS: Record<Closeness, number> = {
  5: 21,
  4: 45,
  3: 90,
  2: 180,
  1: 365,
};

/**
 * Base LinkedIn/profile re-check interval in days by desired closeness. Longer
 * than reconnecting: it keeps your notes current (new job, new city) so you can
 * congratulate people and don't sound out of date.
 */
export const BASE_RECHECK_DAYS: Record<Closeness, number> = {
  5: 30,
  4: 60,
  3: 120,
  2: 240,
  1: 540,
};

/** Used when a contact has no desired closeness yet. */
export const DEFAULT_DESIRED_CLOSENESS: Closeness = 2;

/** Each step you are short of your desired closeness shortens the interval by this much... */
const GAP_STEP = 0.15;
/** ...but never below this fraction of the base interval. */
const MIN_GAP_FACTOR = 0.5;

export interface CadenceContact {
  readonly id: string;
  readonly createdAt: Instant;
  readonly currentCloseness: Closeness | null;
  readonly desiredCloseness: Closeness | null;
  /** Per-contact override of the computed reconnect interval, in days. */
  readonly reconnectEveryDays?: number | null;
  /** Per-contact override of the computed re-check interval, in days. */
  readonly recheckEveryDays?: number | null;
  readonly lastInteractionAt: Instant | null;
  readonly lastRecheckAt: Instant | null;
  /** Snoozed reminders are hidden until this moment. */
  readonly snoozedUntil?: Instant | null;
  /** When you first reached out, if your first interaction was your own outreach. */
  readonly firstOutreachAt?: Instant | null;
  /** There's a warm way in: someone introduced you, or you've met. */
  readonly warm?: boolean;
}

/**
 * Shortening factor for the gap between where a relationship is and where you
 * want it: wanting to get closer means reaching out more often.
 */
export const closenessGapFactor = (
  current: Closeness | null,
  desired: Closeness | null,
): number => {
  const want = desired ?? DEFAULT_DESIRED_CLOSENESS;
  const have = current ?? 1;
  const gap = Math.max(0, want - have);
  return Math.max(MIN_GAP_FACTOR, 1 - GAP_STEP * gap);
};

export const reconnectIntervalDays = (c: CadenceContact): number => {
  if (c.reconnectEveryDays != null && c.reconnectEveryDays > 0)
    return c.reconnectEveryDays;
  const base = BASE_RECONNECT_DAYS[c.desiredCloseness ?? DEFAULT_DESIRED_CLOSENESS];
  return Math.round(base * closenessGapFactor(c.currentCloseness, c.desiredCloseness));
};

export const recheckIntervalDays = (c: CadenceContact): number => {
  if (c.recheckEveryDays != null && c.recheckEveryDays > 0) return c.recheckEveryDays;
  const base = BASE_RECHECK_DAYS[c.desiredCloseness ?? DEFAULT_DESIRED_CLOSENESS];
  return Math.round(base * closenessGapFactor(c.currentCloseness, c.desiredCloseness));
};

export type DueStatus = "ok" | "upcoming" | "due" | "overdue";

/** Days before the due date at which a reminder shows as upcoming. */
export const UPCOMING_WINDOW_DAYS = 7;
/** A reminder is overdue once this many intervals have passed. */
export const OVERDUE_MULTIPLIER = 1.5;

export interface DueInfo {
  readonly status: DueStatus;
  readonly intervalDays: number;
  /** Days since the anchor (last contact, last re-check, or when added). */
  readonly daysSince: number;
  /** Negative when past due. */
  readonly dueInDays: number;
  readonly dueAt: Date;
}

export const dueInfo = (
  anchor: Instant,
  intervalDays: number,
  now: Instant,
): DueInfo => {
  const daysSince = daysBetween(anchor, now);
  const dueInDays = intervalDays - daysSince;
  const status: DueStatus =
    daysSince >= intervalDays * OVERDUE_MULTIPLIER
      ? "overdue"
      : daysSince >= intervalDays
        ? "due"
        : dueInDays <= Math.min(UPCOMING_WINDOW_DAYS, Math.ceil(intervalDays / 4))
          ? "upcoming"
          : "ok";
  return { status, intervalDays, daysSince, dueInDays, dueAt: addDays(anchor, intervalDays) };
};

/** When to reconnect: measured from the last interaction, or from when you added them. */
export const reconnectDue = (c: CadenceContact, now: Instant): DueInfo =>
  dueInfo(c.lastInteractionAt ?? c.createdAt, reconnectIntervalDays(c), now);

/**
 * When to re-check their profile: measured from the last re-check or the last
 * interaction, whichever is later, since a real conversation also tells you
 * what they're up to.
 */
export const recheckDue = (c: CadenceContact, now: Instant): DueInfo =>
  dueInfo(
    latest(c.lastRecheckAt, c.lastInteractionAt) ?? toMs(c.createdAt),
    recheckIntervalDays(c),
    now,
  );
