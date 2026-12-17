import { NonEmptyTrimmedString1000, sqliteFalse, sqliteTrue } from "@evolu/common";
import { matchOffersToNeeds, POST_MEETING_FOLLOW_UP_HOURS } from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import {
  isoFromDate,
  LongText,
  meetingsQuery,
  needsQuery,
  offersQuery,
  useEvolu,
  useQueries,
  type ContactRow,
  type MeetingRow,
} from "../db.ts";
import { useNav } from "../nav.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const text1000 = (v: string) => {
  if (!v.trim()) return null;
  const p = NonEmptyTrimmedString1000.fromUnknown(v.trim());
  return p.ok ? p.value : null;
};

/** What this person is working on or looking for, and which of your offers fit. */
export const NeedsSection: FC<{ contactId: ContactRow["id"] }> = ({ contactId }) => {
  const [needs, offers] = useQueries([needsQuery, offersQuery]);
  const { insert, update } = useEvolu();
  const [text, setText] = useState("");
  const [tags, setTags] = useState("");
  const mine = needs.filter((n) => n.contactId === contactId);
  const matches = matchOffersToNeeds(
    offers.map((o) => ({ id: o.id, text: o.text, tags: o.tags ?? null })),
    mine.map((n) => ({ id: n.id, contactId: n.contactId, text: n.text, tags: n.tags ?? null })),
  );

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = text1000(text);
    if (!t) return;
    insert("need", { contactId, text: t, tags: text1000(tags), resolved: sqliteFalse });
    setText("");
    setTags("");
  };

  return (
    <Card>
      <h3 className="mb-1 text-sm font-medium">What they need</h3>
      <p className="mb-2 text-xs text-slate-500">What they&apos;re working on or looking for. You give first by helping here.</p>
      <ul className="mb-3 space-y-2">
        {mine.map((n) => {
          const fits = matches.filter((m) => m.need.id === n.id);
          return (
            <li key={n.id} className="text-sm">
              <div className="flex items-start justify-between gap-2">
                <span>
                  {n.text}
                  {n.tags && <span className="ml-1.5 text-xs text-slate-500">#{n.tags.split(",").map((t) => t.trim()).join(" #")}</span>}
                </span>
                <button className="shrink-0 text-xs text-slate-400 hover:text-emerald-600" onClick={() => update("need", { id: n.id, resolved: sqliteTrue })}>
                  resolved
                </button>
              </div>
              {fits.map((m) => (
                <p key={m.offer.id} className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                  ↳ You can offer: {m.offer.text}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="grid grid-cols-[1fr_8rem_auto] gap-2">
        <input className={inputClass} placeholder="e.g. Hiring a founding designer" value={text} onChange={(e) => setText(e.target.value)} />
        <input className={inputClass} placeholder="tags" value={tags} onChange={(e) => setTags(e.target.value)} />
        <Button type="submit">Add</Button>
      </form>
    </Card>
  );
};

const localInputValue = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Planned meetings: prep with the dossier beforehand, log how it went afterwards. */
export const MeetingsSection: FC<{ contactId: ContactRow["id"] }> = ({ contactId }) => {
  const [meetings] = useQueries([meetingsQuery]);
  const { insert } = useEvolu();
  const { openDossier } = useNav();
  const [planning, setPlanning] = useState(false);
  const tomorrow = new Date(Date.now() + 864e5);
  tomorrow.setHours(10, 0, 0, 0);
  const [at, setAt] = useState(localInputValue(tomorrow));
  const [reason, setReason] = useState("");
  const [goal, setGoal] = useState("");
  const open = meetings.filter((m) => m.contactId === contactId && m.done !== sqliteTrue);

  const plan = (e: FormEvent) => {
    e.preventDefault();
    const when = new Date(at);
    if (Number.isNaN(when.getTime())) return;
    insert("meeting", { contactId, at: isoFromDate(when), reason: text1000(reason), goal: text1000(goal), done: sqliteFalse });
    setPlanning(false);
    setReason("");
    setGoal("");
  };

  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-medium">Meetings</h3>
        <div className="flex gap-1.5">
          <Button onClick={() => openDossier(contactId, open[0]?.id ?? null)}>Dossier</Button>
          {!planning && <Button onClick={() => setPlanning(true)}>Plan a meeting</Button>}
        </div>
      </div>
      {open.length === 0 && !planning && <Muted>Nothing planned.</Muted>}
      <ul className="space-y-3">
        {open.map((m) => (
          <MeetingItem key={m.id} meeting={m} />
        ))}
      </ul>
      {planning && (
        <form onSubmit={plan} className="mt-2 grid gap-2">
          <Field label="When">
            <input className={inputClass} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </Field>
          <Field label="Why we're meeting">
            <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Intro from Sam; coffee chat about climate tech" />
          </Field>
          <Field label="What I want from this conversation">
            <input className={inputClass} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Be specific" />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary">Save</Button>
            <Button onClick={() => setPlanning(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </Card>
  );
};

const MeetingItem: FC<{ meeting: MeetingRow }> = ({ meeting: m }) => {
  const { insert, update } = useEvolu();
  const { openDossier } = useNav();
  const [debriefing, setDebriefing] = useState(false);
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState(true);
  const past = Date.parse(m.at) <= Date.now();

  const debrief = (e: FormEvent) => {
    e.preventDefault();
    const n = notes.trim() ? LongText.fromUnknown(notes.trim()) : null;
    if (n && !n.ok) return alert("Notes are too long.");
    insert("interaction", {
      contactId: m.contactId,
      at: m.at,
      purpose: "meeting",
      initiatedByMe: sqliteTrue,
      gotReply: sqliteTrue,
      notes: n?.value ?? null,
    });
    if (followUp)
      insert("followUp", {
        contactId: m.contactId,
        dueAt: isoFromDate(new Date(Math.max(Date.now(), Date.parse(m.at)) + POST_MEETING_FOLLOW_UP_HOURS * 3600_000)),
        description: NonEmptyTrimmedString1000.orThrow("Send a thank-you and recap with any action items you promised"),
        done: sqliteFalse,
      });
    update("meeting", { id: m.id, done: sqliteTrue });
  };

  return (
    <li className="text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{new Date(m.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>
          {m.reason && <p className="text-slate-600 dark:text-slate-400">{m.reason}</p>}
          <p className={m.goal ? "text-slate-600 dark:text-slate-400" : "text-amber-700 dark:text-amber-400"}>
            Goal: {m.goal ?? "not set yet"}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          {!past && <Button onClick={() => openDossier(m.contactId, m.id)}>Prep</Button>}
          {past && !debriefing && <Button variant="primary" onClick={() => setDebriefing(true)}>Log how it went</Button>}
          <button className="text-xs text-slate-400 hover:text-red-600" onClick={() => update("meeting", { id: m.id, done: sqliteTrue, isDeleted: sqliteTrue })}>
            cancel meeting
          </button>
        </div>
      </div>
      {debriefing && (
        <form onSubmit={debrief} className="mt-2 grid gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
          <Field label="Takeaways, what you promised, what they care about">
            <textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus />
          </Field>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} />
            Remind me to send a thank-you + recap within {POST_MEETING_FOLLOW_UP_HOURS}h
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="primary">Save</Button>
            <Button onClick={() => setDebriefing(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </li>
  );
};
