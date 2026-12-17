import { expect, test } from "vitest";
import { forwardableIntroDraft, warmPaths } from "./dream.ts";

const contacts = [
  { id: "works", name: "W", company: "Stripe, Inc.", city: "SF", currentCloseness: 2 as const },
  { id: "worked", name: "X", company: "Acme", city: "NYC", currentCloseness: 4 as const, formerCompanies: ["stripe"] },
  { id: "city-close", name: "Y", company: "Other", city: "sf", currentCloseness: 5 as const },
  { id: "city-loose", name: "Z", company: "Other", city: "SF", currentCloseness: 1 as const },
  { id: "mentions", name: "M", company: null, city: null, currentCloseness: 3 as const, notes: "Old friends with Patrick Collison" },
];

test("ranks mentions, current, former, then close same-city contacts", () => {
  const paths = warmPaths({ name: "Patrick Collison", company: "Stripe", city: "SF" }, contacts);
  expect(paths.map((p) => p.contactId)).toEqual(["mentions", "works", "worked", "city-close"]);
  expect(paths[0]?.reasons).toEqual(["mentionsTarget"]);
});

test("no company or city means only name mentions count", () => {
  expect(warmPaths({ name: "Patrick Collison", company: null, city: null }, contacts).map((p) => p.contactId)).toEqual([
    "mentions",
  ]);
});

test("forwardable intro draft is self-contained", () => {
  const d = forwardableIntroDraft({
    connectorFirstName: "Sam",
    targetName: "Pat",
    targetCompany: "Stripe",
    why: "I'm building payments tooling for nonprofits.",
    whatIOffer: "share what we've learned from 40 nonprofit interviews",
    myOneLiner: "I'm a Berkeley student building X.",
  });
  expect(d.subject).toBe("Intro to Pat (Stripe)?");
  expect(d.body).toContain("No worries at all");
  expect(d.body).toContain("because I'm building payments tooling for nonprofits.");
  expect(d.body).toContain("I'm happy to share what we've learned");
});
