import { NonEmptyTrimmedString1000, sqliteTrue } from "@evolu/common";
import { matchOffersToNeeds } from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import { contactsQuery, needsQuery, nowIso, offersQuery, useEvolu, useQueries, type ContactRow } from "../db.ts";
import { useNav } from "../nav.tsx";
import { Intros } from "./Intros.tsx";
import { Button, Card, inputClass, Muted } from "./ui.tsx";

const text1000 = (v: string) => {
  if (!v.trim()) return null;
  const p = NonEmptyTrimmedString1000.fromUnknown(v.trim());
  return p.ok ? p.value : null;
};

export const Give: FC = () => {
  const [offers, needs, contacts] = useQueries([offersQuery, needsQuery, contactsQuery]);
  const { insert, update } = useEvolu();
  const { openContact } = useNav();
  const [text, setText] = useState("");
  const [tags, setTags] = useState("");
  const byId = new Map<string, ContactRow>(contacts.map((c) => [c.id, c]));
  const liveNeeds = needs.filter((n) => byId.has(n.contactId));
  const matches = matchOffersToNeeds(
    offers.map((o) => ({ id: o.id, text: o.text, tags: o.tags ?? null })),
    liveNeeds.map((n) => ({ id: n.id, contactId: n.contactId, text: n.text, tags: n.tags ?? null })),
  );
  const matchedNeedIds = new Set(matches.map((m) => m.need.id));
  const unmatched = liveNeeds.filter((n) => !matchedNeedIds.has(n.id));

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = text1000(text);
    if (!t) return;
    insert("offer", { text: t, tags: text1000(tags), archived: null });
    setText("");
    setTags("");
  };

  const logGive = (contactId: ContactRow["id"]) =>
    insert("interaction", { contactId, at: nowIso(), purpose: "give", initiatedByMe: sqliteTrue, gotReply: null });

  return (
    <div className="space-y-3">
      <Card>
        <h2 className="text-sm font-medium">What I can offer</h2>
        <p className="mb-2 text-xs text-slate-500">
          Intros, skills, feedback, resources, time. Give before you ask, and don&apos;t keep score. Tags improve matching.
        </p>
        <ul className="mb-3 space-y-1.5">
          {offers.map((o) => (
            <li key={o.id} className="flex items-start justify-between gap-2 text-sm">
              <span>
                {o.text}
                {o.tags && <span className="ml-1.5 text-xs text-slate-500">#{o.tags.split(",").map((t) => t.trim()).join(" #")}</span>}
              </span>
              <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => update("offer", { id: o.id, archived: sqliteTrue })}>
                remove
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="grid grid-cols-[1fr_8rem_auto] gap-2">
          <input className={inputClass} placeholder="e.g. Intros to Berkeley CS researchers" value={text} onChange={(e) => setText(e.target.value)} />
          <input className={inputClass} placeholder="tags" value={tags} onChange={(e) => setTags(e.target.value)} />
          <Button type="submit">Add</Button>
        </form>
      </Card>

      <h2 className="px-1 pt-2 text-sm font-medium">Ways to help right now</h2>
      {matches.length === 0 ? (
        <Muted>
          {offers.length === 0
            ? "Add what you can offer above, and record people's needs on their contact page."
            : "No matches yet. Record what people need on their contact pages."}
        </Muted>
      ) : (
        matches.map((m) => {
          const c = byId.get(m.need.contactId)!;
          return (
            <Card key={`${m.offer.id}:${m.need.id}`}>
              <button className="text-left" onClick={() => openContact(c.id)}>
                <p className="text-sm">
                  <span className="font-medium hover:underline">{c.name}</span> needs: {m.need.text}
                </p>
              </button>
              <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-400">You can offer: {m.offer.text}</p>
              <p className="mt-1 text-xs text-slate-500">
                matched on {[...m.match.sharedTags.map((t) => `#${t}`), ...m.match.sharedKeywords].join(", ")}
              </p>
              <div className="mt-2 flex gap-1.5">
                <Button variant="primary" onClick={() => logGive(c.id)}>I helped</Button>
                <Button onClick={() => openContact(c.id)}>Open</Button>
              </div>
            </Card>
          );
        })
      )}

      {unmatched.length > 0 && (
        <Card>
          <h3 className="mb-1.5 text-sm font-medium">Open needs without a match</h3>
          <p className="mb-2 text-xs text-slate-500">Maybe someone you know can help: a great reason for a double opt-in intro.</p>
          <ul className="space-y-1 text-sm">
            {unmatched.map((n) => (
              <li key={n.id}>
                <button className="hover:underline" onClick={() => openContact(n.contactId)}>
                  {byId.get(n.contactId)?.name}
                </button>
                : {n.text}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Intros />
    </div>
  );
};
