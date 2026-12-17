import { CLOSENESS_LABELS, reconnectDue, type Closeness as CoreCloseness, type DueStatus } from "@networking-app/core";
import { useState, type FC } from "react";
import { contactsQuery, interactionsQuery, useQueries, type ContactRow } from "../db.ts";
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

export const Contacts: FC = () => {
  const [contacts, interactions] = useQueries([contactsQuery, interactionsQuery]);
  const [adding, setAdding] = useState(contacts.length === 0);
  const [filter, setFilter] = useState("");
  const last = lastInteractionByContact(interactions);
  const q = filter.trim().toLowerCase();
  const shown = q
    ? contacts.filter((c) => [c.name, c.company, c.title, c.city].some((v) => v?.toLowerCase().includes(q)))
    : contacts;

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
      </div>
      {adding && <ContactForm onDone={() => setAdding(false)} />}
      {shown.length === 0 ? (
        <Muted>{contacts.length === 0 ? "No contacts yet." : "No matches."}</Muted>
      ) : (
        shown.map((c) => <ContactListItem key={c.id} contact={c} lastInteractionAt={last.get(c.id) ?? null} />)
      )}
    </div>
  );
};

const ContactListItem: FC<{ contact: ContactRow; lastInteractionAt: string | null }> = ({ contact: c, lastInteractionAt }) => {
  const { openContact } = useNav();
  const reconnect = reconnectDue(toCadenceContact(c, lastInteractionAt), new Date());
  const desired = c.desiredCloseness as CoreCloseness | null;
  return (
    <button className="block w-full text-left" onClick={() => openContact(c.id)}>
      <Card className="transition hover:ring-slate-400 dark:hover:ring-slate-600">
        <div className="flex items-center gap-3">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[reconnect.status]}`} title={reconnect.status} />
          <div className="min-w-0 flex-1">
            <h3 className="font-medium">{c.name}</h3>
            <p className="truncate text-sm text-slate-600 dark:text-slate-400">
              {[c.title, c.company, c.city].filter(Boolean).join(" · ") || "—"}
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-slate-500">
            <div>{desired ? CLOSENESS_LABELS[desired] : ""}</div>
            <div>reconnect {formatDays(reconnect.dueInDays)}</div>
          </div>
        </div>
      </Card>
    </button>
  );
};
