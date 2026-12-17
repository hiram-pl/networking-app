import { CLOSENESS_LABELS, FIRST_OUTREACH_PER_WEEK, reconnectDue, type Closeness as CoreCloseness, type DueStatus } from "@networking-app/core";
import { useState, type FC } from "react";
import { contactsQuery, interactionsQuery, myProfileQuery, OutreachPerWeek, useEvolu, useQueries, type ContactRow } from "../db.ts";
import { ImportContacts } from "./ImportContacts.tsx";
import { formatDays, lastInteractionByContact, toCadenceContact } from "../model.ts";
import { useNav } from "../nav.tsx";
import { ContactForm } from "./ContactForm.tsx";
import { Button, Card, inputClass, Muted } from "./ui.tsx";

const DOT: Record<DueStatus, string> = {
  ok: "bg-emerald-500",
  upcoming: "bg-slate-400",
  due: "bg-amber-500",
  overdue: "bg-red-500",
};

type Show = "all" | "new" | "due";

export const Contacts: FC = () => {
  const [contacts, interactions] = useQueries([contactsQuery, interactionsQuery]);
  const [adding, setAdding] = useState(contacts.length === 0);
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState("");
  const [show, setShow] = useState<Show>("all");
  const last = lastInteractionByContact(interactions);
  const now = new Date();
  const notContacted = contacts.filter((c) => !last.has(c.id));
  const isDue = (c: ContactRow) => last.has(c.id) && reconnectDue(toCadenceContact(c, last.get(c.id) ?? null), now).status !== "ok";
  const q = filter.trim().toLowerCase();
  const shown = (show === "new" ? notContacted : show === "due" ? contacts.filter(isDue) : contacts).filter(
    (c) => !q || [c.name, c.company, c.title, c.city].some((v) => v?.toLowerCase().includes(q)),
  );
  const chip = (value: Show, label: string) => (
    <button
      onClick={() => setShow(value)}
      className={`rounded-full px-2.5 py-0.5 text-sm ring-1 ${show === value ? "bg-slate-900 text-white ring-slate-900 dark:bg-sky-500 dark:text-slate-950" : "ring-slate-300 dark:ring-slate-700"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          className={inputClass}
          placeholder="Search name, company, title, city…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {!adding && (
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add
          </Button>
        )}
        {!importing && <Button onClick={() => setImporting(true)}>Import</Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chip("all", `All ${contacts.length}`)}
        {chip("new", `Not contacted yet ${notContacted.length}`)}
        {chip("due", "Due to reconnect")}
      </div>
      {show === "new" && <OutreachPace />}
      {importing && <ImportContacts onDone={() => setImporting(false)} />}
      {adding && <ContactForm onDone={() => setAdding(false)} />}
      {shown.length === 0 ? (
        <Muted>
          {contacts.length === 0
            ? "No contacts yet. Add someone, or import your LinkedIn connections or phone contacts."
            : show === "new" && !q
              ? "You've reached out to everyone. Nice."
              : "No matches."}
        </Muted>
      ) : (
        shown.map((c) => <ContactListItem key={c.id} contact={c} lastInteractionAt={last.get(c.id) ?? null} />)
      )}
    </div>
  );
};

const ContactListItem: FC<{ contact: ContactRow; lastInteractionAt: string | null }> = ({ contact: c, lastInteractionAt }) => {
  const { openContact } = useNav();
  const reconnect = reconnectDue(toCadenceContact(c, lastInteractionAt), new Date());
  const never = lastInteractionAt == null;
  const desired = c.desiredCloseness as CoreCloseness | null;
  return (
    <button className="block w-full text-left" onClick={() => openContact(c.id)}>
      <Card className="transition hover:ring-slate-400 dark:hover:ring-slate-600">
        <div className="flex items-center gap-3">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${never ? "bg-sky-500" : DOT[reconnect.status]}`}
            title={never ? "not contacted yet" : reconnect.status}
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-medium">{c.name}</h3>
            <p className="truncate text-sm text-slate-600 dark:text-slate-400">
              {[c.title, c.company, c.city].filter(Boolean).join(" · ") || "—"}
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-slate-500">
            <div>{desired ? CLOSENESS_LABELS[desired] : ""}</div>
            <div>{never ? "not contacted yet" : `reconnect ${formatDays(reconnect.dueInDays)}`}</div>
          </div>
        </div>
      </Card>
    </button>
  );
};

/** How many first messages a week the Today tab suggests. */
const OutreachPace: FC = () => {
  const [profiles] = useQueries([myProfileQuery]);
  const { insert, update } = useEvolu();
  const p = profiles[0];
  const value = p?.firstOutreachPerWeek ?? FIRST_OUTREACH_PER_WEEK;
  const set = (n: number) => {
    const v = OutreachPerWeek.orNull(n);
    if (v == null) return;
    if (p) update("myProfile", { id: p.id, firstOutreachPerWeek: v });
    else insert("myProfile", { firstOutreachPerWeek: v });
  };
  return (
    <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
      Suggest
      <select className="rounded-lg bg-white px-1.5 py-0.5 ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-700" value={value} onChange={(e) => set(Number(e.target.value))}>
        {[0, 1, 2, 3, 5, 7, 10, 15].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      first messages a week on Today, closest-goal and warm intros first.
    </p>
  );
};
