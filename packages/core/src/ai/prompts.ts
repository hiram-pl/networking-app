import type { Candidate, Expert, ScoredDoc } from "./knowledge.ts";
import { createPseudonyms, pseudonymize, scrub, type Person, type Pseudonyms } from "./privacy.ts";
import { ASK_SYSTEM, DRAFT_SYSTEM, RESEARCH_SYSTEM, TRANSCRIPT_SYSTEM, WISDOM_SYSTEM } from "./schema.ts";

/** Exactly what would be sent: shown to the user before anything goes to the cloud. */
export interface PreparedPrompt {
  readonly system: string;
  readonly user: string;
  readonly pseudonyms: Pseudonyms;
}

const line = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Ask / search a problem. Private docs are always left out; names become
 * placeholders; emails and phones are removed. Company names are left out too,
 * since title + company can identify someone.
 */
export const buildAskPrompt = (input: {
  question: string;
  docs: ReadonlyArray<ScoredDoc>;
  candidates: ReadonlyArray<Candidate>;
  experts: ReadonlyArray<Expert>;
  /** Everyone whose name might appear, so it can be replaced. */
  people: ReadonlyArray<Person>;
}): PreparedPrompt => {
  const ps = createPseudonyms(input.people);
  const tok = (contactId: string) => ps.byId.get(contactId) ?? "[someone]";
  const p = (s: string) => pseudonymize(line(s), ps);

  const notes = input.docs
    .filter((d) => !d.doc.isPrivate)
    .map((d) => `- ${tok(d.doc.contactId)} (${d.doc.kind}${d.doc.topic ? `, ${d.doc.topic}` : ""}): ${p(d.doc.text)}`);
  const expertById = new Map(input.experts.map((e) => [e.contactId, e]));
  const people = input.candidates.map((c) => {
    const e = expertById.get(c.contactId);
    const bits = [e?.title ? `title: ${p(e.title)}` : "", e?.expertise ? `expertise: ${p(e.expertise)}` : ""].filter(Boolean);
    return `- ${tok(c.contactId)}${bits.length ? ` (${bits.join("; ")})` : ""}`;
  });

  const user = [
    `Question: ${p(input.question)}`,
    "",
    "Notes from my conversations:",
    notes.length ? notes.join("\n") : "(none relevant)",
    "",
    "People who might know:",
    people.length ? people.join("\n") : "(none found)",
  ].join("\n");
  return { system: ASK_SYSTEM, user, pseudonyms: ps };
};

/** Combine everyone's advice on a topic. */
export const buildWisdomPrompt = (input: {
  topic: string;
  insights: ReadonlyArray<{ contactId: string; text: string; quote?: string | null }>;
  people: ReadonlyArray<Person>;
}): PreparedPrompt => {
  const ps = createPseudonyms(input.people);
  const p = (s: string) => pseudonymize(line(s), ps);
  const items = input.insights.map((i) => {
    const who = ps.byId.get(i.contactId) ?? "[someone]";
    return `- ${who}: ${p(i.text)}${i.quote ? ` (quote: "${p(i.quote)}")` : ""}`;
  });
  return {
    system: WISDOM_SYSTEM,
    user: `Topic: ${p(input.topic)}\n\nAdvice people have shared:\n${items.join("\n")}`,
    pseudonyms: ps,
  };
};

export interface ResearchSubject {
  readonly name: string;
  readonly title?: string | null;
  readonly company?: string | null;
  readonly city?: string | null;
  readonly linkedinUrl?: string | null;
  readonly websiteUrl?: string | null;
}

/** Web research: only public identifiers, never your notes. */
export const buildResearchPrompt = (s: ResearchSubject): Omit<PreparedPrompt, "pseudonyms"> => {
  const who = [s.title, s.company].filter(Boolean).join(" at ");
  const parts = [
    `Research ${line(s.name)}${who ? `, ${line(who)}` : ""}${s.city ? ` (${line(s.city)})` : ""}.`,
    s.linkedinUrl ? `LinkedIn: ${s.linkedinUrl}` : "",
    s.websiteUrl ? `Website: ${s.websiteUrl}` : "",
  ].filter(Boolean);
  return { system: RESEARCH_SYSTEM, user: scrub(parts.join("\n")) };
};

/** Transcript analysis prompt (local model only). */
export const buildTranscriptPrompt = (input: { contactName: string; transcript: string; part?: { index: number; total: number } }) =>
  ({
    system: TRANSCRIPT_SYSTEM,
    user: [
      `The contact in this conversation is ${input.contactName}.`,
      input.part && input.part.total > 1 ? `This is part ${input.part.index + 1} of ${input.part.total} of the transcript.` : "",
      "",
      "Transcript:",
      input.transcript,
    ]
      .filter((l, i) => l !== "" || i > 1)
      .join("\n"),
  }) as const;

/** Polish a message draft. Only safe facts go in; names and companies are pseudonymized. */
export const buildDraftPrompt = (input: {
  purpose: string;
  draft: { subject: string; body: string };
  context: ReadonlyArray<string>;
  people: ReadonlyArray<Person>;
}): PreparedPrompt => {
  const ps = createPseudonyms(input.people);
  const p = (s: string) => pseudonymize(s.trim(), ps);
  const user = [
    `Purpose: ${p(input.purpose)}`,
    "",
    "Context (safe to use):",
    input.context.length ? input.context.map((c) => `- ${p(line(c))}`).join("\n") : "(none)",
    "",
    `Draft subject: ${p(input.draft.subject)}`,
    "Draft body:",
    p(input.draft.body),
  ].join("\n");
  return { system: DRAFT_SYSTEM, user, pseudonyms: ps };
};
