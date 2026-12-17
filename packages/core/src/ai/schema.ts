import { z } from "zod";

/** A validated output schema (so apps needn't depend on zod directly). */
export type OutputSchema<T> = z.ZodType<T>;

/**
 * JSON Schema for structured output from a zod schema, made strict (every
 * object closed and every property required), which both Ollama's `format`
 * and Claude's `output_config.format` handle well.
 */
export const toStrictJsonSchema = (schema: z.ZodType): Record<string, unknown> => {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  delete json.$schema;
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const n = node as Record<string, unknown>;
    if (n.type === "object" && n.properties && typeof n.properties === "object") {
      n.additionalProperties = false;
      n.required = Object.keys(n.properties as object);
    }
    for (const v of Object.values(n)) visit(v);
  };
  visit(json);
  return json;
};

/** Parse model text as JSON and validate it; tolerates ```json fences and leading prose. */
export const parseJsonOutput = <T>(text: string, schema: z.ZodType<T>): T => {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = (fenced ?? text).trim();
  const start = candidate.search(/[[{]/);
  const raw = start > 0 ? candidate.slice(start) : candidate;
  return schema.parse(JSON.parse(raw));
};

// ---------------------------------------------------------------- transcripts

export const TranscriptAnalysis = z.object({
  summary: z.string().describe("3-6 sentence summary of the conversation"),
  actionItems: z
    .array(
      z.object({
        owner: z.enum(["me", "them", "both"]),
        text: z.string(),
      }),
    )
    .describe("Concrete commitments made in the conversation"),
  facts: z
    .array(
      z.object({
        text: z.string(),
        sensitive: z
          .boolean()
          .describe("true for health, family, money, relationship, or other personal matters that should not be brought up casually"),
      }),
    )
    .describe("Things learned about the other person: interests, projects, background, preferences"),
  needs: z.array(z.string()).describe("What the other person is working on, struggling with, or looking for"),
  expertise: z.array(z.string()).describe("Short topic tags the other person clearly knows a lot about"),
  advice: z
    .array(
      z.object({
        topic: z.string().describe("1-3 word topic, lowercase"),
        text: z.string().describe("The advice or insight, as a self-contained sentence"),
        quote: z.string().describe("Close-to-verbatim quote, or empty string"),
      }),
    )
    .describe("Advice, opinions, or lessons the other person shared"),
});
export type TranscriptAnalysis = z.infer<typeof TranscriptAnalysis>;

export const TRANSCRIPT_SYSTEM = `You analyze transcripts of professional conversations (coffee chats, calls, meetings) for the user, who is "me" in the transcript. The other person is the contact.
Extract only what is actually in the transcript. Do not invent. Keep each item short and self-contained.
Facts: things about the contact worth remembering. Mark sensitive=true for personal matters (health, family, money, relationships, struggles).
Needs: what the contact is working on or looking for, phrased so someone could help.
Expertise: short topic tags (e.g. "fundraising", "b2b sales", "rust").
Advice: lessons, opinions, or advice the contact shared, each as one full sentence that someone could act on without reading the transcript, with a 1-3 word lowercase topic.
Action items: commitments, with owner "me" (the user promised), "them", or "both".`;

/** Split long transcripts into overlapping chunks a small local model can handle. */
export const chunkText = (text: string, maxChars = 12_000, overlap = 500): string[] => {
  if (text.length <= maxChars) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maxChars);
    if (end < text.length) {
      const para = text.lastIndexOf("\n", end);
      if (para > start + maxChars / 2) end = para;
    }
    chunks.push(text.slice(start, end));
    if (end >= text.length) break;
    start = end - overlap;
  }
  return chunks;
};

const dedupe = <T>(items: T[], key: (t: T) => string) => {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = key(i).toLowerCase().replace(/\W+/g, " ").trim();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Merge per-chunk analyses. Summaries are joined; the caller may re-summarize. */
export const mergeAnalyses = (parts: ReadonlyArray<TranscriptAnalysis>): TranscriptAnalysis => ({
  summary: parts.map((p) => p.summary).join(" "),
  actionItems: dedupe(parts.flatMap((p) => p.actionItems), (a) => a.text),
  facts: dedupe(parts.flatMap((p) => p.facts), (f) => f.text),
  needs: dedupe(parts.flatMap((p) => p.needs), (n) => n),
  expertise: dedupe(parts.flatMap((p) => p.expertise.map((e) => e.toLowerCase().trim())), (e) => e),
  advice: dedupe(parts.flatMap((p) => p.advice), (a) => a.text),
});

// ---------------------------------------------------------------- cloud tasks

export const WisdomSynthesis = z.object({
  principles: z.array(
    z.object({
      title: z.string(),
      explanation: z.string().describe("2-4 sentences; cite people with their [P#] placeholders"),
      sources: z.array(z.string()).describe("[P#] placeholders of the people this draws on"),
    }),
  ),
  tensions: z.array(z.string()).describe("Where people disagree, citing [P#]"),
});
export type WisdomSynthesis = z.infer<typeof WisdomSynthesis>;

export const WISDOM_SYSTEM = `You synthesize advice that different people in the user's network have shared on one topic.
People are referred to only by placeholders like [P3], and organizations like [C2]; keep using the placeholders exactly, never invent names.
Combine overlapping advice into a few clear principles, cite who said what, and note genuine disagreements. Do not add advice nobody gave.`;

export const AskAnswer = z.object({
  answer: z.string().describe("Answer drawn only from the notes, citing [P#]; say plainly if the notes don't answer it"),
  answeredByNotes: z.boolean(),
  whoToAsk: z.array(
    z.object({
      person: z.string().describe("A [P#] placeholder"),
      why: z.string(),
      suggestedQuestion: z.string().describe("A short, specific, low-lift question to send them"),
    }),
  ),
});
export type AskAnswer = z.infer<typeof AskAnswer>;

export const ASK_SYSTEM = `The user keeps notes on conversations with people in their professional network. They have a question or problem.
Using only the notes and expertise provided, (1) answer from what people have already said, citing [P#] placeholders, and (2) recommend up to 3 people best placed to help, with why and a specific question to send.
People appear only as placeholders like [P2] and organizations as [C1]; use them exactly and never guess real names. If the notes don't cover it, say so and focus on who to ask.`;

export const RESEARCH_SYSTEM = `You research a professional the user is about to meet, using web search. Be accurate: only include things you found, and prefer recent, primary sources (their company site, interviews, talks, their own writing).
Write plain text with these headings, each followed by short bullet lines starting with "- ":
Career milestones
Expertise
Recent news (last 12 months)
Things they've made (projects, writing, talks, products)
Conversation starters
End with "Sources" and one URL per line. If you can't confidently identify the person, say so instead of guessing.`;

/**
 * Normalize a pasted or uploaded transcript: strips WEBVTT headers, SRT cue
 * numbers and timestamps, and joins consecutive lines from the same speaker.
 */
export const cleanTranscript = (raw: string): string => {
  const TIMESTAMP = /^\s*(\d{1,2}:)?\d{1,2}:\d{2}([.,]\d{1,3})?\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}([.,]\d{1,3})?.*$/;
  const out: string[] = [];
  let lastSpeaker: string | null = null;
  for (const rawLine of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.replace(/<[^>]+>/g, "").trim();
    if (!line || line === "WEBVTT" || /^NOTE\b/.test(line) || /^\d+$/.test(line) || TIMESTAMP.test(line)) continue;
    const m = /^([^:]{1,40}):\s+(.*)$/.exec(line);
    if (m && m[1] === lastSpeaker && out.length > 0) {
      out[out.length - 1] += ` ${m[2]}`;
      continue;
    }
    lastSpeaker = m ? m[1]! : lastSpeaker;
    out.push(line);
  }
  return out.join("\n");
};

export const MessageDraft = z.object({
  subject: z.string(),
  body: z.string().describe("The message, plain text, under 120 words"),
});
export type MessageDraft = z.infer<typeof MessageDraft>;

export const DRAFT_SYSTEM = `You improve short professional messages the user is about to send. Keep it warm, specific and brief (under 120 words), in the user's voice.
Lead with something useful for the recipient when there is something to give; make any ask small and easy to say yes to. No flattery, no buzzwords, no exclamation marks overload.
Use only the facts provided. People and organizations appear as placeholders like [P1] and [C1]; keep them exactly. Never mention anything marked private (none is included).`;
