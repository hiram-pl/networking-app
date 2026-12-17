import { NonEmptyTrimmedString100, NonEmptyTrimmedString1000, sqliteFalse, sqliteTrue } from "@evolu/common";
import {
  buildTranscriptPrompt,
  chunkText,
  cleanTranscript,
  mergeAnalyses,
  TranscriptAnalysis,
} from "@networking-app/core/ai";
import { parseTags } from "@networking-app/core";
import { useState, type FC, type FormEvent, type ReactNode } from "react";
import { useAi } from "../ai.ts";
import {
  insightsQuery,
  isoFromDate,
  LongText,
  TranscriptText,
  transcriptsQuery,
  transcriptTextQuery,
  useEvolu,
  useQuery,
  type ContactRow,
  type TranscriptRow,
} from "../db.ts";
import { SendPreview, useRoute } from "./AiSettings.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const s1000 = (v: string) => NonEmptyTrimmedString1000.orNull(v.trim().slice(0, 1000));
const s100 = (v: string) => NonEmptyTrimmedString100.orNull(v.trim().slice(0, 100));

export const TranscriptsSection: FC<{ contact: ContactRow }> = ({ contact }) => {
  const all = useQuery(transcriptsQuery);
  const transcripts = all.filter((t) => t.contactId === contact.id);
  const [adding, setAdding] = useState(false);
  const [analyzing, setAnalyzing] = useState<TranscriptRow | null>(null);

  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-medium">Transcripts</h3>
        {!adding && <Button onClick={() => setAdding(true)}>Add transcript</Button>}
      </div>
      {adding && <AddTranscript contact={contact} onDone={() => setAdding(false)} />}
      {analyzing && <Analyze contact={contact} transcript={analyzing} onDone={() => setAnalyzing(null)} />}
      {transcripts.length === 0 && !adding ? (
        <Muted>Paste or upload a meeting transcript. It&apos;s analyzed by the model on this computer only.</Muted>
      ) : (
        <ul className="mt-2 space-y-2">
          {transcripts.map((t) => (
            <TranscriptItem key={t.id} t={t} onAnalyze={() => setAnalyzing(t)} busy={analyzing?.id === t.id} />
          ))}
        </ul>
      )}
    </Card>
  );
};

const TranscriptItem: FC<{ t: TranscriptRow; onAnalyze: () => void; busy: boolean }> = ({ t, onAnalyze, busy }) => {
  const { update } = useEvolu();
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-lg p-2 ring-1 ring-slate-200 dark:ring-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          <span className="font-medium">{t.title ?? "Conversation"}</span>{" "}
          <span className="text-slate-500">· {new Date(t.at).toLocaleDateString()}</span>
          {t.analyzedAt ? <span className="text-emerald-700 dark:text-emerald-400"> · analyzed</span> : null}
        </span>
        <div className="flex gap-1.5">
          {!busy && <Button onClick={onAnalyze}>{t.analyzedAt ? "Re-analyze" : "Analyze"}</Button>}
          <Button onClick={() => setOpen(!open)}>{open ? "Hide" : "Read"}</Button>
          <Button
            variant="danger"
            onClick={() => confirm("Delete this transcript? What you saved from it stays.") && update("transcript", { id: t.id, isDeleted: sqliteTrue })}
          >
            Delete
          </Button>
        </div>
      </div>
      {t.summary && <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{t.summary}</p>}
      {open && <TranscriptText_ id={t.id} />}
    </li>
  );
};

const TranscriptText_: FC<{ id: TranscriptRow["id"] }> = ({ id }) => {
  const rows = useQuery(transcriptTextQuery(id));
  return (
    <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-slate-50 p-2 text-xs whitespace-pre-wrap dark:bg-slate-800">
      {rows[0]?.text ?? ""}
    </pre>
  );
};

const todayInput = () => new Date().toISOString().slice(0, 10);

const AddTranscript: FC<{ contact: ContactRow; onDone: () => void }> = ({ contact, onDone }) => {
  const { insert } = useEvolu();
  const [date, setDate] = useState(todayInput);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const cleaned = cleanTranscript(text);
    const parsed = TranscriptText.fromUnknown(cleaned);
    if (!parsed.ok)
      return setError(cleaned ? "That transcript is too long (max about 200,000 characters). Split it in two." : "Paste a transcript first.");
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    insert("transcript", {
      contactId: contact.id,
      at: isoFromDate(new Date(y, m - 1, d, 12)),
      title: title.trim() ? s100(title) : null,
      text: parsed.value,
      summary: null,
      analyzedAt: null,
    });
    onDone();
  };

  return (
    <div className="mb-3 grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date">
          <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Title (optional)">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Coffee chat" />
        </Field>
      </div>
      <Field label="Transcript">
        <textarea
          className={inputClass}
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a transcript (plain text, or .vtt/.srt from Zoom, Meet, Otter…)"
        />
      </Field>
      <input
        type="file"
        accept=".txt,.vtt,.srt,.md,text/plain"
        className="text-sm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void file.text().then(setText);
        }}
      />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button variant="primary" onClick={save}>Save transcript</Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
};

type Keep<T> = T & { keep: boolean };

const Analyze: FC<{ contact: ContactRow; transcript: TranscriptRow; onDone: () => void }> = ({ contact, transcript, onDone }) => {
  const ai = useAi();
  const route = useRoute(ai, "analyzeTranscript");
  const evolu = useEvolu();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TranscriptAnalysis | null>(null);

  const run = async () => {
    setError(null);
    try {
      const [row] = await evolu.loadQuery(transcriptTextQuery(transcript.id));
      if (!row) throw new Error("Transcript not found.");
      const chunks = chunkText(row.text);
      const parts: TranscriptAnalysis[] = [];
      for (const [index, chunk] of chunks.entries()) {
        setProgress(chunks.length > 1 ? `Reading part ${index + 1} of ${chunks.length}…` : "Reading the transcript…");
        const p = buildTranscriptPrompt({ contactName: contact.name, transcript: chunk, part: { index, total: chunks.length } });
        parts.push(await ai.ollama.chatJson(p.system, p.user, TranscriptAnalysis));
      }
      const merged = mergeAnalyses(parts);
      if (parts.length > 1) {
        setProgress("Summarizing…");
        merged.summary = await ai.ollama.chat(
          "Combine these partial summaries of one conversation into a single 3-6 sentence summary. Output only the summary.",
          parts.map((p) => p.summary).join("\n\n"),
        );
      }
      setResult(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="mb-3 rounded-lg bg-sky-50 p-3 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:ring-sky-900">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">Analyze “{transcript.title ?? "Conversation"}”</h4>
        <Button onClick={onDone}>Close</Button>
      </div>
      <SendPreview route={route} />
      {!result && route.ok && (
        <div className="mt-2 flex items-center gap-2">
          <Button variant="primary" disabled={!!progress} onClick={() => void run()}>
            {progress ?? "Analyze on this computer"}
          </Button>
          {progress && <span className="text-xs text-slate-500">A local 8B model takes a minute or two.</span>}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {result && <Review contact={contact} transcript={transcript} result={result} onSaved={onDone} />}
    </div>
  );
};

const ReviewGroup: FC<{ title: string; empty?: boolean; children: ReactNode }> = ({ title, empty, children }) =>
  empty ? null : (
    <div>
      <p className="mt-3 mb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">{title}</p>
      <ul className="space-y-1">{children}</ul>
    </div>
  );

const Check: FC<{ checked: boolean; onChange: (v: boolean) => void; children: ReactNode }> = ({ checked, onChange, children }) => (
  <li className="flex items-start gap-2 text-sm">
    <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <div className="flex-1">{children}</div>
  </li>
);

/** You decide what to keep: nothing is saved until you press Save. */
const Review: FC<{ contact: ContactRow; transcript: TranscriptRow; result: TranscriptAnalysis; onSaved: () => void }> = ({
  contact,
  transcript,
  result,
  onSaved,
}) => {
  const { insert, update } = useEvolu();
  const keepAll = <T,>(xs: ReadonlyArray<T>): Array<Keep<T>> => xs.map((x) => ({ ...x, keep: true }));
  const [summary, setSummary] = useState(result.summary);
  const [facts, setFacts] = useState(() => keepAll(result.facts.map((f) => ({ text: f.text, isPrivate: f.sensitive }))));
  const [needs, setNeeds] = useState(() => keepAll(result.needs.map((text) => ({ text }))));
  const existing = parseTags(contact.expertise);
  const [expertise, setExpertise] = useState(() => keepAll(result.expertise.filter((e) => !existing.has(e)).map((text) => ({ text }))));
  const [advice, setAdvice] = useState(() => keepAll(result.advice));
  const [actions, setActions] = useState(() => result.actionItems.map((a) => ({ ...a, keep: a.owner !== "them" })));
  const [logMeeting, setLogMeeting] = useState(!transcript.analyzedAt);

  const setAt = <T,>(set: (f: (xs: T[]) => T[]) => void, i: number, patch: Partial<T>) =>
    set((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = () => {
    for (const f of facts.filter((x) => x.keep)) {
      const text = s1000(f.text);
      if (text) insert("fact", { contactId: contact.id, text, isPrivate: f.isPrivate ? sqliteTrue : sqliteFalse });
    }
    for (const n of needs.filter((x) => x.keep)) {
      const text = s1000(n.text);
      if (text) insert("need", { contactId: contact.id, text, tags: null, resolved: sqliteFalse });
    }
    for (const a of advice.filter((x) => x.keep)) {
      const text = s1000(a.text);
      if (text)
        insert("insight", {
          contactId: contact.id,
          topic: a.topic.trim() ? s100(a.topic.toLowerCase()) : null,
          text,
          quote: a.quote.trim() ? s1000(a.quote) : null,
          transcriptId: transcript.id,
        });
    }
    const due = isoFromDate(new Date(Date.now() + 2 * 864e5));
    for (const a of actions.filter((x) => x.keep)) {
      const description = s1000(a.owner === "them" ? `Check in: ${contact.name} said they'd ${a.text}` : a.text);
      if (description) insert("followUp", { contactId: contact.id, dueAt: due, description, done: sqliteFalse });
    }
    const newTags = expertise.filter((x) => x.keep).map((x) => x.text);
    if (newTags.length) {
      const merged = s1000([...existing, ...newTags].join(", "));
      if (merged) update("contact", { id: contact.id, expertise: merged });
    }
    const sum = summary.trim() ? LongText.orNull(summary.trim().slice(0, 20_000)) : null;
    update("transcript", { id: transcript.id, summary: sum, analyzedAt: isoFromDate(new Date()) });
    if (logMeeting)
      insert("interaction", {
        contactId: contact.id,
        at: transcript.at,
        purpose: "meeting",
        initiatedByMe: sqliteTrue,
        gotReply: sqliteTrue,
        notes: sum,
      });
    onSaved();
  };

  return (
    <div className="mt-2">
      <Muted>Review what the local model found. Only what you keep is saved.</Muted>
      <p className="mt-3 mb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">Summary</p>
      <textarea className={inputClass} rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />

      <ReviewGroup title="Things to remember about them" empty={facts.length === 0}>
        {facts.map((f, i) => (
          <Check key={i} checked={f.keep} onChange={(keep) => setAt(setFacts, i, { keep })}>
            {f.text}{" "}
            <button
              className={`ml-1 rounded px-1.5 text-xs ring-1 ${f.isPrivate ? "bg-amber-100 ring-amber-300 dark:bg-amber-900/50" : "ring-slate-300 dark:ring-slate-700"}`}
              onClick={() => setAt(setFacts, i, { isPrivate: !f.isPrivate })}
              title="Private facts are never mentioned in drafts and never sent to cloud AI"
            >
              {f.isPrivate ? "private" : "safe to mention"}
            </button>
          </Check>
        ))}
      </ReviewGroup>

      <ReviewGroup title="What they need" empty={needs.length === 0}>
        {needs.map((n, i) => (
          <Check key={i} checked={n.keep} onChange={(keep) => setAt(setNeeds, i, { keep })}>{n.text}</Check>
        ))}
      </ReviewGroup>

      <ReviewGroup title="Advice they shared (wisdom library)" empty={advice.length === 0}>
        {advice.map((a, i) => (
          <Check key={i} checked={a.keep} onChange={(keep) => setAt(setAdvice, i, { keep })}>
            <span className="mr-1 rounded bg-slate-100 px-1.5 text-xs dark:bg-slate-800">{a.topic}</span>
            {a.text}
          </Check>
        ))}
      </ReviewGroup>

      <ReviewGroup title="Expertise to add" empty={expertise.length === 0}>
        {expertise.map((e, i) => (
          <Check key={i} checked={e.keep} onChange={(keep) => setAt(setExpertise, i, { keep })}>{e.text}</Check>
        ))}
      </ReviewGroup>

      <ReviewGroup title="Follow-ups (due in 2 days)" empty={actions.length === 0}>
        {actions.map((a, i) => (
          <Check key={i} checked={a.keep} onChange={(keep) => setAt(setActions, i, { keep })}>
            <span className="text-slate-500">{a.owner === "me" ? "I" : a.owner === "them" ? "They" : "We"}:</span> {a.text}
          </Check>
        ))}
      </ReviewGroup>

      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={logMeeting} onChange={(e) => setLogMeeting(e.target.checked)} />
        Log this conversation as a meeting on {new Date(transcript.at).toLocaleDateString()}
      </label>

      <div className="mt-3">
        <Button variant="primary" onClick={save}>Save selected</Button>
      </div>
    </div>
  );
};

/** Advice this person shared: from transcripts, or added by hand after a chat. */
export const AdviceSection: FC<{ contactId: ContactRow["id"] }> = ({ contactId }) => {
  const all = useQuery(insightsQuery);
  const advice = all.filter((i) => i.contactId === contactId);
  const { insert, update } = useEvolu();
  const [topic, setTopic] = useState("");
  const [text, setText] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = s1000(text);
    if (!t) return;
    insert("insight", { contactId, topic: topic.trim() ? s100(topic.toLowerCase()) : null, text: t, quote: null, transcriptId: null });
    setText("");
  };
  return (
    <Card>
      <h3 className="mb-1 text-sm font-medium">Advice they&apos;ve shared</h3>
      <Muted>Feeds the wisdom library and Ask.</Muted>
      {advice.length > 0 && (
        <ul className="mt-2 space-y-1">
          {advice.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-2 text-sm">
              <span>
                {a.topic && <span className="mr-1 rounded bg-slate-100 px-1.5 text-xs dark:bg-slate-800">{a.topic}</span>}
                {a.text}
              </span>
              <button className="text-xs text-slate-500 hover:text-red-600" onClick={() => update("insight", { id: a.id, isDeleted: sqliteTrue })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-2 flex gap-2">
        <input className={`${inputClass} w-32`} placeholder="topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
        <input className={`${inputClass} flex-1`} placeholder="e.g. Talk to 20 customers before writing code" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit">Add</Button>
      </form>
    </Card>
  );
};
