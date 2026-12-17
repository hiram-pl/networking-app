/**
 * Privacy helpers for anything sent to a cloud model.
 *
 * - `scrub` removes contact details (emails, phone numbers) outright.
 * - `pseudonymize` replaces people's names with stable placeholders ([P1], [P2]…)
 *   so the cloud model can reason about *who* without learning names;
 *   `restore` maps placeholders in its answer back to names on-device.
 */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Phone-like: 7+ digits with optional separators / leading +.
const PHONE_RE = /(?<![\w-])\+?\d[\d\s().-]{6,}\d(?![\w-])/g;

export const scrub = (text: string): string =>
  text.replace(EMAIL_RE, "[email]").replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 7 ? "[phone]" : m));

export interface Person {
  readonly id: string;
  readonly name: string;
  /** Their company: replaced by an [C1]-style placeholder too, since it can identify them. */
  readonly company?: string | null;
}

export interface Pseudonyms {
  /** placeholder → person */
  readonly byToken: ReadonlyMap<string, Person>;
  /** person id → placeholder */
  readonly byId: ReadonlyMap<string, string>;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Assign placeholders to people ([P1]…) and their companies ([C1]…) in a fixed order. */
export const createPseudonyms = (people: ReadonlyArray<Person>): Pseudonyms => {
  const byToken = new Map<string, Person>();
  const byId = new Map<string, string>();
  people.forEach((p, i) => {
    const token = `[P${i + 1}]`;
    byToken.set(token, p);
    byId.set(p.id, token);
  });
  const orgs = new Map<string, string>();
  for (const p of people) {
    const name = p.company?.trim();
    if (name && name.length >= 2 && !orgs.has(name.toLowerCase())) orgs.set(name.toLowerCase(), name);
  }
  [...orgs.values()].forEach((name, i) => {
    const token = `[C${i + 1}]`;
    byToken.set(token, { id: `org:${name}`, name });
    byId.set(`org:${name}`, token);
  });
  return { byToken, byId };
};

const ORG_SUFFIX =
  /[\s,]+(inc\.?|llc|ltd\.?|corp\.?|corporation|co\.?|company|labs?|technologies|tech|group|gmbh|ag|sa|plc|hq|ventures|capital|partners|studios?|systems|software|ai)$/i;

/** "Northwind Labs, Inc." → ["Northwind Labs, Inc.", "Northwind Labs", "Northwind"] */
const orgVariants = (name: string): string[] => {
  const out = [name];
  let cur = name;
  for (let i = 0; i < 3; i++) {
    const next = cur.replace(ORG_SUFFIX, "").trim();
    if (next === cur || next.length < 4) break;
    out.push(next);
    cur = next;
  }
  return out;
};

/**
 * Replace each person's full name, and their first name when it is
 * unambiguous among the people given, with their placeholder. Longest names
 * are replaced first so "Ada Lovelace" wins over "Ada".
 */
export const pseudonymize = (text: string, ps: Pseudonyms): string => {
  const firstNameCounts = new Map<string, number>();
  for (const [token, p] of ps.byToken) {
    if (token.startsWith("[C")) continue;
    const first = p.name.trim().split(/\s+/)[0]?.toLowerCase();
    if (first) firstNameCounts.set(first, (firstNameCounts.get(first) ?? 0) + 1);
  }
  const replacements: Array<[string, string]> = [];
  for (const [token, p] of ps.byToken) {
    if (token.startsWith("[C")) {
      for (const v of orgVariants(p.name.trim())) replacements.push([v, token]);
      continue;
    }
    const full = p.name.trim();
    if (full.length >= 2) replacements.push([full, token]);
    const parts = full.split(/\s+/);
    const first = parts[0];
    if (parts.length > 1 && first && first.length >= 3 && firstNameCounts.get(first.toLowerCase()) === 1)
      replacements.push([first, token]);
  }
  replacements.sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [name, token] of replacements)
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, "giu"), token);
  return scrub(out);
};

/** Put names back into a cloud answer. Unknown placeholders are left as-is. */
export const restore = (text: string, ps: Pseudonyms): string =>
  text.replace(/\[[PC](\d+)\]/g, (m) => ps.byToken.get(m)?.name ?? m);

/** People ([P#] placeholders) mentioned in a cloud answer, as contact ids. */
export const mentionedIds = (text: string, ps: Pseudonyms): string[] => {
  const ids = new Set<string>();
  for (const m of text.matchAll(/\[P\d+\]/g)) {
    const p = ps.byToken.get(m[0]);
    if (p) ids.add(p.id);
  }
  return [...ids];
};
