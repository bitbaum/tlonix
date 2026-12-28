import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { createManagerTables, user } from "@bitbaum/accountkit/auth/schema";
import type { MachinePrefs } from "@/lib/profile";

/** Raw bytes (Postgres bytea). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * Early-access sign-ups: everything stored about a person who signs up, and
 * nothing else. No IP address, no user agent, no referrer.
 *
 * `token` is random and is the whole key to the row for its owner: the link in
 * the confirmation mail confirms with it, and the unsubscribe link deletes the
 * row with it. Unsubscribing removes the row; there is no "unsubscribed" state
 * that keeps the address.
 */
export const signups = pgTable("signups", {
  /** Lower-cased; the row's identity, so a repeat sign-up is the same row. */
  email: text("email").primaryKey(),
  /** What they would run it on, in their words. Optional, at most 80 characters. */
  machine: text("machine"),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set when the address was confirmed from its mail; null until then. */
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// The portal: accounts and profiles (lib/portal.ts). Switched off until the
// box sets TLONIX_PORTAL; the tables exist either way and stay empty.

/**
 * The account tables, identical in every fleet product (@bitbaum/accountkit):
 * `users`, `sessions`, `accounts`, `verifications`, `passkeys`, `two_factors`.
 * A session keeps no IP address and no user agent; a sign-in method keeps no
 * provider token. Everything below hangs off `users.id` with ON DELETE
 * CASCADE, so deleting an account (from /me) deletes all of it in the
 * database's own statement, whatever the app does or forgets afterwards.
 */
export * from "@bitbaum/accountkit/auth/schema";

/**
 * The back office (/manage): open and used invitations to run the site, and
 * the history of who was let in or removed. Only people who run Tlonix appear
 * here, by account id and never by name or address; the history outlives the
 * account it names, so no foreign key.
 */
export const { adminInvites, adminEvents } = createManagerTables();

/**
 * What a person chose to show about themselves, beyond the display name
 * (which is `users.name`, the one the account menu reads). One row per person,
 * written only from /me.
 */
export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** One character for the avatar, or null for the name's own initials. */
  avatarInitial: text("avatar_initial"),
  /** Languages the person reads, as BCP 47 tags ("en", "pt-BR"). At most 8. */
  languages: text("languages")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Optional Tlonix machine, terminal, AI, backup and World preferences. */
  preferences: jsonb("preferences")
    .$type<Partial<MachinePrefs>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Works saved from the site's Library (`data-work-id`, see README "The portal"). */
export const librarySaved = pgTable(
  "library_saved",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The Library entry's id, as the page emits it in `data-work-id`. */
    workId: text("work_id").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.workId] })],
);

/**
 * A person's setups, kept so that a new computer can become like an old one.
 * The computer encrypts its setup with a phrase that only the person knows
 * and uploads `ciphertext`: the server stores bytes it cannot read, plus
 * their size and time. No computer's name and no list of programs is here in
 * the clear; what describes a setup is inside the ciphertext. Written and
 * read by a linked computer (lib/routes/computers.ts), a few per person.
 */
export const machineBackups = pgTable("machine_backups", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Names the client's encryption scheme and version (e.g. "age-v1"), never a key. */
  scheme: text("scheme").notNull(),
  ciphertext: bytea("ciphertext").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The computers a person linked to their account, so they can see them from
 * anywhere: each one's name, its version of Tlonix and how its last update
 * went. A computer is linked by its owner, with a code (`computerLinks`), and
 * from then on holds a key of its own that can do three things: say how it
 * is, and keep and fetch the person's encrypted setups. It cannot sign in as
 * the person. Only a hash of the key is kept, so the table opens nothing.
 *
 * `report` is what the computer last said about itself, in the shape
 * lib/computers.ts allows and nothing else: no network address, no hardware
 * numbers, no names of files or programs.
 */
export const computers = pgTable("computers", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  /** What the person called it when they linked it. */
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  report: jsonb("report")
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
  /** When it last reported; null until it has. */
  seenAt: timestamp("seen_at", { withTimezone: true }),
  /** What its owner may ask of it from here (lib/wishes.ts), as said at the computer; empty until then. */
  allows: jsonb("allows")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  /** When it last listened for a wish. */
  listeningAt: timestamp("listening_at", { withTimezone: true }),
});

/**
 * What a person asked of one of their computers from the website: one of the
 * few things lib/wishes.ts names. A wish not fetched within a minute is
 * dropped; an answered one goes a day later.
 */
export const computerWishes = pgTable(
  "computer_wishes",
  {
    id: text("id").primaryKey(),
    computerId: text("computer_id")
      .notNull()
      .references(() => computers.id, { onDelete: "cascade" }),
    what: text("what").notNull(),
    value: text("value").notNull(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    takenAt: timestamp("taken_at", { withTimezone: true }),
    /** "done", "asking", "refused" or "failed"; null until the computer said. */
    answer: text("answer"),
  },
  (table) => [index("computer_wishes_computer_idx").on(table.computerId, table.askedAt)],
);

/**
 * A link being made: the computer showed a code, and waits for its owner to
 * type it on the website. Kept for ten minutes. The code and the computer's
 * waiting secret are stored as hashes; `userId` and `name` are set when the
 * owner says yes, and the row goes when the computer collects its key.
 */
export const computerLinks = pgTable("computer_links", {
  codeHash: text("code_hash").primaryKey(),
  secretHash: text("secret_hash").notNull().unique(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  name: text("name"),
  /** They want Loki's agents to work on it too: said to the computer once, with its key. */
  loki: boolean("loki").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
