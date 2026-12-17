import { NonEmptyTrimmedString100, sqliteTrue } from "@evolu/common";
import { coffeeInviteDraft, peopleInCity } from "@networking-app/core";
import { useState, type FC, type FormEvent } from "react";
import {
  contactsQuery,
  interactionsQuery,
  isoFromDate,
  LongText,
  nowIso,
  tripInvitesQuery,
  tripsQuery,
  useEvolu,
  useQueries,
  type ContactRow,
  type TripInviteRow,
  type TripRow,
} from "../db.ts";
import { lastInteractionByContact } from "../model.ts";
import { useNav } from "../nav.tsx";
import { Button, Card, Field, inputClass, Muted } from "./ui.tsx";

const linkClass =
  "rounded-lg px-3 py-1.5 text-sm font-medium text-sky-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-sky-400 dark:ring-slate-700 dark:hover:bg-slate-800";

const fmt = (iso: string) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
export const tripWhen = (t: TripRow) => {
  const a = new Date(t.startsOn);
  const b = new Date(t.endsOn);
  if (fmt(t.startsOn) === fmt(t.endsOn)) return `on ${fmt(t.startsOn)}`;
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `${fmt(t.startsOn)}–${b.getDate()}` : `${fmt(t.startsOn)}–${fmt(t.endsOn)}`;
};
const dateInput = (v: string) => {
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  return isoFromDate(new Date(y, m - 1, d, 12));
};

/** On Today: upcoming trips and who's there, plus "plan a trip". */
export const TripsCard: FC = () => {
  const [trips, contacts, invites] = useQueries([tripsQuery, contactsQuery, tripInvitesQuery]);
  const { openTrip } = useNav();
  const [adding, setAdding] = useState(false);
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const upcoming = trips.filter((t) => new Date(t.endsOn) >= today);

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Trips</h2>
        {!adding && <Button onClick={() => setAdding(true)}>Plan a trip</Button>}
      </div>
      {adding && <TripForm contacts={contacts} onDone={() => setAdding(false)} />}
      {upcoming.length === 0 && !adding ? (
        <Muted>Traveling? Add the trip to see who you know there and invite them for coffee.</Muted>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {upcoming.map((t) => {
            const n = peopleInCity(contacts, t.city, new Date()).length;
            const invited = invites.filter((i) => i.tripId === t.id).length;
            return (
              <li key={t.id}>
                <button className="text-left text-sm hover:underline" onClick={() => openTrip(t.id)}>
                  <span className="font-medium">{t.city}</span> {tripWhen(t)} · {n} {n === 1 ? "person" : "people"} there
                  {invited ? ` · ${invited} invited` : ""}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

const TripForm: FC<{ contacts: ReadonlyArray<ContactRow>; onDone: () => void }> = ({ contacts, onDone }) => {
  const { insert } = useEvolu();
  const { openTrip } = useNav();
  const [city, setCity] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cities = [...new Set(contacts.map((c) => c.city).filter((c): c is NonNullable<typeof c> => !!c))].sort();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = NonEmptyTrimmedString100.orNull(city.trim());
    if (!c || !start) return setError("Add a city and dates.");
    if (end && end < start) return setError("The trip ends before it starts.");
    const r = insert("trip", { city: c, startsOn: dateInput(start), endsOn: dateInput(end || start), notes: null }, { onSuccess: () => openTrip(r.id) });
    onDone();
  };
  return (
    <form onSubmit={submit} className="mt-2 grid grid-cols-2 gap-2">
      <div className="col-span-2">
        <Field label="City">
          <input className={inputClass} list="known-cities" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. New York" />
          <datalist id="known-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
      </div>
      <Field label="From">
        <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      <Field label="To">
        <input type="date" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
      </Field>
      {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
      <div className="col-span-2 flex gap-2">
        <Button type="submit" variant="primary">Save trip</Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
};

/** City mode: who's there, best to see first, with coffee invites. */
export const TripView: FC<{ tripId: string; onBack: () => void }> = ({ tripId, onBack }) => {
  const [trips, contacts, interactions, invites] = useQueries([tripsQuery, contactsQuery, interactionsQuery, tripInvitesQuery]);
  const { update } = useEvolu();
  const t = trips.find((x) => x.id === tripId);
  if (!t) return <Muted>Trip not found.</Muted>;
  const last = lastInteractionByContact(interactions);
  const people = peopleInCity(
    contacts.map((c) => ({ ...c, lastInteractionAt: last.get(c.id) ?? null })),
    t.city,
    new Date(),
  );
  const inviteFor = (contactId: string) => invites.find((i) => i.tripId === t.id && i.contactId === contactId);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Button onClick={onBack}>← Back</Button>
        <Button variant="danger" onClick={() => confirm(`Delete the ${t.city} trip?`) && (update("trip", { id: t.id, isDeleted: sqliteTrue }), onBack())}>
          Delete trip
        </Button>
      </div>
      <Card>
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">City mode</p>
        <h2 className="mt-1 text-lg font-semibold">
          {t.city} {tripWhen(t)}
        </h2>
        <Muted>
          {people.length === 0
            ? "No one in your contacts lists this city. Add cities to contacts to see them here."
            : `${people.length} ${people.length === 1 ? "person" : "people"} you know here, closest goal and longest since you've seen them first.`}
        </Muted>
      </Card>
      {people.map(({ person: c, daysSince }) => (
        <TripPerson key={c.id} trip={t} contact={c} daysSince={daysSince} invite={inviteFor(c.id)} />
      ))}
    </div>
  );
};

const TripPerson: FC<{
  trip: TripRow;
  contact: ContactRow;
  daysSince: number | null;
  invite: TripInviteRow | undefined;
}> = ({ trip: t, contact: c, daysSince, invite }) => {
  const { insert, update } = useEvolu();
  const { openContact } = useNav();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const draft = coffeeInviteDraft({ name: c.name, city: t.city, when: tripWhen(t), firstTime: daysSince == null });

  const markInvited = () => {
    insert("tripInvite", { tripId: t.id, contactId: c.id, status: "invited" });
    insert("interaction", {
      contactId: c.id,
      at: nowIso(),
      purpose: "catchUp",
      initiatedByMe: sqliteTrue,
      gotReply: null,
      notes: LongText.orNull(`Coffee invite: ${t.city} ${tripWhen(t)}`),
    });
    setOpen(false);
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <button className="text-left" onClick={() => openContact(c.id)}>
          <h3 className="font-medium hover:underline">{c.name}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {[c.title, c.company].filter(Boolean).join(" · ") || "—"} ·{" "}
            {daysSince == null ? "not contacted yet" : daysSince === 0 ? "in touch today" : `last in touch ${daysSince}d ago`}
          </p>
        </button>
        {invite && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
            {invite.status === "yes" ? "coming ✓" : invite.status === "no" ? "can't make it" : "invited"}
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {!invite && <Button variant="primary" onClick={() => setOpen(!open)}>{open ? "Hide invite" : "Invite for coffee"}</Button>}
        {invite?.status === "invited" && (
          <>
            <Button variant="primary" onClick={() => update("tripInvite", { id: invite.id, status: "yes" })}>They said yes</Button>
            <Button onClick={() => update("tripInvite", { id: invite.id, status: "no" })}>Can&apos;t make it</Button>
          </>
        )}
        {invite?.status === "yes" && <Button onClick={() => openContact(c.id)}>Plan the meeting…</Button>}
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <pre className="rounded-lg bg-slate-50 p-2.5 font-sans text-sm whitespace-pre-wrap dark:bg-slate-800">{draft.body}</pre>
          <div className="flex flex-wrap gap-1.5">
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
            {c.email && (
              <a className={linkClass} href={`mailto:${c.email}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`}>
                Email
              </a>
            )}
            {c.phone && <a className={linkClass} href={`sms:${c.phone}?&body=${encodeURIComponent(draft.body)}`}>Text</a>}
            <Button variant="primary" onClick={markInvited}>I invited them</Button>
          </div>
        </div>
      )}
    </Card>
  );
};
