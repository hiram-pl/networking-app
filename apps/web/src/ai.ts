import { createIdFromString, NonEmptyTrimmedString100, NonEmptyTrimmedString1000, sqliteTrue } from "@evolu/common";
import {
  createClaude,
  createOllama,
  DEFAULT_CLAUDE_MODEL,
  DEFAULT_OLLAMA,
  embeddingText,
  packVector,
  textHash,
  unpackVector,
  type AiAvailability,
  type Claude,
  type KnowledgeDoc,
  type Ollama,
  type OllamaStatus,
} from "@networking-app/core/ai";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AiSettingsId,
  aiSettingsQuery,
  contactsQuery,
  EmbeddingId,
  embeddingsQuery,
  factsQuery,
  insightsQuery,
  interactionsQuery,
  needsQuery,
  transcriptsQuery,
  useEvolu,
  useQueries,
  useQuery,
  VectorText,
} from "./db.ts";

/** The one settings row, at a fixed id so every write updates it. */
export const AI_SETTINGS_ID = AiSettingsId.orThrow(createIdFromString("ai-settings"));

export const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (best reasoning)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (cheaper)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (cheapest)" },
] as const;

export interface AiConfig {
  readonly claudeApiKey: string | null;
  readonly claudeModel: string;
  readonly ollamaUrl: string;
  readonly ollamaChatModel: string;
  readonly ollamaEmbedModel: string;
  readonly localOnly: boolean;
}

export const useAiConfig = (): AiConfig => {
  const rows = useQuery(aiSettingsQuery);
  const r = rows[0];
  return {
    claudeApiKey: r?.claudeApiKey ?? null,
    claudeModel: r?.claudeModel ?? DEFAULT_CLAUDE_MODEL,
    ollamaUrl: r?.ollamaUrl ?? DEFAULT_OLLAMA.baseUrl,
    ollamaChatModel: r?.ollamaChatModel ?? DEFAULT_OLLAMA.chatModel,
    ollamaEmbedModel: r?.ollamaEmbedModel ?? DEFAULT_OLLAMA.embedModel,
    localOnly: r?.localOnly === sqliteTrue,
  };
};

export const useSaveAiConfig = () => {
  const { upsert } = useEvolu();
  return (c: AiConfig) => {
    const s1000 = (v: string | null) => (v?.trim() ? NonEmptyTrimmedString1000.orNull(v.trim()) : null);
    const s100 = (v: string) => NonEmptyTrimmedString100.orNull(v.trim());
    upsert("_aiSettings", {
      id: AI_SETTINGS_ID,
      claudeApiKey: s1000(c.claudeApiKey),
      claudeModel: s100(c.claudeModel),
      ollamaUrl: s1000(c.ollamaUrl),
      ollamaChatModel: s100(c.ollamaChatModel),
      ollamaEmbedModel: s100(c.ollamaEmbedModel),
      localOnly: c.localOnly ? sqliteTrue : null,
    });
  };
};

const statusCache = new Map<string, { at: number; status: OllamaStatus }>();

export interface Ai {
  readonly config: AiConfig;
  readonly ollama: Ollama;
  readonly claude: Claude | null;
  readonly ollamaStatus: OllamaStatus | null;
  readonly availability: AiAvailability;
  readonly refresh: () => void;
}

/** AI clients plus what's available right now. Ollama's status is re-checked every 30 s. */
export const useAi = (): Ai => {
  const config = useAiConfig();
  const ollama = useMemo(
    () =>
      createOllama({
        baseUrl: config.ollamaUrl,
        chatModel: config.ollamaChatModel,
        embedModel: config.ollamaEmbedModel,
        numCtx: DEFAULT_OLLAMA.numCtx ?? 16_384,
      }),
    [config.ollamaUrl, config.ollamaChatModel, config.ollamaEmbedModel],
  );
  const claude = useMemo(
    () => (config.claudeApiKey ? createClaude({ apiKey: config.claudeApiKey, model: config.claudeModel }) : null),
    [config.claudeApiKey, config.claudeModel],
  );
  const cacheKey = `${config.ollamaUrl}|${config.ollamaChatModel}|${config.ollamaEmbedModel}`;
  const [ollamaStatus, setStatus] = useState<OllamaStatus | null>(() => statusCache.get(cacheKey)?.status ?? null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const cached = statusCache.get(cacheKey);
      if (cached && Date.now() - cached.at < 10_000 && tick === 0) return setStatus(cached.status);
      const status = await ollama.status();
      statusCache.set(cacheKey, { at: Date.now(), status });
      if (!cancelled) setStatus(status);
    };
    void check();
    const t = setInterval(() => void check(), 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [ollama, cacheKey, tick]);

  return {
    config,
    ollama,
    claude,
    ollamaStatus,
    availability: {
      localOnly: config.localOnly,
      ollamaChat: !!ollamaStatus?.reachable && ollamaStatus.hasChatModel,
      ollamaEmbed: !!ollamaStatus?.reachable && ollamaStatus.hasEmbedModel,
      claude: !!claude,
    },
    refresh: () => setTick((t) => t + 1),
  };
};

/** Everything searchable, as knowledge docs. */
export const useKnowledge = () => {
  const [contacts, facts, insights, interactions, transcripts, needs] = useQueries([
    contactsQuery,
    factsQuery,
    insightsQuery,
    interactionsQuery,
    transcriptsQuery,
    needsQuery,
  ]);
  return useMemo(() => {
    const docs: KnowledgeDoc[] = [
      ...insights.map((i) => ({ key: `insight:${i.id}`, kind: "insight" as const, contactId: i.contactId, text: i.text, topic: i.topic ?? null, isPrivate: false })),
      ...facts.map((f) => ({ key: `fact:${f.id}`, kind: "fact" as const, contactId: f.contactId, text: f.text, isPrivate: f.isPrivate === sqliteTrue })),
      ...interactions.flatMap((i) => (i.notes ? [{ key: `note:${i.id}`, kind: "note" as const, contactId: i.contactId, text: i.notes, isPrivate: false }] : [])),
      ...transcripts.flatMap((t) => (t.summary ? [{ key: `summary:${t.id}`, kind: "summary" as const, contactId: t.contactId, text: t.summary, isPrivate: false }] : [])),
      ...needs.map((n) => ({ key: `need:${n.id}`, kind: "need" as const, contactId: n.contactId, text: n.text, isPrivate: false })),
      ...contacts.flatMap((c) => (c.research ? [{ key: `research:${c.id}`, kind: "research" as const, contactId: c.id, text: c.research, isPrivate: false }] : [])),
    ];
    const experts = contacts.map((c) => ({
      contactId: c.id,
      name: c.name,
      expertise: c.expertise ?? null,
      title: c.title ?? null,
      company: c.company ?? null,
    }));
    const people = contacts.map((c) => ({ id: c.id, name: c.name, company: c.company ?? null }));
    return { docs, experts, people, contacts, insights };
  }, [contacts, facts, insights, interactions, transcripts, needs]);
};

const EMBED_BATCH = 16;
const MAX_EMBED_CHARS = 6_000;

/**
 * Keeps local embeddings of every doc up to date (on this device only) while
 * Ollama's embedding model is available, and returns them for search.
 */
export const useEmbeddingIndex = (ai: Ai, docs: ReadonlyArray<KnowledgeDoc>) => {
  const rows = useQuery(embeddingsQuery);
  const { upsert } = useEvolu();
  const running = useRef(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const model = ai.config.ollamaEmbedModel;

  const { vectors, stale } = useMemo(() => {
    const byKey = new Map<string, (typeof rows)[number]>(rows.map((r) => [r.docKey, r]));
    const vectors = new Map<string, number[]>();
    const stale: KnowledgeDoc[] = [];
    for (const d of docs) {
      const r = byKey.get(d.key);
      const hash = textHash(embeddingText(d));
      if (r && r.model === model && r.hash === hash) vectors.set(d.key, unpackVector(r.vector));
      else stale.push(d);
    }
    return { vectors, stale };
  }, [rows, docs, model]);

  useEffect(() => {
    if (!ai.availability.ollamaEmbed || stale.length === 0 || running.current) return;
    running.current = true;
    const todo = [...stale];
    void (async () => {
      try {
        for (let i = 0; i < todo.length; i += EMBED_BATCH) {
          setProgress({ done: i, total: todo.length });
          const batch = todo.slice(i, i + EMBED_BATCH);
          const vecs = await ai.ollama.embed(batch.map((d) => embeddingText(d).slice(0, MAX_EMBED_CHARS)));
          batch.forEach((d, j) => {
            const v = vecs[j];
            const docKey = NonEmptyTrimmedString1000.orNull(d.key);
            const vector = v ? VectorText.orNull(packVector(v)) : null;
            const hash = NonEmptyTrimmedString100.orNull(textHash(embeddingText(d)));
            const m = NonEmptyTrimmedString100.orNull(model);
            if (docKey && vector && hash && m)
              upsert("_embedding", { id: EmbeddingId.orThrow(createIdFromString(d.key)), docKey, model: m, hash, vector });
          });
        }
      } catch (e) {
        console.warn("Embedding failed", e);
      } finally {
        running.current = false;
        setProgress(null);
      }
    })();
  }, [ai.availability.ollamaEmbed, ai.ollama, stale, upsert, model]);

  return { vectors, progress, pending: stale.length };
};
