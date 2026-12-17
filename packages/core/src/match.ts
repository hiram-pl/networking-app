/**
 * Lightweight, local keyword matching. It runs on any device with no AI, and is
 * good enough to surface obvious matches ("help with fundraising" ↔ "raising a
 * seed round" needs a tag or AI; "intro to designers" ↔ "hiring a designer"
 * works). The AI layer can re-rank these later.
 */

const STOPWORDS = new Set(
  `a an and are as at be but by can for from get has have help i in into is it its me my need needs of on or our
  so some that the their them they this to up us want wants was we with would you your looking someone anyone
  about any more new good great intro intros introduction introductions`.split(/\s+/),
);

/** Very small stemmer: enough to match plurals and -ing/-ed forms of the same word. */
const stem = (w: string): string => {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("ers")) return w.slice(0, -1);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
};

export const keywords = (text: string): Set<string> => {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9+#]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    out.add(stem(raw));
  }
  return out;
};

/** Tags are comma-separated, compared case-insensitively as whole phrases. */
export const parseTags = (tags: string | null | undefined): Set<string> =>
  new Set(
    (tags ?? "")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  );

export interface Matchable {
  readonly text: string;
  readonly tags?: string | null;
}

export interface MatchScore {
  readonly score: number;
  readonly sharedTags: string[];
  readonly sharedKeywords: string[];
}

export const scoreMatch = (a: Matchable, b: Matchable): MatchScore => {
  const ta = parseTags(a.tags);
  const tb = parseTags(b.tags);
  const ka = new Set([...keywords(a.text), ...[...ta].flatMap((t) => [...keywords(t)])]);
  const kb = new Set([...keywords(b.text), ...[...tb].flatMap((t) => [...keywords(t)])]);
  const sharedTags = [...ta].filter((t) => tb.has(t));
  const sharedKeywords = [...ka].filter((k) => kb.has(k));
  return { score: sharedTags.length * 2 + sharedKeywords.length, sharedTags, sharedKeywords };
};

/** A match needs a shared tag, or two shared keywords, or one rare-ish (long) keyword. */
export const isMatch = (m: MatchScore): boolean =>
  m.sharedTags.length > 0 || m.sharedKeywords.length >= 2 || m.sharedKeywords.some((k) => k.length >= 7);

export interface Offer extends Matchable {
  readonly id: string;
}

export interface Need extends Matchable {
  readonly id: string;
  readonly contactId: string;
}

export interface GiveMatch {
  readonly offer: Offer;
  readonly need: Need;
  readonly match: MatchScore;
}

/** Your offers matched to contacts' open needs, strongest first. */
export const matchOffersToNeeds = (
  offers: ReadonlyArray<Offer>,
  needs: ReadonlyArray<Need>,
): GiveMatch[] => {
  const out: GiveMatch[] = [];
  for (const need of needs)
    for (const offer of offers) {
      const match = scoreMatch(offer, need);
      if (isMatch(match)) out.push({ offer, need, match });
    }
  return out.sort((x, y) => y.match.score - x.match.score);
};
