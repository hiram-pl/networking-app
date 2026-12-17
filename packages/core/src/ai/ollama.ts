import type { z } from "zod";
import { parseJsonOutput, toStrictJsonSchema } from "./schema.ts";

export interface OllamaConfig {
  readonly baseUrl: string;
  readonly chatModel: string;
  readonly embedModel: string;
  /** Context window to request; transcripts are chunked to fit. */
  readonly numCtx?: number;
  readonly fetch?: typeof fetch;
}

export const DEFAULT_OLLAMA: OllamaConfig = {
  baseUrl: "http://127.0.0.1:11434",
  chatModel: "qwen3:8b",
  embedModel: "nomic-embed-text",
  numCtx: 16_384,
};

export interface OllamaStatus {
  readonly reachable: boolean;
  readonly hasChatModel: boolean;
  readonly hasEmbedModel: boolean;
  readonly error?: string;
}

/** A client for a local Ollama server. Nothing leaves this machine. */
export const createOllama = (config: OllamaConfig) => {
  const f = config.fetch ?? fetch.bind(globalThis);
  const url = (path: string) => `${config.baseUrl.replace(/\/$/, "")}${path}`;

  const post = async <T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> => {
    const res = await f(url(path), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) throw new Error(`Ollama ${path} failed: ${res.status} ${await res.text().catch(() => "")}`);
    return (await res.json()) as T;
  };

  const status = async (): Promise<OllamaStatus> => {
    try {
      const res = await f(url("/api/tags"));
      if (!res.ok) return { reachable: false, hasChatModel: false, hasEmbedModel: false, error: `HTTP ${res.status}` };
      const { models } = (await res.json()) as { models: Array<{ name: string; model?: string }> };
      const names = new Set(models.flatMap((m) => [m.name, m.model ?? m.name]));
      const has = (n: string) => names.has(n) || names.has(`${n}:latest`);
      return { reachable: true, hasChatModel: has(config.chatModel), hasEmbedModel: has(config.embedModel) };
    } catch (e) {
      return { reachable: false, hasChatModel: false, hasEmbedModel: false, error: e instanceof Error ? e.message : String(e) };
    }
  };

  /** Structured JSON output, validated; retries once on invalid output. */
  const chatJson = async <T>(
    system: string,
    user: string,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<T> => {
    const format = toStrictJsonSchema(schema);
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await post<{ message: { content: string } }>(
        "/api/chat",
        {
          model: config.chatModel,
          stream: false,
          think: false,
          format,
          options: { temperature: 0, num_ctx: config.numCtx ?? 16_384 },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        },
        signal,
      );
      try {
        return parseJsonOutput(res.message.content, schema);
      } catch (e) {
        lastError = e;
      }
    }
    throw new Error(`Local model returned invalid output: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
  };

  /** Plain-text chat (e.g. summarizing summaries). */
  const chat = async (system: string, user: string, signal?: AbortSignal): Promise<string> => {
    const res = await post<{ message: { content: string } }>(
      "/api/chat",
      {
        model: config.chatModel,
        stream: false,
        think: false,
        options: { temperature: 0.2, num_ctx: config.numCtx ?? 16_384 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
      signal,
    );
    return res.message.content.trim();
  };

  /** Embeddings for semantic search (batched). */
  const embed = async (texts: ReadonlyArray<string>, signal?: AbortSignal): Promise<number[][]> => {
    if (texts.length === 0) return [];
    const res = await post<{ embeddings: number[][] }>("/api/embed", { model: config.embedModel, input: texts }, signal);
    return res.embeddings;
  };

  return { config, status, chatJson, chat, embed };
};

export type Ollama = ReturnType<typeof createOllama>;
