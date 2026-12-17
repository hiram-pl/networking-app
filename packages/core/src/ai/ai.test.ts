// All names and data here are fictional.
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  buildAskPrompt,
  buildResearchPrompt,
  buildWisdomPrompt,
  chunkText,
  cleanTranscript,
  cosine,
  createOllama,
  createPseudonyms,
  mentionedIds,
  mergeAnalyses,
  packVector,
  parseJsonOutput,
  pseudonymize,
  rankByEmbedding,
  rankByKeywords,
  restore,
  routeTask,
  scrub,
  textHash,
  toStrictJsonSchema,
  TranscriptAnalysis,
  unpackVector,
  whoWouldKnow,
  type KnowledgeDoc,
} from "./index.ts";

const people = [
  { id: "c1", name: "Mira Okonkwo" },
  { id: "c2", name: "Tobias Feld" },
  { id: "c3", name: "Mira Santos" },
];

describe("privacy", () => {
  it("scrubs emails and phone numbers but keeps short numbers", () => {
    const s = scrub("Reach me at mira@example.com or +1 (555) 010-2233. We raised 3 rounds in 2024.");
    expect(s).toBe("Reach me at [email] or [phone]. We raised 3 rounds in 2024.");
  });

  it("pseudonymizes full names, and first names only when unambiguous", () => {
    const ps = createPseudonyms(people);
    const out = pseudonymize("Mira Okonkwo said Tobias should talk to Mira. Tobias agreed.", ps);
    // "Mira" alone is ambiguous (two Miras), so it stays; Tobias is unique.
    expect(out).toBe("[P1] said [P2] should talk to Mira. [P2] agreed.");
  });

  it("does not replace names inside other words", () => {
    const ps = createPseudonyms([{ id: "x", name: "Al Reyes" }, { id: "y", name: "Ann Lee" }]);
    expect(pseudonymize("Alan met Annabel; Ann Lee was there", ps)).toBe("Alan met Annabel; [P2] was there");
  });

  it("replaces company names (with and without suffixes) by [C#] and restores them", () => {
    const ps = createPseudonyms([{ id: "c1", name: "Mira Okonkwo", company: "Northwind Labs, Inc." }, { id: "c2", name: "Tobias Feld", company: "northwind labs, inc." }]);
    const out = pseudonymize("Mira co-founded Northwind. Northwind Labs raised a seed; Northwinds is different.", ps);
    expect(out).toBe("[P1] co-founded [C1]. [C1] raised a seed; Northwinds is different.");
    expect(restore("[C1] and [P2]", ps)).toBe("Northwind Labs, Inc. and Tobias Feld");
    expect(mentionedIds("[C1] and [P2]", ps)).toEqual(["c2"]);
  });

  it("restores placeholders and lists who was mentioned", () => {
    const ps = createPseudonyms(people);
    expect(restore("Ask [P2] and [P9].", ps)).toBe("Ask Tobias Feld and [P9].");
    expect(mentionedIds("[P2] and [P1], [P2]", ps)).toEqual(["c2", "c1"]);
  });
});

describe("schemas", () => {
  it("makes JSON schemas strict", () => {
    const s = toStrictJsonSchema(TranscriptAnalysis);
    expect(s.additionalProperties).toBe(false);
    expect(s.required).toEqual(["summary", "actionItems", "facts", "needs", "expertise", "advice"]);
    const facts = (s.properties as Record<string, { items: Record<string, unknown> }>).facts!;
    expect(facts.items.additionalProperties).toBe(false);
  });

  it("parses JSON with fences or leading prose, and validates", () => {
    const S = z.object({ a: z.number() });
    expect(parseJsonOutput('Here you go:\n```json\n{"a": 1}\n```', S)).toEqual({ a: 1 });
    expect(parseJsonOutput('Sure! {"a": 2}', S)).toEqual({ a: 2 });
    expect(() => parseJsonOutput('{"a": "x"}', S)).toThrow();
  });

  it("chunks long text with overlap, preferring line breaks", () => {
    const text = Array.from({ length: 50 }, (_, i) => `Line ${i} ${"x".repeat(40)}`).join("\n");
    const chunks = chunkText(text, 600, 50);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.length <= 600)).toBe(true);
    expect(chunks[0]!.endsWith("x")).toBe(true);
    expect(chunks.at(-1)!.endsWith("Line 49 " + "x".repeat(40))).toBe(true);
  });

  it("merges chunk analyses without duplicates", () => {
    const a = { summary: "A.", actionItems: [{ owner: "me" as const, text: "Send deck" }], facts: [], needs: ["Hiring a CTO"], expertise: ["Fundraising"], advice: [] };
    const b = { summary: "B.", actionItems: [{ owner: "me" as const, text: "send deck" }], facts: [], needs: ["hiring a CTO", "Office space"], expertise: ["fundraising", "pricing"], advice: [] };
    const m = mergeAnalyses([a, b]);
    expect(m.summary).toBe("A. B.");
    expect(m.actionItems).toHaveLength(1);
    expect(m.needs).toEqual(["Hiring a CTO", "Office space"]);
    expect(m.expertise).toEqual(["fundraising", "pricing"]);
  });
});

describe("cleanTranscript", () => {
  it("strips VTT/SRT scaffolding and merges a speaker's consecutive lines", () => {
    const vtt = `WEBVTT

1
00:00:01.000 --> 00:00:03.000
<v Ana>Ana: Thanks for making time.

2
00:00:03.500 --> 00:00:05.000
Ana: How's the new role?

3
00:00:05.000 --> 00:00:08,000
Ben: Busy, but good.`;
    expect(cleanTranscript(vtt)).toBe("Ana: Thanks for making time. How's the new role?\nBen: Busy, but good.");
    expect(cleanTranscript("Just some notes\r\n\r\nwithout speakers")).toBe("Just some notes\nwithout speakers");
  });
});

describe("router", () => {
  const all = { localOnly: false, ollamaChat: true, ollamaEmbed: true, claude: true };

  it("keeps transcripts and embeddings local, always", () => {
    expect(routeTask("analyzeTranscript", all)).toEqual({ ok: true, provider: "ollama", dataSent: "nothing" });
    expect(routeTask("embed", all)).toMatchObject({ provider: "ollama" });
    expect(routeTask("analyzeTranscript", { ...all, ollamaChat: false }).ok).toBe(false);
  });

  it("uses Claude with pseudonymized notes for reasoning, unless local-only", () => {
    expect(routeTask("ask", all)).toEqual({ ok: true, provider: "claude", dataSent: "pseudonymizedNotes" });
    expect(routeTask("wisdom", { ...all, localOnly: true })).toMatchObject({ provider: "ollama", dataSent: "nothing" });
    expect(routeTask("ask", { ...all, claude: false, ollamaChat: false }).ok).toBe(false);
  });

  it("research needs Claude and is off in local-only mode", () => {
    expect(routeTask("research", all)).toMatchObject({ provider: "claude", dataSent: "publicIdentifiers" });
    expect(routeTask("research", { ...all, localOnly: true }).ok).toBe(false);
  });
});

const docs: KnowledgeDoc[] = [
  { key: "i1", kind: "insight", contactId: "c1", topic: "fundraising", text: "Raise from angels before approaching seed funds.", isPrivate: false },
  { key: "f1", kind: "fact", contactId: "c1", text: "Going through a tough divorce.", isPrivate: true },
  { key: "i2", kind: "insight", contactId: "c2", topic: "hiring", text: "Hire your first engineer from your network.", isPrivate: false },
  { key: "n1", kind: "note", contactId: "c3", text: "Talked about pricing experiments for B2B SaaS.", isPrivate: false },
];

describe("knowledge search", () => {
  it("computes cosine similarity", () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });

  it("ranks by embeddings with a threshold", () => {
    const vecs = new Map([
      ["i1", [1, 0, 0]],
      ["i2", [0, 1, 0]],
      ["n1", [0.7, 0.7, 0]],
    ]);
    const ranked = rankByEmbedding([1, 0, 0], docs, vecs, { minScore: 0.5 });
    expect(ranked.map((r) => r.doc.key)).toEqual(["i1", "n1"]);
  });

  it("falls back to keyword ranking", () => {
    const ranked = rankByKeywords("how should I approach fundraising from angels?", docs);
    expect(ranked[0]!.doc.key).toBe("i1");
  });

  it("ranks who would know, with reasons, never quoting private facts", () => {
    const experts = [
      { contactId: "c1", name: "Mira Okonkwo", expertise: "fundraising, angels", title: "Founder" },
      { contactId: "c2", name: "Tobias Feld", expertise: "hiring", title: "VP Engineering" },
      { contactId: "c3", name: "Mira Santos", expertise: null, title: "Pricing lead" },
    ];
    const relevant = [
      { doc: docs[1]!, score: 0.9 },
      { doc: docs[0]!, score: 0.6 },
    ];
    const ranked = whoWouldKnow("Who can help me with fundraising from angels?", experts, relevant);
    expect(ranked[0]!.contactId).toBe("c1");
    expect(ranked[0]!.reasons[0]).toBe("Knows fundraising, angels");
    expect(ranked[0]!.reasons.join(" ")).not.toContain("divorce");
    expect(ranked.find((c) => c.contactId === "c2")).toBeUndefined();
  });

  it("packs vectors compactly and hashes text", () => {
    const v = [0.5, -1.25, 3];
    expect(unpackVector(packVector(v))).toEqual(v);
    expect(textHash("a")).not.toBe(textHash("b"));
    expect(textHash("same")).toBe(textHash("same"));
  });
});

describe("cloud prompts", () => {
  it("ask prompt: pseudonymized, scrubbed, no private docs, no company names", () => {
    const prepared = buildAskPrompt({
      question: "Should I ask Tobias Feld (tobias@example.com) about angels?",
      docs: [...docs, { key: "n9", kind: "note" as const, contactId: "c1", text: "She left Secret Stealth to start something new.", isPrivate: false }].map((doc) => ({ doc, score: 1 })),
      candidates: [{ contactId: "c1", score: 3, reasons: [] }],
      experts: [{ contactId: "c1", name: "Mira Okonkwo", expertise: "fundraising", title: "Founder", company: "Secret Stealth Co" }],
      people: people.map((p) => (p.id === "c1" ? { ...p, company: "Secret Stealth Co" } : p)),
    });
    const sent = prepared.system + prepared.user;
    for (const leaked of ["Tobias", "Okonkwo", "Mira", "tobias@example.com", "divorce", "Secret Stealth"])
      expect(sent).not.toContain(leaked);
    expect(prepared.user).toContain("[P2]");
    expect(prepared.user).toContain("- [P1] (insight, fundraising): Raise from angels");
    expect(prepared.user).toContain("- [P1] (title: Founder; expertise: fundraising)");
    expect(prepared.user).toContain("She left [C1] to start something new.");
  });

  it("wisdom prompt cites placeholders", () => {
    const prepared = buildWisdomPrompt({
      topic: "fundraising",
      insights: [{ contactId: "c2", text: "Tobias thinks you should raise early.", quote: null }],
      people,
    });
    expect(prepared.user).toContain("- [P2]: [P2] thinks you should raise early.");
  });

  it("research prompt sends only public identifiers", () => {
    const r = buildResearchPrompt({ name: "Mira Okonkwo", title: "Founder", company: "Brightloop", city: "Lisbon", linkedinUrl: "https://www.linkedin.com/in/example" });
    expect(r.user).toBe("Research Mira Okonkwo, Founder at Brightloop (Lisbon).\nLinkedIn: https://www.linkedin.com/in/example");
  });
});

describe("ollama client", () => {
  it("sends a JSON-schema format and validates the answer", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fake = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ message: { content: '{"a": 7}' } }), { status: 200 });
    });
    const ollama = createOllama({ baseUrl: "http://127.0.0.1:11434/", chatModel: "m", embedModel: "e", fetch: fake as typeof fetch });
    const out = await ollama.chatJson("sys", "user", z.object({ a: z.number() }));
    expect(out).toEqual({ a: 7 });
    expect(calls[0]!.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(calls[0]!.body).toMatchObject({ model: "m", stream: false, format: { type: "object", additionalProperties: false } });
  });

  it("retries once on invalid output, then fails clearly", async () => {
    const fake = vi.fn(async () => new Response(JSON.stringify({ message: { content: "not json" } }), { status: 200 }));
    const ollama = createOllama({ baseUrl: "http://x", chatModel: "m", embedModel: "e", fetch: fake as typeof fetch });
    await expect(ollama.chatJson("s", "u", z.object({ a: z.number() }))).rejects.toThrow(/invalid output/);
    expect(fake).toHaveBeenCalledTimes(2);
  });

  it("reports status from the model list", async () => {
    const fake = vi.fn(async () => new Response(JSON.stringify({ models: [{ name: "qwen3:8b" }, { name: "nomic-embed-text:latest" }] })));
    const ollama = createOllama({ baseUrl: "http://x", chatModel: "qwen3:8b", embedModel: "nomic-embed-text", fetch: fake as typeof fetch });
    expect(await ollama.status()).toEqual({ reachable: true, hasChatModel: true, hasEmbedModel: true });
    const down = createOllama({ baseUrl: "http://x", chatModel: "a", embedModel: "b", fetch: (async () => { throw new Error("refused"); }) as typeof fetch });
    expect(await down.status()).toMatchObject({ reachable: false, error: "refused" });
  });
});
