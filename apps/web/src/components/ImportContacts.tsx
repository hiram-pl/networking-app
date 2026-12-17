import { Email, HttpUrl, NonEmptyTrimmedString100 } from "@evolu/common";
import { isDuplicate, parseContactsFile, type ImportedContact } from "@networking-app/core";
import { useState, type FC } from "react";
import { Closeness, contactsQuery, useEvolu, useQuery } from "../db.ts";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const s100 = (v: string | null) => (v ? NonEmptyTrimmedString100.orNull(v.trim().slice(0, 100)) : null);

/** Import a LinkedIn Connections.csv, any contacts CSV, or vCards. Parsed on this device; you pick who to add. */
export const ImportContacts: FC<{ onDone: () => void }> = ({ onDone }) => {
  const existing = useQuery(contactsQuery);
  const { insert } = useEvolu();
  const [rows, setRows] = useState<Array<ImportedContact & { keep: boolean; dup: boolean }> | null>(null);
  const [desired, setDesired] = useState("2");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const load = async (file: File) => {
    setError(null);
    const parsed = parseContactsFile(file.name, await file.text());
    if (parsed.length === 0) return setError("No contacts found. Use a CSV with a header row (name, email…) or a .vcf file.");
    setRows(parsed.map((c) => {
      const dup = isDuplicate(c, existing);
      return { ...c, dup, keep: !dup };
    }));
  };

  const doImport = () => {
    if (!rows) return;
    let n = 0;
    for (const r of rows.filter((x) => x.keep)) {
      const name = s100(r.name);
      if (!name) continue;
      insert("contact", {
        name,
        email: r.email ? Email.orNull(r.email.trim()) : null,
        phone: s100(r.phone),
        company: s100(r.company),
        title: s100(r.title),
        city: s100(r.city),
        linkedinUrl: r.linkedinUrl ? HttpUrl.orNull(r.linkedinUrl) : null,
        websiteUrl: r.websiteUrl ? HttpUrl.orNull(r.websiteUrl) : null,
        birthday: s100(r.birthday),
        currentCloseness: Closeness.orThrow(1),
        desiredCloseness: Closeness.orThrow(Number(desired)),
      });
      n++;
    }
    setDone(n);
    setRows(null);
  };

  const kept = rows?.filter((r) => r.keep).length ?? 0;

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Import contacts</h2>
        <Button onClick={onDone}>Close</Button>
      </div>
      {done != null ? (
        <Muted>
          Imported {done} {done === 1 ? "person" : "people"}. They&apos;re in “Not contacted yet”, and a few will be
          suggested for a first message each week.
        </Muted>
      ) : !rows ? (
        <div className="mt-2 space-y-2">
          <Muted>
            LinkedIn: Settings → Data privacy → Get a copy of your data → Connections, then pick Connections.csv.
            Phone or Google contacts: export as .vcf. Any CSV with a header row works too. The file is read on this
            device only.
          </Muted>
          <input
            type="file"
            accept=".csv,.vcf,text/csv,text/vcard"
            className="text-sm"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void load(f);
            }}
          />
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="How close do you want to get (for all)?">
              <select className={inputClass} value={desired} onChange={(e) => setDesired(e.target.value)}>
                <option value="1">Acquaintance</option>
                <option value="2">Loose tie</option>
                <option value="3">Warm</option>
                <option value="4">Close</option>
              </select>
            </Field>
            <Button onClick={() => setRows(rows.map((r) => ({ ...r, keep: !r.dup })))}>Select all new</Button>
            <Button onClick={() => setRows(rows.map((r) => ({ ...r, keep: false })))}>Select none</Button>
          </div>
          <ul className="max-h-96 space-y-1 overflow-auto rounded-lg p-1 ring-1 ring-slate-200 dark:ring-slate-800">
            {rows.map((r, i) => (
              <li key={i}>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={r.keep}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))}
                  />
                  <span>
                    <span className="font-medium">{r.name}</span>
                    <span className="text-slate-500"> {[r.title, r.company, r.email].filter(Boolean).join(" · ")}</span>
                    {r.dup && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs dark:bg-amber-900/50">already have</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Button variant="primary" disabled={kept === 0} onClick={doImport}>
            Import {kept} {kept === 1 ? "person" : "people"}
          </Button>
        </div>
      )}
    </Card>
  );
};
