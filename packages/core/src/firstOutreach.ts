import type { CadenceContact } from "./cadence.ts";
import { DAY_MS, toMs, type Instant } from "./time.ts";

/**
 * People you have contact info for but have never reached out to. Rather than
 * nag about all of them at once (e.g. after importing a list), suggest a few
 * first messages a week, best prospects first.
 */
export const FIRST_OUTREACH_PER_WEEK = 3;

/** Monday 00:00 local time of the week containing `now`. */
export const startOfWeek = (now: Instant): Date => {
  const d = new Date(toMs(now));
  const day = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
};

export const neverContacted = (c: CadenceContact): boolean => c.lastInteractionAt == null;

/**
 * This week's suggested first messages: never-contacted, not snoozed people,
 * ordered by how close you want to get, then warm paths first, then whoever
 * has waited longest. First outreaches already sent this week count against
 * the weekly number.
 */
export const firstOutreachQueue = (
  contacts: ReadonlyArray<CadenceContact>,
  now: Instant,
  perWeek: number = FIRST_OUTREACH_PER_WEEK,
): CadenceContact[] => {
  const nowMs = toMs(now);
  const weekStart = startOfWeek(now).getTime();
  const doneThisWeek = contacts.filter((c) => c.firstOutreachAt != null && toMs(c.firstOutreachAt) >= weekStart).length;
  const slots = Math.max(0, perWeek - doneThisWeek);
  return contacts
    .filter((c) => neverContacted(c) && !(c.snoozedUntil != null && toMs(c.snoozedUntil) > nowMs))
    .sort(
      (a, b) =>
        (b.desiredCloseness ?? 0) - (a.desiredCloseness ?? 0) ||
        Number(b.warm ?? false) - Number(a.warm ?? false) ||
        toMs(a.createdAt) - toMs(b.createdAt),
    )
    .slice(0, slots);
};

/** No reply after this many days: nudge to follow up once (or record the reply). */
export const AWAITING_REPLY_AFTER_DAYS = 7;
/** ...and stop nudging after this many. */
export const AWAITING_REPLY_STOP_DAYS = 30;

export const daysSince = (at: Instant, now: Instant): number => Math.floor((toMs(now) - toMs(at)) / DAY_MS);

export interface FirstMessageInput {
  readonly name: string;
  readonly company?: string | null;
  readonly introducedBy?: string | null;
  readonly howWeMet?: string | null;
  /** Why you want to connect / what you might do together. */
  readonly reason?: string | null;
  /** Your one-liner ("I'm a student building …"). */
  readonly myOneLiner?: string | null;
  /** Something you can give that matches what they need. */
  readonly give?: { readonly need: string; readonly offer: string } | null;
  /** End with a low-lift ask for a short call (default: only when there's nothing to give). */
  readonly askForCall?: boolean;
}

const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  return /[.!?]$/.test(t) ? t : `${t}.`;
};
const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

/**
 * A short, specific first message that leads with giving (Fralic: be useful
 * before you ask). It's a starting point you edit, never sent automatically.
 */
export const firstMessageDraft = (i: FirstMessageInput): { subject: string; body: string } => {
  const first = i.name.trim().split(/\s+/)[0] ?? i.name;
  const lines: string[] = [`Hi ${first},`, ""];
  const opener = i.introducedBy
    ? `${i.introducedBy.trim()} suggested I reach out.`
    : i.howWeMet
      ? `Following up from ${lowerFirst(i.howWeMet.trim().replace(/[.!?]$/, ""))}.`
      : i.company
        ? `I've been following your work at ${i.company.trim()}.`
        : null;
  const intro = [opener, i.myOneLiner ? sentence(i.myOneLiner) : null].filter(Boolean).join(" ");
  if (intro) lines.push(intro, "");
  if (i.give)
    lines.push(
      `I heard you're ${lowerFirst(i.give.need.trim().replace(/[.!?]$/, ""))}. ${sentence(`I can help with ${lowerFirst(i.give.offer.trim().replace(/[.!?]$/, ""))} if that's useful, no strings attached`)}`,
      "",
    );
  if (i.reason) lines.push(sentence(`I'd love to connect about ${lowerFirst(i.reason.trim().replace(/[.!?]$/, ""))}`), "");
  if (i.askForCall ?? !i.give) lines.push("Would you be open to a 20-minute call sometime in the next few weeks?", "");
  lines.push("Best,");
  const subject = i.introducedBy ? `Intro via ${i.introducedBy.trim()}` : i.give ? "Something that might help" : "Quick hello";
  return { subject, body: lines.join("\n") };
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Hi Noor Haddad," → "Hi Noor,": AI drafts only see a placeholder for the full name. */
export const greetByFirstName = (text: string, fullName: string): string => {
  const first = fullName.trim().split(/\s+/)[0];
  if (!first || first === fullName.trim()) return text;
  return text.replace(new RegExp(`^(\\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\\s+)${escapeRe(fullName.trim())}\\b`, "i"), `$1${first}`);
};
