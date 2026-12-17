import { describe, expect, test } from "vitest";
import { isMatch, keywords, matchOffersToNeeds, parseTags, scoreMatch } from "./match.ts";

test("keywords drop stopwords and fold plurals/-ing", () => {
  // "designers" and "designer" fold together; "hiring" and "hired" both become "hir".
  expect([...keywords("Looking for intros to designers and hiring a designer")].sort()).toEqual(["designer", "hir"]);
  expect([...keywords("hired")]).toEqual(["hir"]);
  expect([...parseTags(" Fundraising, hiring ,,")]).toEqual(["fundraising", "hiring"]);
});

describe("scoreMatch / isMatch", () => {
  test("shared tag is a match", () => {
    const m = scoreMatch({ text: "Happy to review pitch decks", tags: "fundraising" }, { text: "Raising a seed round", tags: "Fundraising" });
    expect(m.sharedTags).toEqual(["fundraising"]);
    expect(isMatch(m)).toBe(true);
  });

  test("two shared keywords is a match; one short one isn't", () => {
    expect(isMatch(scoreMatch({ text: "Intros to product designers" }, { text: "Hiring a product designer" }))).toBe(true);
    expect(isMatch(scoreMatch({ text: "Feedback on writing" }, { text: "Writing a book" }))).toBe(false);
  });

  test("one long, specific keyword is a match", () => {
    expect(isMatch(scoreMatch({ text: "I know Kubernetes well" }, { text: "Struggling with kubernetes" }))).toBe(true);
  });
});

test("matchOffersToNeeds returns strongest first", () => {
  const offers = [
    { id: "o1", text: "Intros to product designers", tags: "design, hiring" },
    { id: "o2", text: "Review pitch decks", tags: "fundraising" },
  ];
  const needs = [
    { id: "n1", contactId: "c1", text: "Hiring a senior product designer", tags: "hiring" },
    { id: "n2", contactId: "c2", text: "Learning to cook" },
  ];
  const matches = matchOffersToNeeds(offers, needs);
  expect(matches.map((m) => [m.offer.id, m.need.id])).toEqual([["o1", "n1"]]);
});
