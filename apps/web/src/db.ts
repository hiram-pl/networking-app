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
export const OfferId = id("Offer");
export const NeedId = id("Need");
export const DreamContactId = id("DreamContact");
export const MeetingId = id("Meeting");
export const MyProfileId = id("MyProfile");
export const TranscriptId = id("Transcript");
export const InsightId = id("Insight");
export const AiSettingsId = id("AiSettings");
export const SyncSettingsId = id("SyncSettings");
export const EmbeddingId = id("Embedding");
export const IntroId = id("Intro");
export const TripId = id("Trip");
export const TripInviteId = id("TripInvite");

/** 1 = acquaintance … 5 = inner circle. */
export const Closeness = between(1, 5)(Int);
/** An interval override in days (1 day to 10 years). */
export const IntervalDays = between(1, 3650)(Int);
export const LongText = maxLength(20_000)(NonEmptyTrimmedString);
/** Transcripts: up to ~200k characters (a few hours of talk), within Evolu's mutation limit. */
export const TranscriptText = maxLength(200_000)(NonEmptyTrimmedString);
/** A base64 Float32 embedding (local-only). */
export const VectorText = maxLength(100_000)(NonEmptyTrimmedString);
export const Purpose = union("ask", "give", "catchUp", "meeting");
export const ProfileChangeKind = union("jobChange", "titleChange", "cityChange");
export const OutreachPerWeek = between(0, 50)(Int);
export const IntroStatus = union("asking", "introduced", "dismissed");
export const InviteStatus = union("invited", "yes", "no");
export const DreamStatus = union("researching", "seekingIntro", "introRequested", "connected", "parked");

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
    /** Research notes: career milestones, expertise, recent news, things they've made. */
    research: nullOr(LongText),
    /** Comma-separated topics they know a lot about, e.g. "fundraising, b2b sales". */
    expertise: nullOr(NonEmptyTrimmedString1000),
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
  /** Give-first list: what you can offer people (intros, skills, feedback, resources). */
  offer: {
    id: OfferId,
    text: NonEmptyTrimmedString1000,
    /** Comma-separated tags used for matching, e.g. "design, hiring". */
    tags: nullOr(NonEmptyTrimmedString1000),
    archived: nullOr(SqliteBoolean),
  },
  /** What a contact is working on or looking for. */
  need: {
    id: NeedId,
    contactId: ContactId,
    text: NonEmptyTrimmedString1000,
    tags: nullOr(NonEmptyTrimmedString1000),
    resolved: nullOr(SqliteBoolean),
  },
  /** People you'd most like to meet, and what you want from (and can offer) each. */
  dreamContact: {
    id: DreamContactId,
    name: NonEmptyTrimmedString100,
    title: nullOr(NonEmptyTrimmedString100),
    company: nullOr(NonEmptyTrimmedString100),
    city: nullOr(NonEmptyTrimmedString100),
    linkedinUrl: nullOr(HttpUrl),
    why: nullOr(NonEmptyTrimmedString1000),
    whatIOffer: nullOr(NonEmptyTrimmedString1000),
    status: DreamStatus,
    /** Set once they become a contact. */
    contactId: nullOr(ContactId),
  },
  /** A planned meeting: drives prep (dossier) and debrief reminders. */
  meeting: {
    id: MeetingId,
    contactId: ContactId,
    at: DateIso,
    goal: nullOr(NonEmptyTrimmedString1000),
    reason: nullOr(NonEmptyTrimmedString1000),
    done: nullOr(SqliteBoolean),
  },
  /** About you: used in intro drafts. One row. */
  myProfile: {
    id: MyProfileId,
    oneLiner: nullOr(NonEmptyTrimmedString1000),
    /** How many first messages to suggest per week (default 3; 0 = off). */
    firstOutreachPerWeek: nullOr(OutreachPerWeek),
  },
  /** A conversation transcript (synced, end-to-end encrypted). Analyzed only by the local model. */
  transcript: {
    id: TranscriptId,
    contactId: ContactId,
    at: DateIso,
    title: nullOr(NonEmptyTrimmedString100),
    text: TranscriptText,
    summary: nullOr(LongText),
    analyzedAt: nullOr(DateIso),
  },
  /** Advice or an insight someone shared: the "wisdom library". */
  insight: {
    id: InsightId,
    contactId: ContactId,
    topic: nullOr(NonEmptyTrimmedString100),
    text: NonEmptyTrimmedString1000,
    quote: nullOr(NonEmptyTrimmedString1000),
    transcriptId: nullOr(TranscriptId),
  },
  /** An introduction between two contacts (double opt-in), or a dismissed suggestion. */
  intro: {
    id: IntroId,
    neederId: ContactId,
    helperId: ContactId,
    need: NonEmptyTrimmedString1000,
    topic: nullOr(NonEmptyTrimmedString1000),
    status: IntroStatus,
    neederAgreed: nullOr(SqliteBoolean),
    helperAgreed: nullOr(SqliteBoolean),
  },
  /** A trip: city mode finds who to see there. */
  trip: {
    id: TripId,
    city: NonEmptyTrimmedString100,
    startsOn: DateIso,
    endsOn: DateIso,
    notes: nullOr(NonEmptyTrimmedString1000),
  },
  tripInvite: {
    id: TripInviteId,
    tripId: TripId,
    contactId: ContactId,
    status: InviteStatus,
  },
  /** Local-only AI settings, including your Claude API key: never synced, never in the repo. */
  _aiSettings: {
    id: AiSettingsId,
    claudeApiKey: nullOr(NonEmptyTrimmedString1000),
    claudeModel: nullOr(NonEmptyTrimmedString100),
    ollamaUrl: nullOr(NonEmptyTrimmedString1000),
    ollamaChatModel: nullOr(NonEmptyTrimmedString100),
    ollamaEmbedModel: nullOr(NonEmptyTrimmedString100),
    localOnly: nullOr(SqliteBoolean),
  },
  /** Local-only embeddings for semantic search, recomputed per device. */
  _embedding: {
    id: EmbeddingId,
    docKey: NonEmptyTrimmedString1000,
    model: NonEmptyTrimmedString100,
    hash: NonEmptyTrimmedString100,
    vector: VectorText,
  },
  /** Local-only: which relay this device syncs through (each device chooses). */
  _syncSettings: {
    id: SyncSettingsId,
    relayUrl: nullOr(NonEmptyTrimmedString1000),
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
 * The app starts with no transports, so nothing syncs until you choose a relay
 * on the Me tab (stored on this device only); see Sync.tsx. Omitting
 * `transports` would use Evolu's free testing relay, so we never omit it.
 * VITE_RELAY_URL is a default for development and tests.
 */
export const envRelayUrl = (import.meta.env.VITE_RELAY_URL as string | undefined) || null;

export const createApp = (auth: EvoluAppAuth): Promise<App> =>
  run.orThrow(
    createEvoluApp(Schema, {
      appName,
      auth,
      createFirstAppOwner: auth.type === "InstantStart",
      transports: [],
      indexes: (create) => [
        create("interactionContactId").on("interaction").column("contactId"),
        create("followUpContactId").on("followUp").column("contactId"),
        create("contactCreatedAt").on("contact").column("createdAt"),
        create("factContactId").on("fact").column("contactId"),
        create("profileEventContactId").on("profileEvent").column("contactId"),
        create("needContactId").on("need").column("contactId"),
        create("meetingContactId").on("meeting").column("contactId"),
        create("transcriptContactId").on("transcript").column("contactId"),
        create("insightContactId").on("insight").column("contactId"),
        create("tripInviteTripId").on("tripInvite").column("tripId"),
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

export const offersQuery = createQuery((db) =>
  db
    .selectFrom("offer")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("archived", "is not", sqliteTrue)
    .where("text", "is not", null)
    .$narrowType<{ text: KyselyNotNull }>()
    .orderBy("createdAt"),
);
export type OfferRow = typeof offersQuery.Row;

export const needsQuery = createQuery((db) =>
  db
    .selectFrom("need")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("resolved", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("text", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; text: KyselyNotNull }>()
    .orderBy("createdAt"),
);
export type NeedRow = typeof needsQuery.Row;

export const dreamContactsQuery = createQuery((db) =>
  db
    .selectFrom("dreamContact")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("name", "is not", null)
    .$narrowType<{ name: KyselyNotNull }>()
    .orderBy("createdAt"),
);
export type DreamContactRow = typeof dreamContactsQuery.Row;

export const meetingsQuery = createQuery((db) =>
  db
    .selectFrom("meeting")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("at", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; at: KyselyNotNull }>()
    .orderBy("at"),
);
export type MeetingRow = typeof meetingsQuery.Row;

export const myProfileQuery = createQuery((db) =>
  db.selectFrom("myProfile").selectAll().where("isDeleted", "is not", sqliteTrue).orderBy("createdAt").limit(1),
);

export const transcriptsQuery = createQuery((db) =>
  db
    .selectFrom("transcript")
    .select(["id", "contactId", "at", "title", "summary", "analyzedAt", "createdAt"])
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("at", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; at: KyselyNotNull }>()
    .orderBy("at", "desc"),
);
export type TranscriptRow = typeof transcriptsQuery.Row;

export const insightsQuery = createQuery((db) =>
  db
    .selectFrom("insight")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("contactId", "is not", null)
    .where("text", "is not", null)
    .$narrowType<{ contactId: KyselyNotNull; text: KyselyNotNull }>()
    .orderBy("createdAt", "desc"),
);
export type InsightRow = typeof insightsQuery.Row;

export const aiSettingsQuery = createQuery((db) => db.selectFrom("_aiSettings").selectAll().limit(1));
export type AiSettingsRow = typeof aiSettingsQuery.Row;

export const embeddingsQuery = createQuery((db) =>
  db
    .selectFrom("_embedding")
    .select(["id", "docKey", "model", "hash", "vector"])
    .where("docKey", "is not", null)
    .where("vector", "is not", null)
    .$narrowType<{ docKey: KyselyNotNull; vector: KyselyNotNull }>(),
);

export const isoFromDate = (d: Date): DateIso => DateIso.orThrow(d.toISOString());

export const nowIso = (): DateIso => DateIso.orThrow(new Date().toISOString());

/** A transcript's full text (lists don't load it). */
export const transcriptTextQuery = (transcriptId: typeof TranscriptId.Output) =>
  createQuery((db) =>
    db
      .selectFrom("transcript")
      .select(["id", "text"])
      .where("id", "=", transcriptId)
      .where("text", "is not", null)
      .$narrowType<{ text: KyselyNotNull }>(),
  );

export const introsQuery = createQuery((db) =>
  db
    .selectFrom("intro")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("neederId", "is not", null)
    .where("helperId", "is not", null)
    .where("status", "is not", null)
    .$narrowType<{ neederId: KyselyNotNull; helperId: KyselyNotNull; status: KyselyNotNull }>()
    .orderBy("createdAt", "desc"),
);
export type IntroRow = typeof introsQuery.Row;

export const tripsQuery = createQuery((db) =>
  db
    .selectFrom("trip")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("city", "is not", null)
    .where("startsOn", "is not", null)
    .where("endsOn", "is not", null)
    .$narrowType<{ city: KyselyNotNull; startsOn: KyselyNotNull; endsOn: KyselyNotNull }>()
    .orderBy("startsOn"),
);
export type TripRow = typeof tripsQuery.Row;

export const tripInvitesQuery = createQuery((db) =>
  db
    .selectFrom("tripInvite")
    .selectAll()
    .where("isDeleted", "is not", sqliteTrue)
    .where("tripId", "is not", null)
    .where("contactId", "is not", null)
    .$narrowType<{ tripId: KyselyNotNull; contactId: KyselyNotNull }>(),
);
export type TripInviteRow = typeof tripInvitesQuery.Row;

/** Synced tables included in encrypted backups. Local-only tables (API key, embeddings) never are. */
export const BACKUP_TABLES = (Object.keys(Schema) as Array<keyof AppSchema>).filter(
  (t): t is Exclude<keyof AppSchema, `_${string}`> => !String(t).startsWith("_"),
);

/** All live rows of a table, for backup. */
export const backupQuery = (table: (typeof BACKUP_TABLES)[number]) =>
  createQuery((db) => db.selectFrom(table as "contact").selectAll().where("isDeleted", "is not", sqliteTrue));

export const syncSettingsQuery = createQuery((db) => db.selectFrom("_syncSettings").selectAll().limit(1));
