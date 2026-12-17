import type { CadenceContact, Closeness, OutreachInteraction } from "@networking-app/core";
import type { ContactRow, InteractionRow } from "./db.ts";

/** Latest interaction time per contact (interactions arrive sorted newest first). */
export const lastInteractionByContact = (interactions: ReadonlyArray<InteractionRow>) => {
  const map = new Map<string, string>();
  for (const i of interactions) if (!map.has(i.contactId)) map.set(i.contactId, i.at);
  return map;
};

/** When you first reached out, per contact, if their first interaction was your own outreach. */
export const firstOutreachByContact = (interactions: ReadonlyArray<InteractionRow>) => {
  const first = new Map<string, InteractionRow>();
  for (const i of interactions) first.set(i.contactId, i); // newest first, so the last write is the oldest
  const out = new Map<string, string>();
  for (const [id, i] of first) if (i.initiatedByMe === 1) out.set(id, i.at);
  return out;
};

export const toCadenceContact = (
  c: ContactRow,
  lastInteractionAt: string | null,
  firstOutreachAt: string | null = null,
): CadenceContact & { birthday: string | null } => ({
  id: c.id,
  createdAt: c.createdAt,
  currentCloseness: (c.currentCloseness ?? null) as Closeness | null,
  desiredCloseness: (c.desiredCloseness ?? null) as Closeness | null,
  reconnectEveryDays: c.reconnectEveryDays ?? null,
  recheckEveryDays: c.recheckEveryDays ?? null,
  lastInteractionAt,
  lastRecheckAt: c.lastRecheckAt ?? null,
  snoozedUntil: c.snoozedUntil ?? null,
  birthday: c.birthday ?? null,
  firstOutreachAt,
  warm: !!(c.introducedBy || c.howWeMet),
});

export const toOutreach = (i: InteractionRow): OutreachInteraction => ({
  contactId: i.contactId,
  at: i.at,
  initiatedByMe: i.initiatedByMe === 1,
  purpose: i.purpose ?? "catchUp",
  gotReply: i.gotReply == null ? null : i.gotReply === 1,
});

export const formatDays = (days: number): string => {
  const abs = Math.abs(days);
  const unit =
    abs >= 365 ? `${Math.round(abs / 365)}y` : abs >= 60 ? `${Math.round(abs / 30)}mo` : `${abs}d`;
  return days < 0 ? `${unit} overdue` : days === 0 ? "today" : `in ${unit}`;
};
