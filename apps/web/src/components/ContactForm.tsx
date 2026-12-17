import { Email, HttpUrl, NonEmptyTrimmedString100, NonEmptyTrimmedString1000 } from "@evolu/common";
import { CLOSENESS_LABELS } from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import { Closeness, IntervalDays, useEvolu, type ContactRow } from "../db.ts";
import { Button, Card, Field, inputClass } from "./ui.tsx";

const BIRTHDAY_RE = /^(?:\d{4}-)?\d{2}-\d{2}$/;

type Parsed<T> = { ok: true; value: T | null } | { ok: false; message: string };

/** Parses an optional field: empty → null; invalid → error message. */
const optional = <T,>(
  type: { fromUnknown: (v: unknown) => { ok: true; value: T } | { ok: false; error: unknown } },
  raw: string,
  label: string,
  coerce: (v: string) => unknown = (v) => v,
): Parsed<T> => {
  const v = raw.trim();
  if (v === "") return { ok: true, value: null };
  const parsed = type.fromUnknown(coerce(v));
  return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, message: `${label} looks invalid.` };
};

const val = <T,>(p: Parsed<T>): T | null => (p.ok ? p.value : null);

const str = (v: string | number | null | undefined) => (v == null ? "" : String(v));

export const ClosenessSelect: FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">—</option>
    {([1, 2, 3, 4, 5] as const).map((n) => (
      <option key={n} value={n}>
        {n} · {CLOSENESS_LABELS[n]}
      </option>
    ))}
  </select>
);

/** Add a contact (no `contact`) or edit one. */
export const ContactForm: FC<{ contact?: ContactRow; onDone: () => void }> = ({ contact: c, onDone }) => {
  const { insert, update } = useEvolu();
  const [f, setF] = useState({
    name: str(c?.name),
    company: str(c?.company),
    title: str(c?.title),
    city: str(c?.city),
    email: str(c?.email),
    phone: str(c?.phone),
    linkedinUrl: str(c?.linkedinUrl),
    websiteUrl: str(c?.websiteUrl),
    birthday: str(c?.birthday),
    howWeMet: str(c?.howWeMet),
    introducedBy: str(c?.introducedBy),
    relationshipContext: str(c?.relationshipContext),
    expertise: str(c?.expertise),
    currentCloseness: c ? str(c.currentCloseness) : "1",
    desiredCloseness: c ? str(c.desiredCloseness) : "3",
    reconnectEveryDays: str(c?.reconnectEveryDays),
    recheckEveryDays: str(c?.recheckEveryDays),
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((prev) => ({ ...prev, [k]: v }));
  const input = (k: keyof typeof f, label: string, type = "text") => (
    <Field label={label}>
      <input className={inputClass} type={type} value={f[k]} onChange={(e) => set(k)(e.target.value)} />
    </Field>
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = NonEmptyTrimmedString100.fromUnknown(f.name.trim());
    if (!name.ok) return setError("Name is required (max 100 characters).");
    if (f.birthday.trim() && !BIRTHDAY_RE.test(f.birthday.trim()))
      return setError("Birthday should be MM-DD or YYYY-MM-DD.");
    const p = {
      company: optional(NonEmptyTrimmedString100, f.company, "Company"),
      title: optional(NonEmptyTrimmedString100, f.title, "Title"),
      city: optional(NonEmptyTrimmedString100, f.city, "City"),
      email: optional(Email, f.email, "Email"),
      phone: optional(NonEmptyTrimmedString100, f.phone, "Phone"),
      linkedinUrl: optional(HttpUrl, f.linkedinUrl, "LinkedIn URL"),
      websiteUrl: optional(HttpUrl, f.websiteUrl, "Website URL"),
      birthday: optional(NonEmptyTrimmedString100, f.birthday, "Birthday"),
      howWeMet: optional(NonEmptyTrimmedString1000, f.howWeMet, "How we met"),
      introducedBy: optional(NonEmptyTrimmedString100, f.introducedBy, "Introduced by"),
      relationshipContext: optional(NonEmptyTrimmedString1000, f.relationshipContext, "Relationship context"),
      expertise: optional(NonEmptyTrimmedString1000, f.expertise, "Expertise"),
      currentCloseness: optional(Closeness, f.currentCloseness, "Current closeness", Number),
      desiredCloseness: optional(Closeness, f.desiredCloseness, "Desired closeness", Number),
      reconnectEveryDays: optional(IntervalDays, f.reconnectEveryDays, "Reconnect every (days)", Number),
      recheckEveryDays: optional(IntervalDays, f.recheckEveryDays, "Re-check every (days)", Number),
    };
    for (const r of Object.values(p)) if (!r.ok) return setError(r.message);
    const values = {
      name: name.value,
      company: val(p.company),
      title: val(p.title),
      city: val(p.city),
      email: val(p.email),
      phone: val(p.phone),
      linkedinUrl: val(p.linkedinUrl),
      websiteUrl: val(p.websiteUrl),
      birthday: val(p.birthday),
      howWeMet: val(p.howWeMet),
      introducedBy: val(p.introducedBy),
      relationshipContext: val(p.relationshipContext),
      expertise: val(p.expertise),
      currentCloseness: val(p.currentCloseness),
      desiredCloseness: val(p.desiredCloseness),
      reconnectEveryDays: val(p.reconnectEveryDays),
      recheckEveryDays: val(p.recheckEveryDays),
    };
    if (c) update("contact", { id: c.id, ...values }, { onSuccess: onDone });
    else insert("contact", values, { onSuccess: onDone });
  };

  return (
    <Card>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Name *">
            <input className={inputClass} value={f.name} onChange={(e) => set("name")(e.target.value)} autoFocus={!c} />
          </Field>
        </div>
        {input("company", "Company")}
        {input("title", "Title")}
        {input("city", "City")}
        {input("birthday", "Birthday (MM-DD)")}
        {input("email", "Email", "email")}
        {input("phone", "Phone", "tel")}
        {input("linkedinUrl", "LinkedIn URL", "url")}
        {input("websiteUrl", "Website URL", "url")}
        <Field label="How close are you now?">
          <ClosenessSelect value={f.currentCloseness} onChange={set("currentCloseness")} />
        </Field>
        <Field label="How close do you want to get?">
          <ClosenessSelect value={f.desiredCloseness} onChange={set("desiredCloseness")} />
        </Field>
        {input("introducedBy", "Introduced by")}
        {input("howWeMet", "How we met")}
        <div className="col-span-2">
          <Field label="Relationship context (why you're connected, what you might do together)">
            <textarea
              className={inputClass}
              rows={2}
              value={f.relationshipContext}
              onChange={(e) => set("relationshipContext")(e.target.value)}
            />
          </Field>
        </div>
        <div className="col-span-2">{input("expertise", "Expertise (comma-separated topics they know well)")}</div>
        {c && (
          <>
            {input("reconnectEveryDays", "Reconnect every N days (override)", "number")}
            {input("recheckEveryDays", "Re-check every N days (override)", "number")}
          </>
        )}
        {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
        <div className="col-span-2 flex gap-2">
          <Button type="submit" variant="primary">
            {c ? "Save changes" : "Save contact"}
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </div>
      </form>
    </Card>
  );
};
