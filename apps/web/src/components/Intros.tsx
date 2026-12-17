import { NonEmptyTrimmedString1000, sqliteTrue } from "@evolu/common";
import { introDrafts, pairKey, suggestIntros, type IntroPerson } from "@networking-app/core";
import { useState, type FC } from "react";
import {
  contactsQuery,
  insightsQuery,
  introsQuery,
  LongText,
  needsQuery,
  nowIso,
  useEvolu,
  useQueries,
  type ContactRow,
  type IntroRow,
} from "../db.ts";
import { useNav } from "../nav.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const s1000 = (v: string) => NonEmptyTrimmedString1000.orNull(v.trim().slice(0, 1000));
const linkClass =
  "rounded-lg px-3 py-1.5 text-sm font-medium text-sky-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-sky-400 dark:ring-slate-700 dark:hover:bg-slate-800";

const toPerson = (c: ContactRow, adviceTopics: string[] = []): IntroPerson => ({
  id: c.id,
  name: c.name,
  title: c.title ?? null,
  company: c.company ?? null,
  expertise: c.expertise ?? null,
  adviceTopics,
  currentCloseness: c.currentCloseness ?? null,
});

/** Intros you could make (from needs × expertise), and the double opt-in flow for each. */
export const Intros: FC = () => {
  const [contacts, needs, insights, intros] = useQueries([contactsQuery, needsQuery, insightsQuery, introsQuery]);
  const { insert } = useEvolu();
  const [manual, setManual] = useState(false);
  const byId = new Map<string, ContactRow>(contacts.map((c) => [c.id, c]));
  const topicsById = new Map<string, string[]>();
  for (const i of insights) if (i.topic) topicsById.set(i.contactId, [...(topicsById.get(i.contactId) ?? []), i.topic]);
  const people = contacts.map((c) => toPerson(c, topicsById.get(c.id) ?? []));

  const suggestions = suggestIntros({
    people,
    needs: needs.filter((n) => byId.has(n.contactId)).map((n) => ({ contactId: n.contactId, text: n.text, tags: n.tags ?? null })),
    exclude: new Set(intros.map((i) => pairKey(i.neederId, i.helperId))),
    limit: 5,
  });
  const active = intros.filter((i) => i.status === "asking" && byId.has(i.neederId) && byId.has(i.helperId));
  const startIntro = (neederId: ContactRow["id"], helperId: ContactRow["id"], need: string, topic: string) => {
    const n = s1000(need);
    if (n) insert("intro", { neederId, helperId, need: n, topic: s1000(topic), status: "asking", neederAgreed: null, helperAgreed: null });
  };
  const dismiss = (neederId: ContactRow["id"], helperId: ContactRow["id"], need: string) => {
    const n = s1000(need);
    if (n) insert("intro", { neederId, helperId, need: n, topic: null, status: "dismissed", neederAgreed: null, helperAgreed: null });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Intros you could make</h2>
        {!manual && <Button onClick={() => setManual(true)}>Introduce two people</Button>}
      </div>
      {manual && <ManualIntro contacts={contacts} onStart={(a, b, need) => { startIntro(a, b, need, ""); setManual(false); }} onCancel={() => setManual(false)} />}

      {active.map((i) => (
        <IntroCard key={i.id} intro={i} needer={byId.get(i.neederId)!} helper={byId.get(i.helperId)!} topicsById={topicsById} />
      ))}

      {suggestions.length === 0 && active.length === 0 ? (
        <Muted>
          When people&apos;s needs match someone else&apos;s expertise, intros show up here. Add needs and expertise on contacts.
        </Muted>
      ) : (
        suggestions.map((s) => {
          const a = byId.get(s.neederId)!;
          const b = byId.get(s.helperId)!;
          return (
            <Card key={pairKey(s.neederId, s.helperId)}>
              <p className="text-sm">
                <span className="font-medium">{a.name}</span> needs: {s.need}
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-900 dark:text-slate-100">{b.name}</span> knows {s.topic}
                {b.title ? ` · ${b.title}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button variant="primary" onClick={() => startIntro(a.id, b.id, s.need, s.topic)}>Ask both first</Button>
                <Button onClick={() => dismiss(a.id, b.id, s.need)}>Not a fit</Button>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
};

const ManualIntro: FC<{
  contacts: ReadonlyArray<ContactRow>;
  onStart: (a: ContactRow["id"], b: ContactRow["id"], need: string) => void;
  onCancel: () => void;
}> = ({ contacts, onStart, onCancel }) => {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [why, setWhy] = useState("");
  const pick = (id: string) => contacts.find((c) => c.id === id)?.id;
  return (
    <Card>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Introduce">
          <select className={inputClass} value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">Choose…</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="to">
          <select className={inputClass} value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Choose…</option>
            {contacts.filter((c) => c.id !== a).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label={`What ${contacts.find((c) => c.id === a)?.name.split(" ")[0] ?? "the first person"} is working on or looking for`}>
            <input className={inputClass} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. raising a seed round" />
          </Field>
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <Button
          variant="primary"
          disabled={!pick(a) || !pick(b) || !why.trim()}
          onClick={() => onStart(pick(a)!, pick(b)!, why)}
        >
          Start (ask both first)
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </Card>
  );
};

const DraftBox: FC<{ label: string; to: ContactRow; draft: { subject: string; body: string }; cc?: ContactRow }> = ({ label, to, draft, cc }) => {
  const [copied, setCopied] = useState(false);
  const mailto = to.email
    ? `mailto:${to.email}?${cc?.email ? `cc=${encodeURIComponent(cc.email)}&` : ""}subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`
    : null;
  return (
    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <pre className="mt-1 font-sans text-sm whitespace-pre-wrap">{draft.body}</pre>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(draft.body).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied ✓" : "Copy"}
        </Button>
        {mailto && <a className={linkClass} href={mailto}>Email</a>}
      </div>
    </div>
  );
};

const IntroCard: FC<{ intro: IntroRow; needer: ContactRow; helper: ContactRow; topicsById: Map<string, string[]> }> = ({
  intro: i,
  needer,
  helper,
  topicsById,
}) => {
  const { update, insert } = useEvolu();
  const { openContact } = useNav();
  const d = introDrafts(toPerson(needer), toPerson(helper, topicsById.get(helper.id) ?? []), i.need ?? "", i.topic ?? "");
  const bothYes = i.neederAgreed === sqliteTrue && i.helperAgreed === sqliteTrue;
  const agree = (field: "neederAgreed" | "helperAgreed", v: boolean) =>
    update("intro", { id: i.id, [field]: v ? sqliteTrue : null });

  const markIntroduced = () => {
    update("intro", { id: i.id, status: "introduced" });
    const notes = LongText.orNull(`Introduced ${needer.name} and ${helper.name}`);
    // An intro is a give for both people.
    for (const c of [needer, helper])
      insert("interaction", { contactId: c.id, at: nowIso(), purpose: "give", initiatedByMe: sqliteTrue, gotReply: null, notes });
  };

  return (
    <Card className="ring-sky-200 dark:ring-sky-900">
      <p className="text-sm">
        <button className="font-medium hover:underline" onClick={() => openContact(needer.id)}>{needer.name}</button>
        {" ↔ "}
        <button className="font-medium hover:underline" onClick={() => openContact(helper.id)}>{helper.name}</button>
        <span className="text-slate-500"> · {i.need}</span>
      </p>
      <Muted>Double opt-in: ask each person first. Only connect them once both say yes.</Muted>
      {!bothYes ? (
        <div className="mt-2 space-y-2">
          <DraftBox label={`1. Ask ${helper.name.split(" ")[0]} (it's their time)`} to={helper} draft={d.toHelper} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={i.helperAgreed === sqliteTrue} onChange={(e) => agree("helperAgreed", e.target.checked)} />
            {helper.name.split(" ")[0]} said yes
          </label>
          <DraftBox label={`2. Ask ${needer.name.split(" ")[0]}`} to={needer} draft={d.toNeeder} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={i.neederAgreed === sqliteTrue} onChange={(e) => agree("neederAgreed", e.target.checked)} />
            {needer.name.split(" ")[0]} said yes
          </label>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <DraftBox label="3. Both said yes: send the intro" to={needer} cc={helper} draft={d.intro} />
          <Button variant="primary" onClick={markIntroduced}>I made the intro</Button>
        </div>
      )}
      <div className="mt-2">
        <Button onClick={() => update("intro", { id: i.id, status: "dismissed" })}>Someone said no / drop it</Button>
      </div>
    </Card>
  );
};
