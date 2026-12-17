/**
 * Decides which model handles each AI task, and what (if anything) leaves the device.
 *
 * Rules:
 * - Raw transcripts and embeddings are local-only (Ollama). They never go to the cloud.
 * - Reasoning over your notes (ask, wisdom) prefers Claude, but only with
 *   pseudonymized, scrubbed, non-private text. With "local only" on, Ollama does it.
 * - Web research needs Claude's web search and sends only public identifiers
 *   (name, title, company, city, public URLs).
 */

export type AiTask = "analyzeTranscript" | "embed" | "ask" | "wisdom" | "draft" | "research";

export interface AiAvailability {
  /** User switch: nothing goes to the cloud. */
  readonly localOnly: boolean;
  /** Ollama reachable with its chat model. */
  readonly ollamaChat: boolean;
  /** Ollama reachable with its embedding model. */
  readonly ollamaEmbed: boolean;
  /** A Claude API key is saved on this device. */
  readonly claude: boolean;
}

/** What leaves the device for a route. */
export type DataSent = "nothing" | "pseudonymizedNotes" | "publicIdentifiers";

export type Route =
  | { readonly ok: true; readonly provider: "ollama" | "claude"; readonly dataSent: DataSent }
  | { readonly ok: false; readonly why: string };

export const DATA_SENT_LABELS: Record<DataSent, string> = {
  nothing: "Runs on this computer. Nothing leaves it.",
  pseudonymizedNotes:
    "Sends notes to Claude with names replaced by [P1], [P2]…, emails and phone numbers removed, and private facts left out.",
  publicIdentifiers: "Sends only the person's name, title, company, city and public links to Claude for a web search.",
};

const local = { ok: true, provider: "ollama", dataSent: "nothing" } as const;

export const routeTask = (task: AiTask, a: AiAvailability): Route => {
  const cloudOk = a.claude && !a.localOnly;
  switch (task) {
    case "analyzeTranscript":
      return a.ollamaChat
        ? local
        : { ok: false, why: "Transcript analysis runs only on this computer: start Ollama with its chat model." };
    case "embed":
      return a.ollamaEmbed ? local : { ok: false, why: "Semantic search needs Ollama's embedding model." };
    case "ask":
    case "wisdom":
    case "draft":
      if (cloudOk) return { ok: true, provider: "claude", dataSent: "pseudonymizedNotes" };
      if (a.ollamaChat) return local;
      return {
        ok: false,
        why: a.localOnly
          ? "Local-only mode is on and Ollama isn't running."
          : "Add a Claude API key or start Ollama on the Me tab.",
      };
    case "research":
      if (cloudOk) return { ok: true, provider: "claude", dataSent: "publicIdentifiers" };
      return {
        ok: false,
        why: a.localOnly ? "Web research needs Claude, and local-only mode is on." : "Web research needs a Claude API key (Me tab).",
      };
  }
};
