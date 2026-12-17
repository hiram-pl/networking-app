import { firstNameOf } from "./profile.ts";
import { isMatch, keywords, parseTags, scoreMatch } from "./match.ts";

/**
 * Introductions you could make: one contact's open need matched against
 * another's expertise, title and the advice they've given. Intros are double
 * opt-in: ask each person before connecting them.
 */

export interface IntroPerson {
  readonly id: string;
  readonly name: string;
  readonly title?: string | null;
  readonly company?: string | null;
  /** Comma-separated expertise tags. */
  readonly expertise?: string | null;
  /** Topics they've given advice on. */
  readonly adviceTopics?: ReadonlyArray<string>;
  readonly currentCloseness?: number | null;
}

export interface IntroNeed {
  readonly contactId: string;
  readonly text: string;
  readonly tags?: string | null;
}

export interface IntroSuggestion {
  /** Who needs help. */
  readonly neederId: string;
  /** Who could help. */
  readonly helperId: string;
  readonly need: string;
  /** What the helper knows that's relevant, e.g. "design, hiring". */
  readonly topic: string;
  readonly score: number;
}

export const pairKey = (a: string, b: string): string => [a, b].sort().join("|");

export const suggestIntros = (input: {
  people: ReadonlyArray<IntroPerson>;
  needs: ReadonlyArray<IntroNeed>;
  /** Pairs already introduced, in progress, or dismissed (see pairKey). */
  exclude?: ReadonlySet<string>;
  limit?: number;
}): IntroSuggestion[] => {
  const { people, needs, exclude = new Set(), limit = 10 } = input;
  const best = new Map<string, IntroSuggestion>();
  for (const need of needs) {
    for (const helper of people) {
      if (helper.id === need.contactId) continue;
      const key = pairKey(need.contactId, helper.id);
      if (exclude.has(key)) continue;
      const profile = {
        text: [helper.title, ...(helper.adviceTopics ?? [])].filter(Boolean).join(" "),
        tags: [helper.expertise, ...(helper.adviceTopics ?? [])].filter(Boolean).join(", "),
      };
      const m = scoreMatch(need, profile);
      // A helper's expertise tag named in the need ("Learning Rust" ↔ "rust") counts on its own.
      const needWords = new Set([...keywords(need.text), ...[...parseTags(need.tags)].flatMap((t) => [...keywords(t)])]);
      const tagHits = [...parseTags(profile.tags)].filter((t) => {
        const k = [...keywords(t)];
        return k.length > 0 && k.every((w) => needWords.has(w)) && !m.sharedTags.includes(t);
      });
      if (!isMatch(m) && tagHits.length === 0) continue;
      const needer = people.find((p) => p.id === need.contactId);
      // Intros between people you know well land better.
      const warmth = ((needer?.currentCloseness ?? 1) + (helper.currentCloseness ?? 1)) / 10;
      const score = (m.score + tagHits.length * 2) * (1 + warmth);
      const tags = [...m.sharedTags, ...tagHits];
      const topic = tags.length ? tags.join(", ") : m.sharedKeywords.join(", ");
      const prev = best.get(key);
      if (!prev || score > prev.score) best.set(key, { neederId: need.contactId, helperId: helper.id, need: need.text, topic, score });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
};

const describe = (p: IntroPerson) => {
  const role = [p.title, p.company].filter(Boolean).join(" at ");
  return role ? `${p.name} (${role})` : p.name;
};
const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);
const clause = (s: string) => lowerFirst(s.trim().replace(/[.!?]$/, ""));

export interface IntroDrafts {
  /** Opt-in request to the person who needs help. */
  readonly toNeeder: { subject: string; body: string };
  /** Opt-in request to the person who could help (ask them first: it's their time). */
  readonly toHelper: { subject: string; body: string };
  /** The intro itself, once both said yes. */
  readonly intro: { subject: string; body: string };
}

export const introDrafts = (needer: IntroPerson, helper: IntroPerson, need: string, topic: string): IntroDrafts => {
  const n = firstNameOf(needer.name);
  const h = firstNameOf(helper.name);
  const knows = topic || "this";
  return {
    toHelper: {
      subject: `Intro to ${needer.name}?`,
      body: `Hi ${h},\n\nWould you be open to an intro to ${describe(needer)}? ${n} is ${clause(need)}, and given what you know about ${knows}, I think a short conversation could really help.\n\nNo pressure at all: if now isn't a good time, just say so and I won't pass anything on.\n\nBest,`,
    },
    toNeeder: {
      subject: `Intro to ${helper.name}?`,
      body: `Hi ${n},\n\nYou mentioned you're ${clause(need)}. I know ${describe(helper)}, who knows a lot about ${knows}. Would an intro be useful?\n\nIf yes, a line or two on what you'd want to ask would help ${h} too.\n\nBest,`,
    },
    intro: {
      subject: `Intro: ${n} <> ${h}`,
      body: `${n}, ${h}: meet each other!\n\n${h}: ${describe(needer)} is ${clause(need)}.\n${n}: ${describe(helper)} knows a lot about ${knows}.\n\nI think you two will have a good conversation. I'll let you take it from here.\n\nBest,`,
    },
  };
};

/** Words a need is about, for display ("hiring, designer"). */
export const needKeywords = (text: string): string[] => [...keywords(text)].slice(0, 4);
