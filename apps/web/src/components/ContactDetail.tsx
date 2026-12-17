import {
  booleanToSqliteBoolean,
  NonEmptyTrimmedString100,
  NonEmptyTrimmedString1000,
  sqliteFalse,
  sqliteTrue,
} from "@evolu/common";
import {
  addDays,
  askWarningMessage,
  checkBeforeAsk,
  CLOSENESS_LABELS,
  congratsDraft,
  detectProfileChanges,
  firstNameOf,
  POST_MEETING_FOLLOW_UP_HOURS,
  reconnectDue,
  reconnectIntervalDays,
  recheckDue,
  type Closeness as CoreCloseness,
  type InteractionPurpose,
  type ProfileChange,
} from "@networking-app/core";
import { useState, type FC, type FormEvent, type ReactNode } from "react";
import {
  contactsQuery,
  factsQuery,
  followUpsQuery,
  interactionsQuery,
  isoFromDate,
  LongText,
  nowIso,
  profileEventsQuery,
  useEvolu,
  useQueries,
  type ContactRow,
  type FactRow,
  type InteractionRow,
  type ProfileEventRow,
} from "../db.ts";
import { formatDays, toCadenceContact, toOutreach } from "../model.ts";
import { ContactForm } from "./ContactForm.tsx";
import { MeetingsSection, NeedsSection } from "./ContactExtras.tsx";
import { AdviceSection, TranscriptsSection } from "./Transcripts.tsx";
import { FirstOutreach } from "./FirstOutreach.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

export const PURPOSE_LABELS: Record<InteractionPurpose, string> = {
  meeting: "Meeting / coffee",
  catchUp: "Catch-up",
  give: "Gave something",
  ask: "Ask",
};

const Section: FC<{ title: string; children: ReactNode; action?: ReactNode }> = ({ title, children, action }) => (
  <Card>
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-sm font-medium">{title}</h3>
      {action}
    </div>
    {children}
  </Card>
);

const linkClass =
  "rounded-lg px-2.5 py-1 text-sm text-sky-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-sky-400 dark:ring-slate-700 dark:hover:bg-slate-800";

/** A date input value (YYYY-MM-DD, local) → an instant: now if today, else local noon that day. */
const dateInputToDate = (value: string): Date => {
  const today = new Date();
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const picked = new Date(y, m - 1, d, 12);
  return picked.toDateString() === today.toDateString() ? today : picked;
};

const todayInput = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const ContactDetail: FC<{ contactId: string; onBack: () => void }> = ({ contactId, onBack }) => {
  const [contacts, allInteractions, allFollowUps, allFacts, allEvents] = useQueries([
    contactsQuery,
    interactionsQuery,
    followUpsQuery,
    factsQuery,
    profileEventsQuery,
  ]);
  const { update } = useEvolu();
  const [editing, setEditing] = useState(false);
  const c = contacts.find((x) => x.id === contactId);
  if (!c)
    return (
      <Card>
        <Muted>This contact no longer exists.</Muted>
        <div className="mt-3">
          <Button onClick={onBack}>Back</Button>
        </div>
      </Card>
    );

  const interactions = allInteractions.filter((i) => i.contactId === c.id);
  const followUps = allFollowUps.filter((f) => f.contactId === c.id && f.done !== sqliteTrue);
  const facts = allFacts.filter((f) => f.contactId === c.id);
  const events = allEvents.filter((e) => e.contactId === c.id && e.handled !== sqliteTrue);
  const now = new Date();
  const cadence = toCadenceContact(c, interactions[0]?.at ?? null);
  const reconnect = reconnectDue(cadence, now);
  const recheck = recheckDue(cadence, now);
  const desired = c.desiredCloseness as CoreCloseness | null;
  const current = c.currentCloseness as CoreCloseness | null;

  if (editing) return <ContactForm contact={c} onDone={() => setEditing(false)} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button onClick={onBack}>← Back</Button>
        <div className="flex gap-1.5">
          <Button onClick={() => setEditing(true)}>Edit</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!confirm(`Delete ${c.name}? This syncs to your other devices.`)) return;
              update("contact", { id: c.id, isDeleted: sqliteTrue }, { onSuccess: onBack });
            }}
          >
            Delete
          </Button>
        </div>
      </div>

      <Card>
        <h2 className="text-lg font-semibold">{c.name}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {[c.title, c.company, c.city].filter(Boolean).join(" · ") || "No details yet"}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Now: {current ? CLOSENESS_LABELS[current] : "—"} · Goal: {desired ? CLOSENESS_LABELS[desired] : "—"} ·{" "}
          {interactions.length === 0 ? (
            "not contacted yet"
          ) : (
            <>
              reconnect {formatDays(reconnect.dueInDays)} (every {reconnect.intervalDays}d) · re-check{" "}
              {formatDays(recheck.dueInDays)}
            </>
          )}
        </p>
        {(c.introducedBy || c.howWeMet || c.relationshipContext) && (
          <dl className="mt-3 space-y-1 text-sm">
            {c.introducedBy && <Row label="Introduced by">{c.introducedBy}</Row>}
            {c.howWeMet && <Row label="How we met">{c.howWeMet}</Row>}
            {c.relationshipContext && <Row label="Context">{c.relationshipContext}</Row>}
          </dl>
        )}
        {c.expertise && (
          <p className="mt-2 flex flex-wrap gap-1">
            {c.expertise.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (
              <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">{t}</span>
            ))}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {c.linkedinUrl && <a className={linkClass} href={c.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn</a>}
          {c.websiteUrl && <a className={linkClass} href={c.websiteUrl} target="_blank" rel="noreferrer">Website</a>}
          <a className={linkClass} target="_blank" rel="noreferrer"
            href={`https://www.google.com/search?q=${encodeURIComponent(`"${c.name}" ${c.company ?? ""}`.trim())}`}>
            Search
          </a>
          <a className={linkClass} target="_blank" rel="noreferrer"
            href={`https://www.google.com/search?tbm=nws&q=${encodeURIComponent(`"${c.name}"`)}`}>
            News
          </a>
          {c.email && <a className={linkClass} href={`mailto:${c.email}`}>Email</a>}
          {c.phone && <a className={linkClass} href={`sms:${c.phone}`}>Text</a>}
        </div>
      </Card>

      {events.map((e) => <ProfileEventCard key={e.id} event={e} contact={c} />)}

      {interactions.length === 0 && <FirstOutreach contact={c} />}

      <MeetingsSection contactId={c.id} />
      <LogInteraction contact={c} interactions={interactions} />

      {followUps.length > 0 && (
        <Section title="Open follow-ups">
          <ul className="space-y-2">
            {followUps.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {f.description} <span className="text-slate-500">· {formatDays(Math.floor((Date.parse(f.dueAt) - now.getTime()) / 864e5))}</span>
                </span>
                <Button onClick={() => update("followUp", { id: f.id, done: sqliteTrue })}>Done</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <TranscriptsSection contact={c} />
      <AdviceSection contactId={c.id} />
      <NeedsSection contactId={c.id} />
      <Recheck contact={c} />
      <Facts contactId={c.id} facts={facts} />
      <History interactions={interactions} />
    </div>
  );
};

const Row: FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <div className="flex gap-2">
    <dt className="w-28 shrink-0 text-slate-500">{label}</dt>
    <dd>{children}</dd>
  </div>
);

const LogInteraction: FC<{ contact: ContactRow; interactions: ReadonlyArray<InteractionRow> }> = ({ contact: c, interactions }) => {
  const { insert } = useEvolu();
  const [purpose, setPurpose] = useState<InteractionPurpose>("meeting");
  const [date, setDate] = useState(todayInput);
  const [byMe, setByMe] = useState(true);
  const [reply, setReply] = useState<"yes" | "no" | "waiting">("yes");
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState(true);
  const [saved, setSaved] = useState(false);
  const now = new Date();
  const askCheck =
    purpose === "ask"
      ? checkBeforeAsk(interactions.map(toOutreach), reconnectIntervalDays(toCadenceContact(c, interactions[0]?.at ?? null)), now)
      : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const at = dateInputToDate(date);
    const parsedNotes = notes.trim() ? LongText.fromUnknown(notes.trim()) : null;
    if (parsedNotes && !parsedNotes.ok) return alert("Notes are too long.");
    insert("interaction", {
      contactId: c.id,
      at: isoFromDate(at),
      purpose,
      initiatedByMe: booleanToSqliteBoolean(byMe),
      gotReply: !byMe ? null : reply === "waiting" ? null : booleanToSqliteBoolean(reply === "yes"),
      notes: parsedNotes?.value ?? null,
    });
    if (purpose === "meeting" && followUp)
      insert("followUp", {
        contactId: c.id,
        dueAt: isoFromDate(new Date(at.getTime() + POST_MEETING_FOLLOW_UP_HOURS * 3600_000)),
        description: NonEmptyTrimmedString1000.orThrow("Send a thank-you and recap with any action items you promised"),
        done: sqliteFalse,
      });
    setNotes("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Section title="Log an interaction">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="What">
          <select className={inputClass} value={purpose} onChange={(e) => setPurpose(e.target.value as InteractionPurpose)}>
            {Object.entries(PURPOSE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="When">
          <input className={inputClass} type="date" value={date} max={todayInput()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Who reached out?">
          <select className={inputClass} value={byMe ? "me" : "them"} onChange={(e) => setByMe(e.target.value === "me")}>
            <option value="me">I did</option>
            <option value="them">They did</option>
          </select>
        </Field>
        {byMe && (
          <Field label="Did they reply?">
            <select className={inputClass} value={reply} onChange={(e) => setReply(e.target.value as typeof reply)}>
              <option value="yes">Yes</option>
              <option value="waiting">Not yet</option>
              <option value="no">No</option>
            </select>
          </Field>
        )}
        <div className="col-span-2">
          <Field label="Notes (takeaways, what you promised, what they care about)">
            <textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        {askCheck && askCheck.warnings.length > 0 && (
          <ul className="col-span-2 list-disc space-y-1 pl-5 text-sm text-amber-800 dark:text-amber-300">
            {askCheck.warnings.map((w) => <li key={w.type}>{askWarningMessage(w)}</li>)}
          </ul>
        )}
        {purpose === "meeting" && (
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} />
            Remind me to follow up within {POST_MEETING_FOLLOW_UP_HOURS}h (thank-you + recap)
          </label>
        )}
        <div className="col-span-2 flex items-center gap-3">
          <Button type="submit" variant="primary">Log</Button>
          {saved && <span className="text-sm text-emerald-700 dark:text-emerald-400">Logged ✓</span>}
        </div>
      </form>
    </Section>
  );
};

const Recheck: FC<{ contact: ContactRow }> = ({ contact: c }) => {
  const { update, insert } = useEvolu();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: c.title ?? "", company: c.company ?? "", city: c.city ?? "" });
  const [result, setResult] = useState<string | null>(null);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const parse = (v: string) => {
      if (!v.trim()) return { ok: true as const, value: null };
      const r = NonEmptyTrimmedString100.fromUnknown(v.trim());
      return r.ok ? { ok: true as const, value: r.value } : { ok: false as const };
    };
    const title = parse(f.title), company = parse(f.company), city = parse(f.city);
    if (!title.ok || !company.ok || !city.ok) return alert("Each field must be at most 100 characters.");
    const changes = detectProfileChanges(
      { title: c.title ?? null, company: c.company ?? null, city: c.city ?? null },
      { title: title.value, company: company.value, city: city.value },
    );
    const at = nowIso();
    update("contact", { id: c.id, title: title.value, company: company.value, city: city.value, lastRecheckAt: at });
    for (const ch of changes)
      insert("profileEvent", {
        contactId: c.id,
        at,
        kind: ch.kind,
        fromValue: ch.from == null ? null : NonEmptyTrimmedString100.orThrow(ch.from),
        toValue: ch.to == null ? null : NonEmptyTrimmedString100.orThrow(ch.to),
        handled: sqliteFalse,
      });
    setResult(changes.length ? `Recorded ${changes.length} change${changes.length > 1 ? "s" : ""}.` : "No changes. Re-check logged.");
    setOpen(false);
  };

  return (
    <Section
      title="Profile re-check"
      action={!open && <Button onClick={() => { setResult(null); setOpen(true); }}>Re-check now</Button>}
    >
      {!open ? (
        <Muted>
          {result ??
            (c.lastRecheckAt
              ? `Last checked ${new Date(c.lastRecheckAt).toLocaleDateString()}.`
              : "Never re-checked. Open their LinkedIn and confirm title, company, and city.")}
        </Muted>
      ) : (
        <form onSubmit={save} className="grid grid-cols-3 gap-2">
          {(["title", "company", "city"] as const).map((k) => (
            <Field key={k} label={k[0]!.toUpperCase() + k.slice(1)}>
              <input className={inputClass} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </Field>
          ))}
          <div className="col-span-3 flex gap-2">
            {c.linkedinUrl && <a className={linkClass} href={c.linkedinUrl} target="_blank" rel="noreferrer">Open LinkedIn</a>}
            <Button type="submit" variant="primary">Save re-check</Button>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </Section>
  );
};

export const ProfileEventCard: FC<{ event: ProfileEventRow; contact: ContactRow }> = ({ event: e, contact: c }) => {
  const { update } = useEvolu();
  const change: ProfileChange = { kind: e.kind, from: e.fromValue ?? null, to: e.toValue ?? null };
  const draft = congratsDraft(firstNameOf(c.name), change);
  const label = { jobChange: "New job", titleChange: "New role", cityChange: "Moved" }[e.kind];
  return (
    <Card className="ring-emerald-300 dark:ring-emerald-800">
      <p className="text-sm font-medium">
        🎉 {c.name}: {label}
        {change.to ? ` → ${change.to}` : ""}
        {change.from ? <span className="font-normal text-slate-500"> (was {change.from})</span> : null}
      </p>
      <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800">{draft}</p>
      <div className="mt-2 flex gap-1.5">
        <Button variant="primary" onClick={() => void navigator.clipboard.writeText(draft)}>Copy note</Button>
        <Button onClick={() => update("profileEvent", { id: e.id, handled: sqliteTrue })}>Done</Button>
      </div>
    </Card>
  );
};

const Facts: FC<{ contactId: ContactRow["id"]; facts: ReadonlyArray<FactRow> }> = ({ contactId, facts }) => {
  const { insert, update } = useEvolu();
  const [text, setText] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = NonEmptyTrimmedString1000.fromUnknown(text.trim());
    if (!t.ok) return;
    insert("fact", { contactId, text: t.value, isPrivate: booleanToSqliteBoolean(isPrivate) });
    setText("");
    setIsPrivate(false);
  };
  return (
    <Section title="What you know">
      <p className="mb-2 text-xs text-slate-500">
        Safe to mention: things they told you or shared publicly. Private: context you shouldn&apos;t bring up (never
        sent to cloud AI).
      </p>
      <ul className="mb-3 space-y-1.5">
        {facts.map((f) => (
          <li key={f.id} className="flex items-start justify-between gap-2 text-sm">
            <span>
              {f.isPrivate === sqliteTrue && (
                <span className="mr-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-xs dark:bg-slate-700">private</span>
              )}
              {f.text}
            </span>
            <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => update("fact", { id: f.id, isDeleted: sqliteTrue })}>
              remove
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} flex-1`} placeholder="e.g. Training for the Berlin marathon" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> private
        </label>
        <Button type="submit">Add</Button>
      </form>
    </Section>
  );
};

const History: FC<{ interactions: ReadonlyArray<InteractionRow> }> = ({ interactions }) => {
  const { update } = useEvolu();
  if (interactions.length === 0) return null;
  return (
    <Section title={`History (${interactions.length})`}>
      <ul className="space-y-3">
        {interactions.map((i) => (
          <li key={i.id} className="text-sm">
            <div className="flex items-center justify-between gap-2">
              <span>
                <span className="font-medium">{PURPOSE_LABELS[i.purpose ?? "catchUp"]}</span>{" "}
                <span className="text-slate-500">
                  · {new Date(i.at).toLocaleDateString()} · {i.initiatedByMe === sqliteTrue ? "you reached out" : "they reached out"}
                  {i.initiatedByMe === sqliteTrue && (i.gotReply === sqliteTrue ? " · replied" : i.gotReply === sqliteFalse ? " · no reply" : " · awaiting reply")}
                </span>
              </span>
              {i.initiatedByMe === sqliteTrue && i.gotReply == null && (
                <span className="flex shrink-0 gap-1">
                  <Button onClick={() => update("interaction", { id: i.id, gotReply: sqliteTrue })}>Replied</Button>
                  <Button onClick={() => update("interaction", { id: i.id, gotReply: sqliteFalse })}>No reply</Button>
                </span>
              )}
            </div>
            {i.notes && <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-400">{i.notes}</p>}
          </li>
        ))}
      </ul>
    </Section>
  );
};

/** Convenience for other screens: a due date `days` from now as DateIso. */
export const isoInDays = (days: number) => isoFromDate(addDays(new Date(), days));
