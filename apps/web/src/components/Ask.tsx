import {
  AskAnswer,
  buildAskPrompt,
  buildWisdomPrompt,
  describeClaudeError,
  rankByEmbedding,
  rankByKeywords,
  restore,
  whoWouldKnow,
  WisdomSynthesis,
  type Candidate,
  type OutputSchema,
  type PreparedPrompt,
  type ScoredDoc,
} from "@networking-app/core/ai";
import { useMemo, useState, type FC, type FormEvent } from "react";
import { useAi, useEmbeddingIndex, useKnowledge, type Ai } from "../ai.ts";
import { useNav } from "../nav.tsx";
import { SendPreview, useRoute } from "./AiSettings.tsx";
import { Button, Card, inputClass, Muted } from "./ui.tsx";

const KIND_LABELS = { insight: "Advice", fact: "Fact", note: "Note", summary: "Conversation", need: "Needs", research: "Research" } as const;

/** Run a prepared prompt on whichever model the route picked; names are restored on-device. */
const runPrepared = async <T,>(
  ai: Ai,
  provider: "claude" | "ollama",
  prepared: PreparedPrompt,
  schema: OutputSchema<T>,
): Promise<T> =>
  provider === "claude" && ai.claude
    ? ai.claude.json(prepared.system, prepared.user, schema, { effort: "medium" })
    : ai.ollama.chatJson(prepared.system, prepared.user, schema);

export const Ask: FC = () => {
  const ai = useAi();
  const k = useKnowledge();
  const index = useEmbeddingIndex(ai, k.docs);
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<{ q: string; docs: ScoredDoc[]; candidates: Candidate[] } | null>(null);
  const [searching, setSearching] = useState(false);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    let docs: ScoredDoc[] = [];
    try {
      if (ai.availability.ollamaEmbed && index.vectors.size > 0) {
        const [vec] = await ai.ollama.embed([q]);
        if (vec) docs = rankByEmbedding(vec, k.docs, index.vectors);
      }
    } catch (err) {
      console.warn("Semantic search failed; using keywords", err);
    }
    // Keyword matches catch exact terms embeddings can miss.
    const seen = new Set(docs.map((d) => d.doc.key));
    for (const d of rankByKeywords(q, k.docs)) if (!seen.has(d.doc.key)) docs.push({ doc: d.doc, score: d.score * 0.6 });
    docs.sort((a, b) => b.score - a.score);
    docs = docs.slice(0, 12);
    setSubmitted({ q, docs, candidates: whoWouldKnow(q, k.experts, docs) });
    setSearching(false);
  };

  return (
    <div className="space-y-4">
      <Card>
        <form onSubmit={(e) => void search(e)} className="space-y-2">
          <label className="block text-sm font-medium" htmlFor="ask">Ask your network</label>
          <textarea
            id="ask"
            className={inputClass}
            rows={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="A question (“How should I price a B2B pilot?”) or a problem (“I need a CTO”)"
          />
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" disabled={searching}>{searching ? "Searching…" : "Search"}</Button>
            <span className="text-xs text-slate-500">
              {index.progress
                ? `Indexing ${index.progress.done}/${index.progress.total} notes locally…`
                : ai.availability.ollamaEmbed
                  ? `Semantic search on (${index.vectors.size} notes indexed on this device)`
                  : "Keyword search (start Ollama for semantic search)"}
            </span>
          </div>
        </form>
      </Card>

      {submitted && <Results key={submitted.q} ai={ai} q={submitted.q} docs={submitted.docs} candidates={submitted.candidates} />}

      <Wisdom ai={ai} />
    </div>
  );
};

const Results: FC<{ ai: Ai; q: string; docs: ScoredDoc[]; candidates: Candidate[] }> = ({ ai, q, docs, candidates }) => {
  const k = useKnowledge();
  const nav = useNav();
  const route = useRoute(ai, "ask");
  const nameOf = (id: string) => k.contacts.find((c) => c.id === id)?.name ?? "Someone";
  const prepared = useMemo(
    () => buildAskPrompt({ question: q, docs, candidates, experts: k.experts, people: k.people }),
    [q, docs, candidates, k.experts, k.people],
  );
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const askAi = async () => {
    if (!route.ok) return;
    setBusy(true);
    setError(null);
    try {
      setAnswer(await runPrepared(ai, route.provider, prepared, AskAnswer));
    } catch (e) {
      setError(describeClaudeError(e));
    } finally {
      setBusy(false);
    }
  };
  const r = (s: string) => restore(s, prepared.pseudonyms);
  const idOfToken = (token: string) => prepared.pseudonyms.byToken.get(token.trim())?.id ?? null;

  return (
    <>
      <Card>
        <h3 className="mb-2 text-sm font-medium">Already said in your notes</h3>
        {docs.length === 0 ? (
          <Muted>Nothing in your notes matches yet.</Muted>
        ) : (
          <ul className="space-y-2">
            {docs.slice(0, 6).map((d) => (
              <li key={d.doc.key} className="text-sm">
                <button className="font-medium text-sky-700 hover:underline dark:text-sky-400" onClick={() => nav.openContact(d.doc.contactId)}>
                  {nameOf(d.doc.contactId)}
                </button>{" "}
                <span className="text-xs text-slate-500">
                  {KIND_LABELS[d.doc.kind]}
                  {d.doc.topic ? ` · ${d.doc.topic}` : ""}
                  {d.doc.isPrivate ? " · private" : ""}
                </span>
                <p className="line-clamp-3 text-slate-700 dark:text-slate-300">{d.doc.text}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="mb-2 text-sm font-medium">Who would know</h3>
        {candidates.length === 0 ? (
          <Muted>No one stands out yet. Add expertise to contacts, or analyze more conversations.</Muted>
        ) : (
          <ul className="space-y-2">
            {candidates.map((c) => (
              <li key={c.contactId} className="text-sm">
                <button className="font-medium text-sky-700 hover:underline dark:text-sky-400" onClick={() => nav.openContact(c.contactId)}>
                  {nameOf(c.contactId)}
                </button>
                <p className="text-slate-600 dark:text-slate-400">{c.reasons.join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">AI answer</h3>
          {!answer && <Button variant="primary" disabled={!route.ok || busy} onClick={() => void askAi()}>{busy ? "Thinking…" : "Answer from my notes"}</Button>}
        </div>
        <div className="mt-1">
          <SendPreview route={route} payload={`${prepared.system}\n\n---\n\n${prepared.user}`} />
        </div>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        {answer && (
          <div className="mt-3 space-y-3 text-sm">
            <p className="whitespace-pre-wrap">{r(answer.answer)}</p>
            {answer.whoToAsk.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">Who to ask</p>
                <ul className="space-y-2">
                  {answer.whoToAsk.map((w, i) => {
                    const id = idOfToken(w.person);
                    return (
                      <li key={i}>
                        {id ? (
                          <button className="font-medium text-sky-700 hover:underline dark:text-sky-400" onClick={() => nav.openContact(id)}>
                            {r(w.person)}
                          </button>
                        ) : (
                          <span className="font-medium">{r(w.person)}</span>
                        )}
                        <span className="text-slate-600 dark:text-slate-400"> · {r(w.why)}</span>
                        <p className="mt-0.5 rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                          {r(w.suggestedQuestion)}{" "}
                          <button
                            className="text-xs text-sky-700 underline dark:text-sky-400"
                            onClick={() =>
                              void navigator.clipboard.writeText(r(w.suggestedQuestion)).then(() => {
                                setCopied(i);
                                setTimeout(() => setCopied(null), 1500);
                              })
                            }
                          >
                            {copied === i ? "Copied ✓" : "Copy"}
                          </button>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </>
  );
};

/** The wisdom library: everyone's advice, grouped by topic, combinable with AI. */
const Wisdom: FC<{ ai: Ai }> = ({ ai }) => {
  const k = useKnowledge();
  const nav = useNav();
  const route = useRoute(ai, "wisdom");
  const [topic, setTopic] = useState<string | null>(null);
  const [result, setResult] = useState<{ topic: string; synthesis: WisdomSynthesis; prepared: PreparedPrompt } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const topics = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of k.insights) {
      const t = i.topic ?? "general";
      m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [k.insights]);

  const selected = topic ? k.insights.filter((i) => (i.topic ?? "general") === topic) : [];
  const nameOf = (id: string) => k.contacts.find((c) => c.id === id)?.name ?? "Someone";
  const prepared = useMemo(
    () =>
      topic
        ? buildWisdomPrompt({
            topic,
            insights: selected.map((i) => ({ contactId: i.contactId, text: i.text, quote: i.quote ?? null })),
            people: k.people,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topic, k.insights, k.people],
  );

  const combine = async () => {
    if (!route.ok || !prepared || !topic) return;
    setBusy(true);
    setError(null);
    try {
      setResult({ topic, synthesis: await runPrepared(ai, route.provider, prepared, WisdomSynthesis), prepared });
    } catch (e) {
      setError(describeClaudeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h3 className="text-sm font-medium">Wisdom library</h3>
      {topics.length === 0 ? (
        <Muted>Advice people share shows up here, by topic, when you analyze transcripts.</Muted>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {topics.map(([t, n]) => (
            <button
              key={t}
              onClick={() => {
                setTopic(t === topic ? null : t);
                setResult(null);
              }}
              className={`rounded-full px-2.5 py-0.5 text-sm ring-1 ${t === topic ? "bg-slate-900 text-white ring-slate-900 dark:bg-sky-500 dark:text-slate-950" : "ring-slate-300 dark:ring-slate-700"}`}
            >
              {t} <span className="opacity-60">{n}</span>
            </button>
          ))}
        </div>
      )}
      {topic && (
        <div className="mt-3 space-y-2">
          <ul className="space-y-1.5 text-sm">
            {selected.map((i) => (
              <li key={i.id}>
                <button className="font-medium text-sky-700 hover:underline dark:text-sky-400" onClick={() => nav.openContact(i.contactId)}>
                  {nameOf(i.contactId)}
                </button>
                : {i.text}
              </li>
            ))}
          </ul>
          {selected.length >= 2 && !result && (
            <div className="space-y-1">
              <Button variant="primary" disabled={!route.ok || busy} onClick={() => void combine()}>
                {busy ? "Combining…" : "Combine everyone's advice"}
              </Button>
              {prepared && <SendPreview route={route} payload={`${prepared.system}\n\n---\n\n${prepared.user}`} />}
            </div>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
          {result && result.topic === topic && (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
              {result.synthesis.principles.map((p, i) => (
                <div key={i}>
                  <p className="font-medium">{restore(p.title, result.prepared.pseudonyms)}</p>
                  <p className="text-slate-700 dark:text-slate-300">{restore(p.explanation, result.prepared.pseudonyms)}</p>
                </div>
              ))}
              {result.synthesis.tensions.length > 0 && (
                <div>
                  <p className="font-medium">Where people disagree</p>
                  <ul className="list-disc pl-5 text-slate-700 dark:text-slate-300">
                    {result.synthesis.tensions.map((t, i) => <li key={i}>{restore(t, result.prepared.pseudonyms)}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
};
