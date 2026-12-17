import { NonEmptyTrimmedString1000, sqliteTrue } from "@evolu/common";
import { buildDossier, dossierToText, matchOffersToNeeds } from "@networking-app/core";
import { useState, type FC } from "react";
import {
  contactsQuery,
  factsQuery,
  followUpsQuery,
  interactionsQuery,
  LongText,
  meetingsQuery,
  needsQuery,
  offersQuery,
  profileEventsQuery,
  useEvolu,
  useQueries,
} from "../db.ts";
import { AiResearch } from "./AiResearch.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

export const DossierView: FC<{ contactId: string; meetingId: string | null; onBack: () => void }> = ({
  contactId,
  meetingId,
  onBack,
}) => {
  const [contacts, interactions, followUps, facts, events, needs, offers, meetings] = useQueries([
    contactsQuery,
    interactionsQuery,
    followUpsQuery,
    factsQuery,
    profileEventsQuery,
    needsQuery,
    offersQuery,
    meetingsQuery,
  ]);
  const { update } = useEvolu();
  const [editingResearch, setEditingResearch] = useState(false);
  const [copied, setCopied] = useState(false);
  const c = contacts.find((x) => x.id === contactId);
  if (!c) return <Muted>Contact not found.</Muted>;

  const meeting =
    meetings.find((m) => m.id === meetingId) ??
    meetings.find((m) => m.contactId === c.id && m.done !== sqliteTrue && Date.parse(m.at) > Date.now() - 864e5) ??
    null;
  const theirNeeds = needs.filter((n) => n.contactId === c.id);
  const matches = matchOffersToNeeds(
    offers.map((o) => ({ id: o.id, text: o.text, tags: o.tags ?? null })),
    theirNeeds.map((n) => ({ id: n.id, contactId: n.contactId, text: n.text, tags: n.tags ?? null })),
  );

  const dossier = buildDossier({
    now: new Date(),
    contact: {
      name: c.name,
      title: c.title ?? null,
      company: c.company ?? null,
      city: c.city ?? null,
      howWeMet: c.howWeMet ?? null,
      introducedBy: c.introducedBy ?? null,
      relationshipContext: c.relationshipContext ?? null,
      linkedinUrl: c.linkedinUrl ?? null,
      websiteUrl: c.websiteUrl ?? null,
    },
    meeting: meeting ? { at: meeting.at, goal: meeting.goal ?? null, reason: meeting.reason ?? null } : null,
    facts: facts.filter((f) => f.contactId === c.id).map((f) => ({ text: f.text, isPrivate: f.isPrivate === sqliteTrue })),
    interactions: interactions
      .filter((i) => i.contactId === c.id)
      .map((i) => ({ at: i.at, purpose: i.purpose ?? "catchUp", notes: i.notes ?? null })),
    profileEvents: events
      .filter((e) => e.contactId === c.id)
      .map((e) => ({ at: e.at ?? e.createdAt, kind: e.kind, from: e.fromValue ?? null, to: e.toValue ?? null })),
    openFollowUps: followUps
      .filter((f) => f.contactId === c.id && f.done !== sqliteTrue)
      .map((f) => ({ description: f.description ?? "" })),
    needs: theirNeeds.map((n) => ({ text: n.text })),
    canOffer: matches.map((m) => ({ offer: m.offer.text, forNeed: m.need.text })),
    research: c.research ?? null,
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Button onClick={onBack}>← Back</Button>
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(dossierToText(dossier)).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied ✓" : "Copy (without private)"}
        </Button>
      </div>
      <Card>
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Pre-meeting dossier</p>
        <h2 className="mt-1 text-lg font-semibold">{dossier.headline}</h2>
      </Card>

      {meeting && <MeetingGoal meetingId={meeting.id} goal={meeting.goal ?? ""} reason={meeting.reason ?? ""} />}

      {dossier.sections
        .filter((s) => s.title !== "This meeting")
        .map((s) => (
          <Card
            key={s.title}
            className={s.private ? "bg-amber-50 ring-amber-200 dark:bg-amber-950/40 dark:ring-amber-900" : ""}
          >
            <h3 className="mb-1.5 text-sm font-medium">{s.title}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {s.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </Card>
        ))}

      <Card>
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="text-sm font-medium">Research notes</h3>
          {!editingResearch && <Button onClick={() => setEditingResearch(true)}>{c.research ? "Edit" : "Add"}</Button>}
        </div>
        {editingResearch ? (
          <ResearchEditor
            initial={c.research ?? ""}
            onSave={(value) => {
              update("contact", { id: c.id, research: value });
              setEditingResearch(false);
            }}
            onCancel={() => setEditingResearch(false)}
          />
        ) : (
          <Muted>
            {c.research
              ? "Shown above under Research."
              : "Career milestones, expertise, recent news, things they've made. Write your own, or research with AI below."}
          </Muted>
        )}
      </Card>

      {!editingResearch && <AiResearch contact={c} />}
    </div>
  );
};

const ResearchEditor: FC<{
  initial: string;
  onSave: (v: typeof LongText.Output | null) => void;
  onCancel: () => void;
}> = ({ initial, onSave, onCancel }) => {
  const [text, setText] = useState(initial);
  return (
    <div className="space-y-2">
      <textarea className={inputClass} rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="One point per line" />
      <div className="flex gap-2">
        <Button
          variant="primary"
          onClick={() => {
            if (!text.trim()) return onSave(null);
            const v = LongText.fromUnknown(text.trim());
            if (v.ok) onSave(v.value);
            else alert("Too long.");
          }}
        >
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
};

const MeetingGoal: FC<{ meetingId: string; goal: string; reason: string }> = ({ meetingId, goal, reason }) => {
  const [meetings] = useQueries([meetingsQuery]);
  const { update } = useEvolu();
  const m = meetings.find((x) => x.id === meetingId);
  const [g, setG] = useState(goal);
  const [r, setR] = useState(reason);
  if (!m) return null;
  const save = () => {
    const parse = (v: string) => {
      if (!v.trim()) return null;
      const p = NonEmptyTrimmedString1000.fromUnknown(v.trim());
      return p.ok ? p.value : null;
    };
    update("meeting", { id: m.id, goal: parse(g), reason: parse(r) });
  };
  return (
    <Card className="ring-sky-200 dark:ring-sky-900">
      <h3 className="text-sm font-medium">This meeting · {new Date(m.at).toLocaleString()}</h3>
      <div className="mt-2 grid gap-2">
        <Field label="Why we're meeting">
          <input className={inputClass} value={r} onChange={(e) => setR(e.target.value)} onBlur={save} />
        </Field>
        <Field label="What I want from this conversation">
          <input className={inputClass} value={g} onChange={(e) => setG(e.target.value)} onBlur={save} placeholder="Be specific: advice on X, an intro to Y, learn Z" />
        </Field>
      </div>
    </Card>
  );
};
