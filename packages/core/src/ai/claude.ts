import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { parseJsonOutput, toStrictJsonSchema } from "./schema.ts";

export interface ClaudeConfig {
  /** The user's own API key, stored only on their device. */
  readonly apiKey: string;
  readonly model: string;
}

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

/** Server-side refusal fallback (beta): on a policy decline the API retries on a suitable model. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export class ClaudeRefusalError extends Error {}

/**
 * A Claude client that runs on the user's device and calls the API directly
 * with their own key, so no server of ours ever sees the text. (That's why
 * `dangerouslyAllowBrowser` is set: the key is the user's own, entered by them,
 * kept on their device.)
 */
export const createClaude = (config: ClaudeConfig) => {
  const client = new Anthropic({ apiKey: config.apiKey, dangerouslyAllowBrowser: true });

  const textOf = (content: ReadonlyArray<Anthropic.Beta.BetaContentBlock>) =>
    content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

  /** Structured JSON output for reasoning tasks over (already pseudonymized) text. */
  const json = async <T>(
    system: string,
    user: string,
    schema: z.ZodType<T>,
    opts: { effort?: "low" | "medium" | "high"; signal?: AbortSignal } = {},
  ): Promise<T> => {
    const response = await client.beta.messages.create(
      {
        model: config.model,
        max_tokens: 16_000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: {
          effort: opts.effort ?? "medium",
          format: { type: "json_schema", schema: toStrictJsonSchema(schema) },
        },
        system,
        messages: [{ role: "user", content: user }],
      },
      opts.signal ? { signal: opts.signal } : {},
    );
    if (response.stop_reason === "refusal") throw new ClaudeRefusalError("Claude declined this request.");
    return parseJsonOutput(textOf(response.content), schema);
  };

  /** Web research about a person (sends only what's in `query`). Streams to avoid timeouts. */
  const research = async (system: string, query: string, signal?: AbortSignal): Promise<string> => {
    const stream = client.beta.messages.stream(
      {
        model: config.model,
        max_tokens: 32_000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system,
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 8 }],
        messages: [{ role: "user", content: query }],
      },
      signal ? { signal } : {},
    );
    const response = await stream.finalMessage();
    if (response.stop_reason === "refusal") throw new ClaudeRefusalError("Claude declined this request.");
    return textOf(response.content);
  };

  /** Cheap check that the key works (lists models; no tokens billed). */
  const check = async (): Promise<boolean> => {
    await client.models.retrieve(config.model);
    return true;
  };

  return { config, json, research, check };
};

export type Claude = ReturnType<typeof createClaude>;

/** A user-facing message for API errors, using the SDK's typed errors. */
export const describeClaudeError = (e: unknown): string => {
  if (e instanceof ClaudeRefusalError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return "Your Claude API key was rejected. Check it on the Me tab.";
  if (e instanceof Anthropic.PermissionDeniedError) return "Your API key doesn't have access to this model.";
  if (e instanceof Anthropic.RateLimitError) return "Rate limited by the Claude API. Try again in a minute.";
  if (e instanceof Anthropic.BadRequestError) return `Claude API rejected the request: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach the Claude API. Check your connection.";
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status}: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
};
