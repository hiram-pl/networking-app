import { DateIso, sqliteFalse, sqliteTrue } from "@evolu/common";
import {
  addDays,
  askWarningMessage,
  checkBeforeAsk,
  firstMessageDraft,
  greetByFirstName,
  matchOffersToNeeds,
  type InteractionPurpose,
} from "@networking-app/core";
import { buildDraftPrompt, describeClaudeError, MessageDraft, restore } from "@networking-app/core/ai";
import { useMemo, useState, type FC } from "react";
import { useAi } from "../ai.ts";
import {
  factsQuery,
  LongText,
  myProfileQuery,
  needsQuery,
  nowIso,
  offersQuery,
  useEvolu,
  useQueries,
  type ContactRow,
} from "../db.ts";
import { SendPreview, useRoute } from "./AiSettings.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const linkClass =
  "rounded-lg px-3 py-1.5 text-sm font-medium text-sky-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-sky-400 dark:ring-slate-700 dark:hover:bg-slate-800";

/** Shown on someone you've never contacted: a give-first draft, ways to send it, and logging. */
export const FirstOutreach: FC<{ contact: ContactRow }> = ({ contact: c }) => {
  const [facts, needs, offers, profiles] = useQueries([factsQuery, needsQuery, offersQuery, myProfileQuery]);
  const { insert, update } = useEvolu();
  const ai = useAi();
  const route = useRoute(ai, "draft");

  const theirNeeds = needs.filter((n) => n.contactId === c.id);
  const safeFacts = facts.filter((f) => f.contactId === c.id && f.isPrivate !== sqliteTrue);
  const match = matchOffersToNeeds(
    offers.map((o) => ({ id: o.id, text: o.text, tags: o.tags ?? null })),
    theirNeeds.map((n) => ({ id: n.id, contactId: n.contactId, text: n.text, tags: n.tags ?? null })),
  )[0];
  const oneLiner = profiles[0]?.oneLiner ?? null;

  const initial = useMemo(
    () =>
      firstMessageDraft({
        name: c.name,
        company: c.company ?? null,
        introducedBy: c.introducedBy ?? null,
        howWeMet: c.howWeMet ?? null,
        reason: c.relationshipContext ?? null,
        myOneLiner: oneLiner,
        give: match ? { need: match.need.text, offer: match.offer.text } : null,
      }),
    // Only on first render: after that the draft is yours to edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [purpose, setPurpose] = useState<InteractionPurpose>(match ? "give" : "catchUp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const context = [
    c.title ? `Their title: ${c.title}` : "",
    c.introducedBy ? `Introduced by: ${c.introducedBy}` : "",
    c.howWeMet ? `How we met: ${c.howWeMet}` : "",
    c.relationshipContext ? `Why connect: ${c.relationshipContext}` : "",
    ...theirNeeds.map((n) => `They need: ${n.text}`),
    ...(match ? [`I can offer: ${match.offer.text}`] : []),
    ...safeFacts.map((f) => `About them: ${f.text}`),
    oneLiner ? `About me: ${oneLiner}` : "",
  ].filter(Boolean);
  const people = [{ id: c.id, name: c.name, company: c.company ?? null }];
  const prepared = buildDraftPrompt({
    purpose: "A first message to someone I have never contacted before",
    draft: { subject, body },
    context,
    people,
  });

  const improve = async () => {
    if (!route.ok) return;
    setBusy(true);
    setError(null);
    try {
      const out =
        route.provider === "claude" && ai.claude
          ? await ai.claude.json(prepared.system, prepared.user, MessageDraft, { effort: "low" })
          : await ai.ollama.chatJson(prepared.system, prepared.user, MessageDraft);
      setSubject(restore(out.subject, prepared.pseudonyms));
      setBody(greetByFirstName(restore(out.body, prepared.pseudonyms), c.name));
    } catch (e) {
      setError(describeClaudeError(e));
    } finally {
      setBusy(false);
    }
  };

  const askCheck = purpose === "ask" ? checkBeforeAsk([], 90, new Date()) : null;
  const logSent = () => {
    const notes = LongText.orNull(`${subject}\n\n${body}`.trim().slice(0, 20_000));
    insert("interaction", { contactId: c.id, at: nowIso(), purpose, initiatedByMe: sqliteTrue, gotReply: null, notes });
  };
  const alreadyKnow = () =>
    insert("interaction", {
      contactId: c.id,
      at: nowIso(),
      purpose: "catchUp",
      initiatedByMe: sqliteFalse,
      gotReply: null,
      notes: LongText.orNull("Already knew each other before adding them here."),
    });

  const mailto = c.email
    ? `mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null;

  return (
    <Card className="ring-sky-200 dark:ring-sky-900">
      <h3 className="text-sm font-medium">You haven&apos;t reached out yet</h3>
      <Muted>
        A first message that leads with something useful gets more replies. Edit the draft, send it your usual
        way, then mark it sent so the app can track the reply.
      </Muted>

      <div className="mt-3 grid gap-2">
        <Field label="Subject">
          <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Message">
          <textarea className={inputClass} rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(body).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? "Copied ✓" : "Copy"}
        </Button>
        {mailto && <a className={linkClass} href={mailto}>Email it</a>}
        {c.linkedinUrl && <a className={linkClass} href={c.linkedinUrl} target="_blank" rel="noreferrer">Open LinkedIn</a>}
        {c.phone && <a className={linkClass} href={`sms:${c.phone}?&body=${encodeURIComponent(body)}`}>Text it</a>}
        <Button disabled={!route.ok || busy} onClick={() => void improve()}>{busy ? "Improving…" : "Improve with AI"}</Button>
      </div>
      <div className="mt-1">
        <SendPreview route={route} payload={`${prepared.system}\n\n---\n\n${prepared.user}`} />
      </div>
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}

      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
        <Field label="This message is mainly">
          <select className={inputClass} value={purpose} onChange={(e) => setPurpose(e.target.value as InteractionPurpose)}>
            <option value="give">Giving something</option>
            <option value="catchUp">Saying hello</option>
            <option value="ask">An ask</option>
          </select>
        </Field>
        <Button variant="primary" onClick={logSent}>I sent it</Button>
        <Button onClick={alreadyKnow}>We already know each other</Button>
        <Button onClick={() => update("contact", { id: c.id, snoozedUntil: DateIso.orThrow(addDays(new Date(), 30).toISOString()) })}>
          Not now
        </Button>
      </div>
      {askCheck && askCheck.warnings.length > 0 && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
          {askCheck.warnings.map((w) => askWarningMessage(w)).join(" ")}
        </p>
      )}
    </Card>
  );
};
