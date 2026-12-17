import { DATA_SENT_LABELS, describeClaudeError, routeTask, type AiTask, type Route } from "@networking-app/core/ai";
import { useState, type FC, type ReactNode } from "react";
import { CLAUDE_MODELS, useAi, useSaveAiConfig, type Ai } from "../ai.ts";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const Dot: FC<{ ok: boolean | null }> = ({ ok }) => (
  <span
    className={`mr-1.5 inline-block size-2 rounded-full ${ok == null ? "bg-slate-400" : ok ? "bg-emerald-500" : "bg-red-500"}`}
  />
);

export const AiSettings: FC = () => {
  const ai = useAi();
  const save = useSaveAiConfig();
  const [key, setKey] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [test, setTest] = useState<string | null>(null);
  const c = ai.config;
  const s = ai.ollamaStatus;

  const testKey = async () => {
    if (!ai.claude) return;
    setTest("Checking…");
    try {
      await ai.claude.check();
      setTest("Key works ✓");
    } catch (e) {
      setTest(describeClaudeError(e));
    }
  };

  return (
    <Card>
      <h2 className="text-sm font-medium">AI</h2>
      <Muted>
        A local model (Ollama) reads your transcripts and builds search, on this computer. Claude handles the
        harder reasoning and web research, and only ever gets what&apos;s described below.
      </Muted>

      <div className="mt-3 space-y-3">
        <div>
          <p className="text-sm font-medium">
            <Dot ok={s ? s.reachable && s.hasChatModel : null} />
            Local model (Ollama)
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {s == null
              ? "Checking…"
              : !s.reachable
                ? `Not reachable at ${c.ollamaUrl}.`
                : [
                    s.hasChatModel ? `${c.ollamaChatModel} ready` : `${c.ollamaChatModel} not downloaded`,
                    s.hasEmbedModel ? `${c.ollamaEmbedModel} ready` : `${c.ollamaEmbedModel} not downloaded`,
                  ].join(" · ")}
          </p>
          {s && (!s.reachable || !s.hasChatModel || !s.hasEmbedModel) && (
            <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-800">
              {[
                !s.reachable && `OLLAMA_ORIGINS="${location.origin}" ollama serve`,
                !s.hasChatModel && `ollama pull ${c.ollamaChatModel}`,
                !s.hasEmbedModel && `ollama pull ${c.ollamaEmbedModel}`,
              ]
                .filter(Boolean)
                .join("\n")}
            </pre>
          )}
          <div className="mt-1.5">
            <Button onClick={ai.refresh}>Re-check</Button>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium">
            <Dot ok={ai.claude ? true : null} />
            Claude API
          </p>
          {ai.claude ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-600 dark:text-slate-400">Key saved on this device ({c.claudeApiKey?.slice(0, 7)}…)</span>
              <Button onClick={() => void testKey()}>Test</Button>
              <Button onClick={() => save({ ...c, claudeApiKey: null })}>Remove key</Button>
              {test && <span className="text-sm">{test}</span>}
            </div>
          ) : (
            <form
              className="mt-1 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (key.trim()) save({ ...c, claudeApiKey: key.trim() });
                setKey("");
              }}
            >
              <input
                className={inputClass}
                type="password"
                autoComplete="off"
                placeholder="sk-ant-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <Button type="submit" variant="primary">Save</Button>
            </form>
          )}
          <p className="mt-1 text-xs text-slate-500">
            Create a key in the Claude Console (platform.claude.com). It&apos;s stored only in this device&apos;s
            local database: never synced, never in the code. Requests go straight from this device to Anthropic,
            whose API doesn&apos;t train on your data by default.
          </p>
          <div className="mt-2">
            <Field label="Claude model">
              <select className={inputClass} value={c.claudeModel} onChange={(e) => save({ ...c, claudeModel: e.target.value })}>
                {CLAUDE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={c.localOnly} onChange={(e) => save({ ...c, localOnly: e.target.checked })} />
          <span>
            <span className="font-medium">Local only</span>: never send anything to Claude. Ask and wisdom use
            the local model; web research is off.
          </span>
        </label>

        <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          <p className="font-medium text-slate-700 dark:text-slate-300">What goes where</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>Transcripts, embeddings, search: this computer only.</li>
            <li>Ask &amp; wisdom with Claude: {DATA_SENT_LABELS.pseudonymizedNotes}</li>
            <li>Dossier research: {DATA_SENT_LABELS.publicIdentifiers}</li>
            <li>You see exactly what will be sent before anything goes.</li>
          </ul>
        </div>

        <button className="text-xs text-sky-700 underline dark:text-sky-400" onClick={() => setAdvanced(!advanced)}>
          {advanced ? "Hide" : "Show"} local model settings
        </button>
        {advanced && <OllamaFields ai={ai} />}
      </div>
    </Card>
  );
};

const OllamaFields: FC<{ ai: Ai }> = ({ ai }) => {
  const save = useSaveAiConfig();
  const [f, setF] = useState({ url: ai.config.ollamaUrl, chat: ai.config.ollamaChatModel, embed: ai.config.ollamaEmbedModel });
  return (
    <div className="grid gap-2">
      <Field label="Ollama URL">
        <input className={inputClass} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
      </Field>
      <Field label="Chat model">
        <input className={inputClass} value={f.chat} onChange={(e) => setF({ ...f, chat: e.target.value })} />
      </Field>
      <Field label="Embedding model">
        <input className={inputClass} value={f.embed} onChange={(e) => setF({ ...f, embed: e.target.value })} />
      </Field>
      <div>
        <Button onClick={() => save({ ...ai.config, ollamaUrl: f.url, ollamaChatModel: f.chat, ollamaEmbedModel: f.embed })}>
          Save local model settings
        </Button>
      </div>
    </div>
  );
};

/** Shows where a task will run and, for the cloud, exactly what will be sent. */
export const SendPreview: FC<{ route: Route; payload?: string; children?: ReactNode }> = ({ route, payload, children }) => {
  const [open, setOpen] = useState(false);
  if (!route.ok) return <p className="text-sm text-amber-700 dark:text-amber-400">{route.why}</p>;
  return (
    <div className="text-xs text-slate-500">
      <p>
        {route.provider === "claude" ? "Claude · " : "Local model · "}
        {DATA_SENT_LABELS[route.dataSent]}
        {payload && route.provider === "claude" && (
          <>
            {" "}
            <button className="text-sky-700 underline dark:text-sky-400" onClick={() => setOpen(!open)}>
              {open ? "Hide" : "See"} exactly what&apos;s sent
            </button>
          </>
        )}
      </p>
      {open && payload && (
        <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-slate-50 p-2 whitespace-pre-wrap text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {payload}
        </pre>
      )}
      {children}
    </div>
  );
};

export const useRoute = (ai: Ai, task: AiTask): Route => routeTask(task, ai.availability);
