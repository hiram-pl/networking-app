import { expect, test } from "vitest";
import { buildDossier, dossierToText } from "./dossier.ts";
import { addDays } from "./time.ts";

const NOW = new Date("2026-12-17T12:00:00Z");

const input = {
  now: NOW,
  contact: {
    name: "Ada Lovelace",
    title: "Engineer",
    company: "Analytical Engines",
    city: "London",
    howWeMet: "Coffee at a meetup",
    introducedBy: "Charles",
    relationshipContext: null,
    linkedinUrl: null,
    websiteUrl: null,
  },
  meeting: { at: addDays(NOW, 1), goal: "Advice on compiler internships", reason: null },
  facts: [
    { text: "Loves poetry", isPrivate: false },
    { text: "Going through a tough time", isPrivate: true },
  ],
  interactions: [
    { at: addDays(NOW, -40), purpose: "meeting" as const, notes: "Talked about compilers" },
    { at: addDays(NOW, -200), purpose: "catchUp" as const, notes: null },
  ],
  profileEvents: [{ at: addDays(NOW, -10), kind: "jobChange" as const, from: "Acme", to: "Analytical Engines" }],
  openFollowUps: [{ description: "Send the paper" }],
  needs: [{ text: "Hiring a designer" }],
  canOffer: [{ offer: "Intros to designers", forNeed: "Hiring a designer" }],
  research: null,
};

test("sections in order, empty ones omitted, private flagged", () => {
  const d = buildDossier(input);
  expect(d.headline).toBe("Ada Lovelace · Engineer at Analytical Engines · London");
  expect(d.sections.map((s) => s.title)).toEqual([
    "This meeting",
    "How we know each other",
    "Career & recent changes",
    "Last conversations",
    "What they care about (safe to mention)",
    "What they need",
    "What I can offer",
    "Promises I still owe them",
    "Private context (don't bring up)",
    "Reminders",
  ]);
  expect(d.sections.find((s) => s.private)?.items).toEqual(["Going through a tough time"]);
  expect(d.sections[2]?.items[0]).toBe("Joined Analytical Engines (was Acme), noticed 10 days ago");
  expect(d.sections[3]?.items[0]).toBe("40 days ago (meeting): Talked about compilers");
});

test("a meeting without a goal nudges you to set one", () => {
  const d = buildDossier({ ...input, meeting: { at: NOW, goal: null, reason: "Catch up" } });
  expect(d.sections[0]?.items).toContain("What I want from it: (set a goal before you go)");
});

test("text export omits private context by default", () => {
  const d = buildDossier(input);
  expect(dossierToText(d)).not.toContain("tough time");
  expect(dossierToText(d, { includePrivate: true })).toContain("tough time");
});
