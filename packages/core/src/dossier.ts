import type { InteractionPurpose } from "./outreach.ts";
import type { ProfileChangeKind } from "./profile.ts";
import { daysBetween, toMs, type Instant } from "./time.ts";

export interface DossierInput {
  readonly now: Instant;
  readonly contact: {
    readonly name: string;
    readonly title: string | null;
    readonly company: string | null;
    readonly city: string | null;
    readonly howWeMet: string | null;
    readonly introducedBy: string | null;
    readonly relationshipContext: string | null;
    readonly linkedinUrl: string | null;
    readonly websiteUrl: string | null;
  };
  readonly meeting: {
    readonly at: Instant;
    readonly goal: string | null;
    readonly reason: string | null;
  } | null;
  readonly facts: ReadonlyArray<{ readonly text: string; readonly isPrivate: boolean }>;
  readonly interactions: ReadonlyArray<{
    readonly at: Instant;
    readonly purpose: InteractionPurpose;
    readonly notes: string | null;
  }>;
  readonly profileEvents: ReadonlyArray<{
    readonly at: Instant;
    readonly kind: ProfileChangeKind;
    readonly from: string | null;
    readonly to: string | null;
  }>;
  readonly openFollowUps: ReadonlyArray<{ readonly description: string }>;
  readonly needs: ReadonlyArray<{ readonly text: string }>;
  /** Your offers that match their needs. */
  readonly canOffer: ReadonlyArray<{ readonly offer: string; readonly forNeed: string }>;
  /** Research notes you or the AI added (milestones, expertise, recent news). */
  readonly research: string | null;
}

export interface DossierSection {
  readonly title: string;
  readonly items: ReadonlyArray<string>;
  /** Sections that must not be mentioned in conversation. */
  readonly private?: boolean;
}

export interface Dossier {
  readonly headline: string;
  readonly sections: ReadonlyArray<DossierSection>;
}

const ago = (now: Instant, at: Instant) => {
  const d = daysBetween(at, now);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : d < 730 ? `${Math.round(d / 30)} months ago` : `${Math.round(d / 365)} years ago`;
};

const CHANGE_LABEL: Record<ProfileChangeKind, string> = {
  jobChange: "Joined",
  titleChange: "New role:",
  cityChange: "Moved to",
};

/**
 * A one-screen brief to read before a meeting (Fralic's "mini dossier"): who
 * they are, how you know them, what's happened since you last spoke, what they
 * care about, what you can give, and what you want from this conversation.
 * Built entirely from your local data; AI research can fill in `research`.
 */
export const buildDossier = (d: DossierInput): Dossier => {
  const c = d.contact;
  const role = [c.title, c.company].filter(Boolean).join(" at ");
  const headline = [c.name, role || null, c.city].filter(Boolean).join(" · ");
  const sections: DossierSection[] = [];
  const push = (title: string, items: ReadonlyArray<string | null | false | undefined>, isPrivate = false) => {
    const clean = items.filter((i): i is string => typeof i === "string" && i.trim() !== "");
    if (clean.length) sections.push(isPrivate ? { title, items: clean, private: true } : { title, items: clean });
  };

  push("This meeting", [
    d.meeting && `When: ${new Date(toMs(d.meeting.at)).toLocaleString()}`,
    d.meeting?.reason && `Why we're meeting: ${d.meeting.reason}`,
    d.meeting?.goal ? `What I want from it: ${d.meeting.goal}` : d.meeting && "What I want from it: (set a goal before you go)",
  ]);

  push("How we know each other", [
    c.introducedBy && `Introduced by ${c.introducedBy}`,
    c.howWeMet && `Met: ${c.howWeMet}`,
    c.relationshipContext,
  ]);

  push("Career & recent changes", [
    ...d.profileEvents
      .slice()
      .sort((a, b) => toMs(b.at) - toMs(a.at))
      .map((e) => `${CHANGE_LABEL[e.kind]} ${e.to ?? "(unknown)"}${e.from ? ` (was ${e.from})` : ""}, noticed ${ago(d.now, e.at)}`),
  ]);

  push("Research", d.research ? d.research.split("\n") : []);

  const recent = d.interactions.slice().sort((a, b) => toMs(b.at) - toMs(a.at)).slice(0, 3);
  push(
    "Last conversations",
    recent.map((i) => `${ago(d.now, i.at)} (${i.purpose})${i.notes ? `: ${i.notes}` : ""}`),
  );

  push("What they care about (safe to mention)", d.facts.filter((f) => !f.isPrivate).map((f) => f.text));
  push("What they need", d.needs.map((n) => n.text));
  push("What I can offer", d.canOffer.map((o) => `${o.offer} → for: ${o.forNeed}`));
  push("Promises I still owe them", d.openFollowUps.map((f) => f.description));
  push("Private context (don't bring up)", d.facts.filter((f) => f.isPrivate).map((f) => f.text), true);

  push("Reminders", [
    "Listen more than you talk; ask follow-ups about what they just said.",
    "Ask: “Is there anything I can help with?”",
    "Note what you promise and follow through within 24 hours.",
    "End on the tone you want at your next meeting.",
  ]);

  return { headline, sections };
};

/** Plain text for copying into notes or email. Private sections are omitted unless asked. */
export const dossierToText = (d: Dossier, { includePrivate = false } = {}): string =>
  [
    d.headline,
    "",
    ...d.sections
      .filter((s) => includePrivate || !s.private)
      .flatMap((s) => [s.title.toUpperCase(), ...s.items.map((i) => `• ${i}`), ""]),
  ]
    .join("\n")
    .trimEnd();
