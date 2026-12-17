import { keywords, parseTags } from "../match.ts";

/** One searchable piece of what you know: an insight, a fact, a note, a summary… */
export type DocKind = "insight" | "fact" | "note" | "summary" | "need" | "research";

export interface KnowledgeDoc {
  /** Stable key, e.g. "insight:<id>"; also keys its embedding. */
  readonly key: string;
  readonly kind: DocKind;
  readonly contactId: string;
  readonly text: string;
  readonly topic?: string | null;
  /** Private facts: searchable on-device, never sent to the cloud. */
  readonly isPrivate: boolean;
}

export interface ScoredDoc {
  readonly doc: KnowledgeDoc;
  /** 0–1 relevance. */
  readonly score: number;
}

export const cosine = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): number => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
};

/** Text to embed for a doc (topic helps short advice). */
export const embeddingText = (doc: KnowledgeDoc): string => (doc.topic ? `${doc.topic}: ${doc.text}` : doc.text);

/** Rank docs by embedding similarity. Docs without a vector are skipped. */
export const rankByEmbedding = (
  queryVec: ReadonlyArray<number>,
  docs: ReadonlyArray<KnowledgeDoc>,
  vectors: ReadonlyMap<string, ReadonlyArray<number>>,
  { limit = 12, minScore = 0.45 }: { limit?: number; minScore?: number } = {},
): ScoredDoc[] =>
  docs
    .flatMap((doc) => {
      const v = vectors.get(doc.key);
      return v ? [{ doc, score: cosine(queryVec, v) }] : [];
    })
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

/** Fallback ranking without embeddings: share of the query's keywords a doc contains. */
export const rankByKeywords = (
  query: string,
  docs: ReadonlyArray<KnowledgeDoc>,
  { limit = 12 }: { limit?: number } = {},
): ScoredDoc[] => {
  const q = keywords(query);
  if (q.size === 0) return [];
  return docs
    .map((doc) => {
      const d = keywords(`${doc.topic ?? ""} ${doc.text}`);
      let hits = 0;
      for (const k of q) if (d.has(k)) hits++;
      return { doc, score: hits / q.size };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

export interface Expert {
  readonly contactId: string;
  readonly name: string;
  /** Comma-separated expertise tags. */
  readonly expertise?: string | null;
  readonly title?: string | null;
  readonly company?: string | null;
}

export interface Candidate {
  readonly contactId: string;
  readonly score: number;
  readonly reasons: ReadonlyArray<string>;
}

const shorten = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * "Who would know?": combine stated expertise, title, and what each person has
 * said (relevant docs) into a ranked shortlist with human-readable reasons.
 */
export const whoWouldKnow = (
  query: string,
  experts: ReadonlyArray<Expert>,
  relevantDocs: ReadonlyArray<ScoredDoc>,
  { limit = 5 }: { limit?: number } = {},
): Candidate[] => {
  const q = keywords(query);
  const docsByContact = new Map<string, ScoredDoc[]>();
  for (const s of relevantDocs) {
    const list = docsByContact.get(s.doc.contactId) ?? [];
    list.push(s);
    docsByContact.set(s.doc.contactId, list);
  }
  const out: Candidate[] = [];
  for (const e of experts) {
    let score = 0;
    const reasons: string[] = [];
    const tagHits = [...parseTags(e.expertise)].filter((tag) => [...keywords(tag)].some((k) => q.has(k)));
    if (tagHits.length > 0) {
      score += 2 * tagHits.length;
      reasons.push(`Knows ${tagHits.join(", ")}`);
    }
    const role = [e.title, e.company].filter(Boolean).join(" at ");
    if (role && [...keywords(role)].some((k) => q.has(k))) {
      score += 0.5;
      reasons.push(role);
    }
    const docs = (docsByContact.get(e.contactId) ?? []).sort((a, b) => b.score - a.score).slice(0, 3);
    for (const d of docs) score += d.score;
    const best = docs.find((d) => !d.doc.isPrivate);
    if (best) reasons.push(best.doc.kind === "insight" ? `Said: “${shorten(best.doc.text)}”` : shorten(best.doc.text));
    if (score > 0) out.push({ contactId: e.contactId, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
};

/** Pack a Float32 vector into base64 for compact local storage, and back. */
export const packVector = (v: ReadonlyArray<number>): string => {
  const bytes = new Uint8Array(new Float32Array(v).buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
};

export const unpackVector = (b64: string): number[] => {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return Array.from(new Float32Array(bytes.buffer));
};

/** Cheap stable hash so embeddings are recomputed when a doc's text changes. */
export const textHash = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
};
