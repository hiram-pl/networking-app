import { DAY_MS, toMs, type Instant } from "./time.ts";
import { firstNameOf } from "./profile.ts";

/** City mode: who's in the city you're visiting, best to see first, and a coffee invite. */

const ALIASES: Record<string, string> = {
  sf: "san francisco",
  "san fran": "san francisco",
  "sf bay area": "san francisco",
  nyc: "new york",
  ny: "new york",
  "new york city": "new york",
  manhattan: "new york",
  brooklyn: "new york",
  la: "los angeles",
  dc: "washington",
  "washington dc": "washington",
  "washington d c": "washington",
  "washington d.c.": "washington",
  london: "london",
  "greater london": "london",
};

/** "San Francisco, CA" → "san francisco"; "NYC" → "new york". */
export const normalizeCity = (s: string): string => {
  const base = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(",")[0]!
    .replace(/\b(greater|metro|area)\b/g, " ")
    .replace(/[^a-z. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return ALIASES[base] ?? ALIASES[base.replace(/\./g, "")] ?? base.replace(/\./g, "");
};

export const sameCity = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && normalizeCity(a) !== "" && normalizeCity(a) === normalizeCity(b);

export interface CityPerson {
  readonly id: string;
  readonly city?: string | null;
  readonly desiredCloseness?: number | null;
  readonly lastInteractionAt?: Instant | null;
}

export interface CityMatch<P extends CityPerson> {
  readonly person: P;
  /** Days since you were last in touch; null if never. */
  readonly daysSince: number | null;
}

/** People in `city`: closest goal first, then whoever you haven't seen in longest (never-contacted last). */
export const peopleInCity = <P extends CityPerson>(people: ReadonlyArray<P>, city: string, now: Instant): CityMatch<P>[] =>
  people
    .filter((p) => sameCity(p.city, city))
    .map((person) => ({
      person,
      daysSince: person.lastInteractionAt ? Math.floor((toMs(now) - toMs(person.lastInteractionAt)) / DAY_MS) : null,
    }))
    .sort(
      (a, b) =>
        (b.person.desiredCloseness ?? 0) - (a.person.desiredCloseness ?? 0) ||
        (b.daysSince ?? -1) - (a.daysSince ?? -1),
    );

export const coffeeInviteDraft = (input: { name: string; city: string; when: string; firstTime?: boolean }) => ({
  subject: `In ${input.city} ${input.when}: coffee?`,
  body: `Hi ${firstNameOf(input.name)},\n\n${
    input.firstTime ? "We haven't met in person yet, but I" : "I"
  }'ll be in ${input.city} ${input.when}. Would you be up for a coffee? Happy to come to wherever is easiest for you.\n\nBest,`,
});
