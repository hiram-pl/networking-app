import type { Closeness } from "./cadence.ts";

const norm = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|co|company|the)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const sameOrg = (a: string | null | undefined, b: string | null | undefined) => {
  const x = norm(a);
  const y = norm(b);
  return x !== "" && x === y;
};

export interface DreamTarget {
  readonly name: string;
  readonly company: string | null;
  readonly city: string | null;
}

export interface PathContact {
  readonly id: string;
  readonly name: string;
  readonly company: string | null;
  readonly city: string | null;
  readonly currentCloseness: Closeness | null;
  /** Companies they used to work at (e.g. from job-change events). */
  readonly formerCompanies?: ReadonlyArray<string>;
  /** Free text you've recorded about them (context, facts), searched for the target's name. */
  readonly notes?: string;
}

export type PathReason = "mentionsTarget" | "worksThere" | "workedThere" | "sameCity";

export interface WarmPath {
  readonly contactId: string;
  readonly reasons: PathReason[];
  readonly score: number;
}

const REASON_WEIGHT: Record<PathReason, number> = {
  mentionsTarget: 5,
  worksThere: 4,
  workedThere: 2,
  sameCity: 1,
};

/**
 * Who among your contacts could introduce you to a dream contact, strongest
 * first. Fralic: ask the people you already know for the intro. Closer
 * contacts rank higher, since they're likelier to say yes.
 */
export const warmPaths = (
  target: DreamTarget,
  contacts: ReadonlyArray<PathContact>,
): WarmPath[] => {
  const targetName = target.name.trim().toLowerCase();
  const out: WarmPath[] = [];
  for (const c of contacts) {
    const reasons: PathReason[] = [];
    if (targetName.length >= 4 && c.notes?.toLowerCase().includes(targetName)) reasons.push("mentionsTarget");
    if (sameOrg(c.company, target.company)) reasons.push("worksThere");
    else if (c.formerCompanies?.some((f) => sameOrg(f, target.company))) reasons.push("workedThere");
    // Same city alone is weak: only count it for people you're close to.
    if (sameOrg(c.city, target.city) && (c.currentCloseness ?? 0) >= 4) reasons.push("sameCity");
    if (reasons.length === 0) continue;
    const base = reasons.reduce((s, r) => s + REASON_WEIGHT[r], 0);
    out.push({ contactId: c.id, reasons, score: base * (1 + (c.currentCloseness ?? 1) / 5) });
  }
  return out.sort((a, b) => b.score - a.score);
};

export const PATH_REASON_LABELS: Record<PathReason, string> = {
  mentionsTarget: "your notes mention them",
  worksThere: "works at the same company",
  workedThere: "used to work there",
  sameCity: "close contact in the same city",
};

/**
 * A self-contained, forwardable intro request (Fralic's format): tailored
 * subject, who you are, what you want and why, an easy out.
 */
export const forwardableIntroDraft = (args: {
  connectorFirstName: string;
  targetName: string;
  targetCompany: string | null;
  why: string;
  whatIOffer: string | null;
  myOneLiner: string;
}): { subject: string; body: string } => {
  const at = args.targetCompany ? ` (${args.targetCompany})` : "";
  return {
    subject: `Intro to ${args.targetName}${at}?`,
    body: [
      `Hi ${args.connectorFirstName},`,
      ``,
      `Would you be open to introducing me to ${args.targetName}${at}? No worries at all if it's not a fit. I've written a short note below you can forward as-is.`,
      ``,
      `---`,
      `${args.myOneLiner}`,
      ``,
      `I'd love to connect with ${args.targetName} because ${args.why.replace(/\.$/, "")}.`,
      args.whatIOffer ? `In return, I'm happy to ${args.whatIOffer.replace(/\.$/, "")}.` : null,
      `A 20-minute call at their convenience would be great, or happy to just exchange emails.`,
      `---`,
      ``,
      `Thanks so much!`,
    ]
      .filter((l) => l !== null)
      .join("\n"),
  };
};
