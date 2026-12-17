import {
  AppName,
  between,
  createEvoluApp,
  createQueryBuilder,
  DateIso,
  Email,
  HttpUrl,
  id,
  Int,
  maxLength,
  NonEmptyTrimmedString,
  NonEmptyTrimmedString100,
  NonEmptyTrimmedString1000,
  nullOr,
  SqliteBoolean,
  sqliteTrue,
  union,
  WebSocketUrl,
  type EvoluApp,
  type EvoluAppAuth,
  type KyselyNotNull,
} from "@evolu/common";
import { createEvoluBinding } from "@evolu/react";
import { createEvoluDeps } from "@evolu/react-web";
import { createRun } from "@evolu/web";

/*
 * IMPORTANT: Evolu schemas are append-only. Tables and columns can be added,
 * but never renamed, removed, or changed in type, because older devices and
 * the relay keep syncing them. Choose names carefully.
 */

export const ContactId = id("Contact");
export type ContactId = typeof ContactId.Output;
export const InteractionId = id("Interaction");
export const FollowUpId = id("FollowUp");
export const FactId = id("Fact");
export const ProfileEventId = id("ProfileEvent");
export const NotificationLogId = id("NotificationLog");

/** 1 = acquaintance … 5 = inner circle. */
export const Closeness = between(1, 5)(Int);
/** An interval override in days (1 day to 10 years). */
export const IntervalDays = between(1, 3650)(Int);
export const LongText = maxLength(20_000)(NonEmptyTrimmedString);
export const Purpose = union("ask", "give", "catchUp", "meeting");
export const ProfileChangeKind = union("jobChange", "titleChange", "cityChange");

export const Schema = {
  contact: {
    id: ContactId,
    name: NonEmptyTrimmedString100,
    company: nullOr(NonEmptyTrimmedString100),
    title: nullOr(NonEmptyTrimmedString100),
    city: nullOr(NonEmptyTrimmedString100),
    email: nullOr(Email),
    phone: nullOr(NonEmptyTrimmedString100),
    linkedinUrl: nullOr(HttpUrl),
    websiteUrl: nullOr(HttpUrl),
    /** "MM-DD" or "YYYY-MM-DD". */
    birthday: nullOr(NonEmptyTrimmedString100),
    howWeMet: nullOr(NonEmptyTrimmedString1000),
    currentCloseness: nullOr(Closeness),
    desiredCloseness: nullOr(Closeness),
    reconnectEveryDays: nullOr(IntervalDays),
    recheckEveryDays: nullOr(IntervalDays),
    lastRecheckAt: nullOr(DateIso),
    snoozedUntil: nullOr(DateIso),
    /** Who introduced you (free text, or a contact's name). */
    introducedBy: nullOr(NonEmptyTrimmedString100),
    /** Why you're connected / what the relationship is about. */
    relationshipContext: nullOr(NonEmptyTrimmedString1000),
  },
  interaction: {
    id: InteractionId,
    contactId: ContactId,
    at: DateIso,
    purpose: Purpose,
    initiatedByMe: SqliteBoolean,
    gotReply: nullOr(SqliteBoolean),
    notes: nullOr(LongText),
  },
  followUp: {
    id: FollowUpId,
    contactId: ContactId,
    dueAt: DateIso,
    description: NonEmptyTrimmedString1000,
    done: nullOr(SqliteBoolean),
  },
  /** Things you know about someone. Private ones are never mentioned and never sent to cloud AI. */
  fact: {
    id: FactId,
    contactId: ContactId,
    text: NonEmptyTrimmedString1000,
    isPrivate: nullOr(SqliteBoolean),
  },
  /** Changes noticed at a manual profile re-check, e.g. a new job. */
  profileEvent: {
    id: ProfileEventId,
    contactId: ContactId,
    at: DateIso,
    kind: ProfileChangeKind,
    fromValue: nullOr(NonEmptyTrimmedString100),
    toValue: nullOr(NonEmptyTrimmedString100),
    /** Set once you've congratulated them or dismissed it. */
    handled: nullOr(SqliteBoolean),
  },
  /** Local-only (the `_` prefix: never synced): which reminders this device already notified. */
  _notificationLog: {
    id: NotificationLogId,
    key: NonEmptyTrimmedString1000,
  },
};

export type AppSchema = typeof Schema;
export type App = EvoluApp<AppSchema>;

export const run = createRun(createEvoluDeps());

export const {
  EvoluAppProvider,
  useEvolu,
  useQueries,
  useQuery,
  useOwnerSyncStatus,
} = createEvoluBinding<AppSchema>();

/**
 * "instant" skips the passkey for local development only. Each auth mode opens
 * a different device database, so they get different app names.
 */
export const authMode: "passkey" | "instant" =
  import.meta.env.VITE_AUTH === "instant" ? "instant" : "passkey";

export const appName = AppName.orThrow(
  authMode === "instant" ? "networking-app-dev" : "networking-app",
);

/**
 * No relay unless VITE_RELAY_URL is set: by default everything stays on this
 * device. (Omitting `transports` would use Evolu's free testing relay, whose
 * data may be deleted, so we never omit it.)
 */
const relayUrl = import.meta.env.VITE_RELAY_URL as string | undefined;
export const transports = relayUrl
  ? [{ type: "WebSocket" as const, url: WebSocketUrl.orThrow(relayUrl) }]
  : [];

export const createApp = (auth: EvoluAppAuth): Promise<App> =>
  run.orThrow(
    createEvoluApp(Schema, {
      appName,
      auth,
      createFirstAppOwner: auth.type === "InstantStart",
      transports,
      indexes: (create) => [
        create("interactionContactId").on("interaction").column("contactId"),
        create("followUpContactId").on("followUp").column("contactId"),
        create("contactCreatedAt").on("contact").column("createdAt"),
        create("factContactId").on("fact").column("contactId"),
        create("profileEventContactId").on("profileEvent").column("contactId"),
      ],
    }),
  );

const createQuery = createQueryBuilder(Schema);

export const contactsQuery = createQuery((db) =>
  db
    .selectFrom("contact")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("name", "is not", null)
    .$narrowType<{ name: KyselyNotNull }>()
    .orderBy("name"),
);
export type ContactRow = typeof contactsQuery.Row;

export const interactionsQuery = createQuery((db) =>
  db
    .selectFrom("interaction")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("at", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; at: KyselyNotNull }>()
    .orderBy("at", "desc"),
);
export type InteractionRow = typeof interactionsQuery.Row;

export const followUpsQuery = createQuery((db) =>
  db
    .selectFrom("followUp")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("dueAt", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; dueAt: KyselyNotNull }>()
    .orderBy("dueAt"),
);
export type FollowUpRow = typeof followUpsQuery.Row;

export const factsQuery = createQuery((db) =>
  db
    .selectFrom("fact")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("text", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; text: KyselyNotNull }>()
    .orderBy("createdAt"),
);
export type FactRow = typeof factsQuery.Row;

export const profileEventsQuery = createQuery((db) =>
  db
    .selectFrom("profileEvent")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("kind", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; kind: KyselyNotNull }>()
    .orderBy("at", "desc"),
);
export type ProfileEventRow = typeof profileEventsQuery.Row;

export const notificationLogQuery = createQuery((db) =>
  db
    .selectFrom("_notificationLog")
    .select(["id", "key"])
    .where("key", "is not", null)
    .$narrowType<{ key: KyselyNotNull }>(),
);

export const isoFromDate = (d: Date): DateIso => DateIso.orThrow(d.toISOString());

export const nowIso = (): DateIso => DateIso.orThrow(new Date().toISOString());
