import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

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
