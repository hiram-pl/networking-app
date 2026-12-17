import {
  booleanToSqliteBoolean,
  Email,
  HttpUrl,
  NonEmptyTrimmedString100,
  sqliteTrue,
} from "@evolu/common";
import {
  askWarningMessage,
  checkBeforeAsk,
  CLOSENESS_LABELS,
  reconnectDue,
  reconnectIntervalDays,
  recheckDue,
  type Closeness as CoreCloseness,
  type InteractionPurpose,
} from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import {
  Closeness,
  contactsQuery,
  interactionsQuery,
  nowIso,
  useEvolu,
  useQueries,
  type ContactRow,
  type InteractionRow,
} from "../db.ts";
import { formatDays, lastInteractionByContact, toCadenceContact, toOutreach } from "../model.ts";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const BIRTHDAY_RE = /^(?:\d{4}-)?\d{2}-\d{2}$/;

/** Parses an optional field: empty → null; invalid → error message. */
const optional = <T,>(
  type: { fromUnknown: (v: unknown) => { ok: true; value: T } | { ok: false; error: unknown } },
  raw: string,
  label: string,
  coerce: (v: string) => unknown = (v) => v,
): { ok: true; value: T | null } | { ok: false; message: string } => {
  const v = raw.trim();
  if (v === "") return { ok: true, value: null };
  const parsed = type.fromUnknown(coerce(v));
  return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, message: `${label} looks invalid.` };
};

export const Contacts: FC = () => {
  const [contacts, interactions] = useQueries([contactsQuery, interactionsQuery]);
  const [adding, setAdding] = useState(contacts.length === 0);
  const [filter, setFilter] = useState("");
  const last = lastInteractionByContact(interactions);
  const q = filter.trim().toLowerCase();
  const shown = q
    ? contacts.filter((c) =>
        [c.name, c.company, c.title, c.city].some((v) => v?.toLowerCase().includes(q)),
      )
    : contacts;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          className={inputClass}
          placeholder="Search name, company, title, city…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <Button variant="primary" onClick={() => setAdding(!adding)}>
          {adding ? "Close" : "Add"}
        </Button>
      </div>
      {adding && <AddContact onDone={() => setAdding(false)} />}
      {shown.length === 0 ? (
        <Muted>{contacts.length === 0 ? "No contacts yet." : "No matches."}</Muted>
      ) : (
        shown.map((c) => (
          <ContactCard
            key={c.id}
            contact={c}
            lastInteractionAt={last.get(c.id) ?? null}
            interactions={interactions.filter((i) => i.contactId === c.id)}
          />
        ))
      )}
    </div>
  );
};

const ClosenessSelect: FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">—</option>
    {([1, 2, 3, 4, 5] as const).map((n) => (
      <option key={n} value={n}>
        {n} · {CLOSENESS_LABELS[n]}
      </option>
    ))}
  </select>
);

const AddContact: FC<{ onDone: () => void }> = ({ onDone }) => {
  const { insert } = useEvolu();
  const [f, setF] = useState({
    name: "",
    company: "",
    title: "",
    city: "",
    email: "",
    linkedinUrl: "",
    birthday: "",
    currentCloseness: "1",
    desiredCloseness: "3",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = NonEmptyTrimmedString100.fromUnknown(f.name.trim());
    if (!name.ok) return setError("Name is required (max 100 characters).");
    if (f.birthday.trim() && !BIRTHDAY_RE.test(f.birthday.trim()))
      return setError("Birthday should be MM-DD or YYYY-MM-DD.");
    const fields = {
      company: optional(NonEmptyTrimmedString100, f.company, "Company"),
      title: optional(NonEmptyTrimmedString100, f.title, "Title"),
      city: optional(NonEmptyTrimmedString100, f.city, "City"),
      email: optional(Email, f.email, "Email"),
      linkedinUrl: optional(HttpUrl, f.linkedinUrl, "LinkedIn URL"),
      birthday: optional(NonEmptyTrimmedString100, f.birthday, "Birthday"),
      currentCloseness: optional(Closeness, f.currentCloseness, "Current closeness", Number),
      desiredCloseness: optional(Closeness, f.desiredCloseness, "Desired closeness", Number),
    };
    for (const r of Object.values(fields)) if (!r.ok) return setError(r.message);
    const v = <T,>(r: { ok: true; value: T | null } | { ok: false; message: string }) =>
      r.ok ? r.value : null;
    insert(
      "contact",
      {
        name: name.value,
        company: v(fields.company),
        title: v(fields.title),
        city: v(fields.city),
        email: v(fields.email),
        linkedinUrl: v(fields.linkedinUrl),
        birthday: v(fields.birthday),
        currentCloseness: v(fields.currentCloseness),
        desiredCloseness: v(fields.desiredCloseness),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <Card>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Name *">
            <input className={inputClass} value={f.name} onChange={(e) => set("name")(e.target.value)} autoFocus />
          </Field>
        </div>
        <Field label="Company">
          <input className={inputClass} value={f.company} onChange={(e) => set("company")(e.target.value)} />
        </Field>
        <Field label="Title">
          <input className={inputClass} value={f.title} onChange={(e) => set("title")(e.target.value)} />
        </Field>
        <Field label="City">
          <input className={inputClass} value={f.city} onChange={(e) => set("city")(e.target.value)} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={f.email} onChange={(e) => set("email")(e.target.value)} />
        </Field>
        <Field label="LinkedIn URL">
          <input className={inputClass} type="url" value={f.linkedinUrl} onChange={(e) => set("linkedinUrl")(e.target.value)} />
        </Field>
        <Field label="Birthday (MM-DD)">
          <input className={inputClass} value={f.birthday} onChange={(e) => set("birthday")(e.target.value)} />
        </Field>
        <Field label="How close are you now?">
          <ClosenessSelect value={f.currentCloseness} onChange={set("currentCloseness")} />
        </Field>
        <Field label="How close do you want to get?">
          <ClosenessSelect value={f.desiredCloseness} onChange={set("desiredCloseness")} />
        </Field>
        {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
        <div className="col-span-2">
          <Button type="submit" variant="primary">
            Save contact
          </Button>
        </div>
      </form>
    </Card>
  );
};

const PURPOSES: ReadonlyArray<[InteractionPurpose, string]> = [
  ["catchUp", "Catch-up"],
  ["give", "Gave something"],
  ["meeting", "Meeting / coffee"],
  ["ask", "Ask"],
];

const ContactCard: FC<{
  contact: ContactRow;
  lastInteractionAt: string | null;
  interactions: ReadonlyArray<InteractionRow>;
}> = ({ contact: c, lastInteractionAt, interactions }) => {
  const { insert, update } = useEvolu();
  const [logging, setLogging] = useState<InteractionPurpose | null>(null);
  const now = new Date();
  const cadence = toCadenceContact(c, lastInteractionAt);
  const reconnect = reconnectDue(cadence, now);
  const recheck = recheckDue(cadence, now);
  const askCheck =
    logging === "ask"
      ? checkBeforeAsk(interactions.map(toOutreach), reconnectIntervalDays(cadence), now)
      : null;

  const log = (purpose: InteractionPurpose, gotReply: boolean | null) => {
    insert("interaction", {
      contactId: c.id,
      at: nowIso(),
      purpose,
      initiatedByMe: sqliteTrue,
      gotReply: gotReply == null ? null : booleanToSqliteBoolean(gotReply),
    });
    setLogging(null);
  };

  const subtitle = [c.title, c.company, c.city].filter(Boolean).join(" · ");
  const desired = c.desiredCloseness as CoreCloseness | null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium">{c.name}</h3>
          {subtitle && <p className="truncate text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>}
          <p className="mt-1 text-xs text-slate-500">
            {desired ? `Goal: ${CLOSENESS_LABELS[desired]}` : "No closeness goal"} · reconnect{" "}
            {formatDays(reconnect.dueInDays)} · re-check {formatDays(recheck.dueInDays)}
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          {c.linkedinUrl && (
            <a
              href={c.linkedinUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg px-2 py-1.5 text-sm text-sky-700 ring-1 ring-slate-300 dark:text-sky-400 dark:ring-slate-700"
            >
              LinkedIn
            </a>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {PURPOSES.map(([p, label]) => (
          <Button key={p} onClick={() => setLogging(logging === p ? null : p)}>
            {label}
          </Button>
        ))}
        <Button onClick={() => update("contact", { id: c.id, lastRecheckAt: nowIso() })}>
          Re-checked profile
        </Button>
        <Button
          variant="danger"
          onClick={() => confirm(`Delete ${c.name}?`) && update("contact", { id: c.id, isDeleted: sqliteTrue })}
        >
          Delete
        </Button>
      </div>

      {logging && (
        <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
          {askCheck && askCheck.warnings.length > 0 && (
            <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-amber-800 dark:text-amber-300">
              {askCheck.warnings.map((w) => (
                <li key={w.type}>{askWarningMessage(w)}</li>
              ))}
            </ul>
          )}
          <p className="mb-2 text-sm">Log “{PURPOSES.find(([p]) => p === logging)?.[1]}” you initiated today. Did they reply?</p>
          <div className="flex gap-1.5">
            <Button variant="primary" onClick={() => log(logging, true)}>Replied</Button>
            <Button onClick={() => log(logging, null)}>Waiting</Button>
            <Button onClick={() => log(logging, false)}>No reply</Button>
          </div>
        </div>
      )}

      {interactions.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          Last: {new Date(interactions[0]!.at).toLocaleDateString()} ({interactions[0]!.purpose}) ·{" "}
          {interactions.length} interaction{interactions.length === 1 ? "" : "s"}
        </p>
      )}
    </Card>
  );
};
