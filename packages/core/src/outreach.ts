import { daysBetween, DAY_MS, toMs, type Instant } from "./time.ts";

/** Why a touchpoint happened. Tracking this is what makes "give before you ask" checkable. */
export type InteractionPurpose = "ask" | "give" | "catchUp" | "meeting";

export interface OutreachInteraction {
  readonly contactId: string;
  readonly at: Instant;
  readonly initiatedByMe: boolean;
  readonly purpose: InteractionPurpose;
  /** null = no reply yet / not applicable. */
  readonly gotReply: boolean | null;
}

/** Fralic's target: ~80%. 100% means you aren't asking enough; under 10% signals a reputation problem. */
export const RESPONSE_RATE_GOAL = 0.8;
/** Outreach this recent with no reply yet counts as pending, not unanswered. */
export const PENDING_GRACE_DAYS = 7;
/** Minimum sample before judging a rate as too high or too low. */
const MIN_SAMPLE = 10;

export type ResponseRateStatus =
  | "notEnoughData"
  | "reputationRisk"
  | "belowGoal"
  | "onTrack"
  | "notAskingEnough";

export interface ResponseRate {
  /** replied / answered-or-expired outreach; null with no data. */
  readonly rate: number | null;
  readonly replied: number;
  readonly counted: number;
  readonly pending: number;
  readonly goal: number;
  readonly status: ResponseRateStatus;
}

/**
 * Response rate on outreach you initiated. Messages younger than the grace
 * period that haven't been answered yet don't count against you.
 */
export const responseRate = (
  interactions: ReadonlyArray<OutreachInteraction>,
  now: Instant,
  { sinceDays }: { sinceDays?: number } = {},
): ResponseRate => {
  const nowMs = toMs(now);
  let replied = 0;
  let counted = 0;
  let pending = 0;
  for (const i of interactions) {
    if (!i.initiatedByMe) continue;
    const at = toMs(i.at);
    if (sinceDays != null && nowMs - at > sinceDays * DAY_MS) continue;
    if (i.gotReply === true) {
      replied++;
      counted++;
    } else if (nowMs - at < PENDING_GRACE_DAYS * DAY_MS) {
      pending++;
    } else {
      counted++;
    }
  }
  const rate = counted === 0 ? null : replied / counted;
  const status: ResponseRateStatus =
    rate === null || counted < MIN_SAMPLE
      ? "notEnoughData"
      : rate < 0.1
        ? "reputationRisk"
        : rate < RESPONSE_RATE_GOAL
          ? "belowGoal"
          : rate === 1
            ? "notAskingEnough"
            : "onTrack";
  return { rate, replied, counted, pending, goal: RESPONSE_RATE_GOAL, status };
};

export type AskWarning =
  | { readonly type: "coldAsk" }
  | { readonly type: "outOfTouch"; readonly daysSinceLast: number }
  | { readonly type: "askedRecently"; readonly daysSinceAsk: number }
  | { readonly type: "onlyAsks"; readonly consecutiveAsks: number };

export interface AskCheck {
  readonly lastInteractionAt: Date | null;
  readonly daysSinceLast: number | null;
  readonly asksInLastYear: number;
  readonly givesInLastYear: number;
  readonly warnings: ReadonlyArray<AskWarning>;
}

/** An ask within this many days counts as recent. */
export const RECENT_ASK_DAYS = 30;
/** This many asks in a row with no give or catch-up in between triggers a warning. */
export const CONSECUTIVE_ASK_LIMIT = 2;

/**
 * Run before you ask someone for something. Implements Fralic's "check your
 * Sent folder" rule: don't let the only time people hear from you be when you
 * need something.
 */
export const checkBeforeAsk = (
  interactionsWithContact: ReadonlyArray<OutreachInteraction>,
  reconnectIntervalDays: number,
  now: Instant,
): AskCheck => {
  const sorted = [...interactionsWithContact].sort((a, b) => toMs(b.at) - toMs(a.at));
  const last = sorted[0];
  const warnings: AskWarning[] = [];
  const yearAgo = toMs(now) - 365 * DAY_MS;
  const lastYear = sorted.filter((i) => toMs(i.at) >= yearAgo);

  if (!last) {
    warnings.push({ type: "coldAsk" });
  } else {
    const daysSinceLast = daysBetween(last.at, now);
    if (daysSinceLast > reconnectIntervalDays)
      warnings.push({ type: "outOfTouch", daysSinceLast });

    const lastAsk = sorted.find((i) => i.purpose === "ask" && i.initiatedByMe);
    if (lastAsk) {
      const daysSinceAsk = daysBetween(lastAsk.at, now);
      if (daysSinceAsk <= RECENT_ASK_DAYS) warnings.push({ type: "askedRecently", daysSinceAsk });
    }

    let consecutiveAsks = 0;
    for (const i of sorted) {
      if (!i.initiatedByMe) continue;
      if (i.purpose !== "ask") break;
      consecutiveAsks++;
    }
    if (consecutiveAsks >= CONSECUTIVE_ASK_LIMIT)
      warnings.push({ type: "onlyAsks", consecutiveAsks });
  }

  return {
    lastInteractionAt: last ? new Date(toMs(last.at)) : null,
    daysSinceLast: last ? daysBetween(last.at, now) : null,
    asksInLastYear: lastYear.filter((i) => i.initiatedByMe && i.purpose === "ask").length,
    givesInLastYear: lastYear.filter((i) => i.initiatedByMe && i.purpose === "give").length,
    warnings,
  };
};

export const askWarningMessage = (w: AskWarning): string => {
  switch (w.type) {
    case "coldAsk":
      return "You've never been in touch. Be upfront that you're reaching out cold, make the ask specific and low-lift, and give them an easy out.";
    case "outOfTouch":
      return `It's been ${w.daysSinceLast} days since you were last in touch. Consider reconnecting (or offering something) before asking.`;
    case "askedRecently":
      return `You asked them for something ${w.daysSinceAsk} days ago.`;
    case "onlyAsks":
      return `Your last ${w.consecutiveAsks} messages to them were all asks. Give before you ask again.`;
  }
};
