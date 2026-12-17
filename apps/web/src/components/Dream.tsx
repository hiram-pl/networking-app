import { HttpUrl, NonEmptyTrimmedString100, NonEmptyTrimmedString1000, sqliteTrue } from "@evolu/common";
import {
  firstNameOf,
  forwardableIntroDraft,
  PATH_REASON_LABELS,
  warmPaths,
  type Closeness,
  type PathContact,
} from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import {
  contactsQuery,
  DreamStatus,
  dreamContactsQuery,
  factsQuery,
  interactionsQuery,
  myProfileQuery,
  profileEventsQuery,
  useEvolu,
  useQueries,
  type ContactRow,
  type DreamContactRow,
} from "../db.ts";
import { useNav } from "../nav.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const STATUS_LABELS: Record<typeof DreamStatus.Output, string> = {
  researching: "Researching",
  seekingIntro: "Finding an intro",
  introRequested: "Intro requested",
  connected: "Connected",
  parked: "Parked",
};

/** Fralic: keep the active list short, about five people. */
const FOCUS = 5;

const opt100 = (v: string) => (v.trim() ? NonEmptyTrimmedString100.fromUnknown(v.trim()) : null);
const opt1000 = (v: string) => (v.trim() ? NonEmptyTrimmedString1000.fromUnknown(v.trim()) : null);

export const Dream: FC = () => {
  const [dreams] = useQueries([dreamContactsQuery]);
  const [adding, setAdding] = useState(dreams.length === 0);
  const active = dreams.filter((d) => d.status !== "connected" && d.status !== "parked");
  const rest = dreams.filter((d) => d.status === "connected" || d.status === "parked");

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Dream contacts</h2>
            <p className="text-xs text-slate-500">
              The ~{FOCUS} people you most want to meet. For each: why, what you can offer, and who could introduce you.
            </p>
          </div>
          {!adding && <Button variant="primary" onClick={() => setAdding(true)}>Add</Button>}
        </div>
        {active.length > FOCUS && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            You have {active.length} active. Consider parking some to stay focused.
          </p>
        )}
      </Card>
      {adding && <AddDream onDone={() => setAdding(false)} />}
      {active.map((d) => <DreamCard key={d.id} dream={d} />)}
      {rest.length > 0 && (
        <>
          <h3 className="px-1 pt-2 text-sm font-medium text-slate-500">Connected & parked</h3>
          {rest.map((d) => <DreamCard key={d.id} dream={d} />)}
        </>
      )}
      {dreams.length === 0 && !adding && <Muted>No dream contacts yet.</Muted>}
    </div>
  );
};

const AddDream: FC<{ onDone: () => void }> = ({ onDone }) => {
  const { insert } = useEvolu();
  const [f, setF] = useState({ name: "", title: "", company: "", city: "", linkedinUrl: "", why: "", whatIOffer: "" });
  const [error, setError] = useState<string | null>(null);
  const field = (k: keyof typeof f, label: string, placeholder = "") => (
    <Field label={label}>
      <input className={inputClass} value={f[k]} placeholder={placeholder} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = NonEmptyTrimmedString100.fromUnknown(f.name.trim());
    if (!name.ok) return setError("Name is required.");
    const parts = {
      title: opt100(f.title),
      company: opt100(f.company),
      city: opt100(f.city),
      linkedinUrl: f.linkedinUrl.trim() ? HttpUrl.fromUnknown(f.linkedinUrl.trim()) : null,
      why: opt1000(f.why),
      whatIOffer: opt1000(f.whatIOffer),
    };
    for (const [k, v] of Object.entries(parts)) if (v && !v.ok) return setError(`${k} looks invalid.`);
    const val = <T,>(r: { ok: true; value: T } | { ok: false } | null) => (r && r.ok ? r.value : null);
    insert("dreamContact", {
      name: name.value,
      title: val(parts.title),
      company: val(parts.company),
      city: val(parts.city),
      linkedinUrl: val(parts.linkedinUrl),
      why: val(parts.why),
      whatIOffer: val(parts.whatIOffer),
      status: "researching",
      contactId: null,
    });
    onDone();
  };
  return (
    <Card>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">{field("name", "Name *")}</div>
        {field("title", "Title")}
        {field("company", "Company")}
        {field("city", "City")}
        {field("linkedinUrl", "LinkedIn URL")}
        <div className="col-span-2">{field("why", "Why them? What do you hope to learn or do together?")}</div>
        <div className="col-span-2">{field("whatIOffer", "What could you offer them?")}</div>
        {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
        <div className="col-span-2 flex gap-2">
          <Button type="submit" variant="primary">Save</Button>
          <Button onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
};

const DreamCard: FC<{ dream: DreamContactRow }> = ({ dream: d }) => {
  const [contacts, events, facts, interactions, profiles] = useQueries([
    contactsQuery,
    profileEventsQuery,
    factsQuery,
    interactionsQuery,
    myProfileQuery,
  ]);
  const { insert, update } = useEvolu();
  const { openContact } = useNav();
  const [open, setOpen] = useState(false);
  const [connector, setConnector] = useState<string | null>(null);
  const byId = new Map<string, ContactRow>(contacts.map((c) => [c.id, c]));

  const pathContacts: PathContact[] = contacts.map((c) => ({
    id: c.id,
    name: c.name,
    company: c.company ?? null,
    city: c.city ?? null,
    currentCloseness: (c.currentCloseness ?? null) as Closeness | null,
    formerCompanies: events
      .filter((e) => e.contactId === c.id && e.kind === "jobChange" && e.fromValue)
      .map((e) => e.fromValue!),
    notes: [
      c.relationshipContext,
      c.howWeMet,
      c.research,
      ...facts.filter((f) => f.contactId === c.id).map((f) => f.text),
      ...interactions.filter((i) => i.contactId === c.id).map((i) => i.notes),
    ]
      .filter(Boolean)
      .join("\n"),
  }));
  const paths = warmPaths({ name: d.name, company: d.company ?? null, city: d.city ?? null }, pathContacts).slice(0, 5);
  const connectorContact = connector ? byId.get(connector) : undefined;
  const oneLiner = profiles[0]?.oneLiner ?? "[Add a one-line intro about yourself on the Me tab.]";
  const draft = connectorContact
    ? forwardableIntroDraft({
        connectorFirstName: firstNameOf(connectorContact.name),
        targetName: d.name,
        targetCompany: d.company ?? null,
        why: d.why ?? "[why you want to meet them]",
        whatIOffer: d.whatIOffer ?? null,
        myOneLiner: oneLiner,
      })
    : null;

  const becameContact = () => {
    const { id } = insert("contact", {
      name: d.name,
      title: d.title ?? null,
      company: d.company ?? null,
      city: d.city ?? null,
      linkedinUrl: d.linkedinUrl ?? null,
      relationshipContext: d.why ?? null,
      introducedBy: connectorContact ? NonEmptyTrimmedString100.orThrow(connectorContact.name) : null,
      currentCloseness: null,
      desiredCloseness: null,
    });
    update("dreamContact", { id: d.id, status: "connected", contactId: id });
    openContact(id);
  };

  return (
    <Card>
      <button className="w-full text-left" onClick={() => setOpen(!open)}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-medium">{d.name}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">{[d.title, d.company, d.city].filter(Boolean).join(" · ")}</p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
            {STATUS_LABELS[d.status ?? "researching"]}
          </span>
        </div>
        {d.why && <p className="mt-1 text-sm">{d.why}</p>}
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          {d.whatIOffer && <p className="text-sm text-emerald-700 dark:text-emerald-400">I can offer: {d.whatIOffer}</p>}
          <div className="flex flex-wrap gap-1.5">
            {d.linkedinUrl && (
              <a className="rounded-lg px-2.5 py-1 text-sm text-sky-700 ring-1 ring-slate-300 dark:text-sky-400 dark:ring-slate-700" href={d.linkedinUrl} target="_blank" rel="noreferrer">
                LinkedIn
              </a>
            )}
            <a
              className="rounded-lg px-2.5 py-1 text-sm text-sky-700 ring-1 ring-slate-300 dark:text-sky-400 dark:ring-slate-700"
              target="_blank"
              rel="noreferrer"
              href={`https://www.google.com/search?q=${encodeURIComponent(`"${d.name}" ${d.company ?? ""}`.trim())}`}
            >
              Research
            </a>
            <select
              className={`${inputClass} w-auto`}
              value={d.status ?? "researching"}
              onChange={(e) => update("dreamContact", { id: d.id, status: e.target.value as typeof DreamStatus.Output })}
            >
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>

          <div>
            <h4 className="mb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">Who could introduce you</h4>
            {paths.length === 0 ? (
              <Muted>No warm paths found yet. Add their company and city, or ask close contacts who they know.</Muted>
            ) : (
              <ul className="space-y-1.5">
                {paths.map((p) => (
                  <li key={p.contactId} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      <button className="font-medium hover:underline" onClick={() => openContact(p.contactId)}>
                        {byId.get(p.contactId)?.name}
                      </button>{" "}
                      <span className="text-slate-500">· {p.reasons.map((r) => PATH_REASON_LABELS[r]).join(", ")}</span>
                    </span>
                    <Button onClick={() => setConnector(connector === p.contactId ? null : p.contactId)}>
                      {connector === p.contactId ? "Hide" : "Draft ask"}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {draft && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <p className="font-medium">Subject: {draft.subject}</p>
              <pre className="mt-2 font-sans whitespace-pre-wrap">{draft.body}</pre>
              <div className="mt-2 flex gap-1.5">
                <Button variant="primary" onClick={() => void navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`)}>
                  Copy
                </Button>
                {connectorContact?.email && (
                  <a
                    className="rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 dark:ring-slate-700"
                    href={`mailto:${connectorContact.email}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}
                  >
                    Open in email
                  </a>
                )}
                <Button onClick={() => update("dreamContact", { id: d.id, status: "introRequested" })}>Mark requested</Button>
              </div>
              <p className="mt-2 text-xs text-slate-500">Check it isn&apos;t the only time you reach out to them. The ask check on their page helps.</p>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {d.status !== "connected" ? (
              <Button variant="primary" onClick={becameContact}>We connected → add as contact</Button>
            ) : (
              d.contactId && <Button onClick={() => openContact(d.contactId!)}>Open contact</Button>
            )}
            <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => confirm(`Remove ${d.name}?`) && update("dreamContact", { id: d.id, isDeleted: sqliteTrue })}>
              remove
            </button>
          </div>
        </div>
      )}
    </Card>
  );
};
