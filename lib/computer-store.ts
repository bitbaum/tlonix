import { and, asc, count, desc, eq, isNull, lt, notInArray } from "drizzle-orm";
import { MAX_COMPUTERS, MAX_SETUPS, readReport, type ComputerReport } from "@/lib/computers";
import { getDb, type Database } from "@/lib/db/client";
import { computerLinks, computers, machineBackups } from "@/lib/db/schema";

export interface Computer {
  id: string;
  name: string;
  linkedAt: string;
  seenAt: string | null;
  report: ComputerReport | null;
}

export interface StoredSetup {
  id: string;
  scheme: string;
  ciphertext: Buffer;
  createdAt: string;
}

export type Claim =
  | { state: "waiting" }
  /** No such link: never made, expired, or collected already. */
  | { state: "gone" }
  | { state: "linked"; id: string; name: string };

/**
 * What is kept about linked computers. Every method that acts for a person
 * takes that person's id and touches only their rows.
 */
export interface ComputerStore {
  /** A computer starts to wait. Links nobody answered in time are dropped here. */
  startLink(codeHash: string, secretHash: string, expiresAt: Date, now: Date): Promise<void>;
  /** The owner says yes to a code. "unknown" covers wrong, expired and already answered alike. */
  approveLink(
    codeHash: string,
    userId: string,
    name: string,
    now: Date,
  ): Promise<"approved" | "unknown" | "full">;
  /** The computer asks whether it was answered; if so it becomes a computer with the key given. */
  claimLink(secretHash: string, id: string, tokenHash: string, now: Date): Promise<Claim>;
  /** The computer behind a key, or null. */
  byKey(tokenHash: string): Promise<{ id: string; userId: string } | null>;
  report(id: string, report: ComputerReport, now: Date): Promise<void>;
  list(userId: string): Promise<Computer[]>;
  rename(userId: string, id: string, name: string): Promise<boolean>;
  /** Unlinks it: its key stops working with this statement. */
  remove(userId: string, id: string): Promise<boolean>;
  /** Keeps a setup, and of older ones only the newest few. */
  saveSetup(userId: string, id: string, scheme: string, ciphertext: Buffer): Promise<void>;
  setups(userId: string): Promise<StoredSetup[]>;
  countSetups(userId: string): Promise<number>;
  forgetSetups(userId: string): Promise<void>;
}

/**
 * The rows in Postgres (drizzle/0004_computers.sql). Each table hangs off
 * `users.id` with ON DELETE CASCADE, so deleting the account unlinks every
 * computer and drops every setup in the same statement.
 */
export function postgresComputerStore(db: () => Database = getDb): ComputerStore {
  return {
    async startLink(codeHash, secretHash, expiresAt, now) {
      await db().delete(computerLinks).where(lt(computerLinks.expiresAt, now));
      await db().insert(computerLinks).values({ codeHash, secretHash, expiresAt });
    },

    async approveLink(codeHash, userId, name, now) {
      const [have] = await db()
        .select({ n: count() })
        .from(computers)
        .where(eq(computers.userId, userId));
      if ((have?.n ?? 0) >= MAX_COMPUTERS) return "full";
      // One statement decides: a code can be answered once, by one person.
      const answered = await db()
        .update(computerLinks)
        .set({ userId, name })
        .where(and(eq(computerLinks.codeHash, codeHash), isNull(computerLinks.userId)))
        .returning({ expiresAt: computerLinks.expiresAt });
      const link = answered[0];
      if (!link) return "unknown";
      if (link.expiresAt < now) {
        await db().delete(computerLinks).where(eq(computerLinks.codeHash, codeHash));
        return "unknown";
      }
      return "approved";
    },

    async claimLink(secretHash, id, tokenHash, now) {
      return db().transaction(async (tx): Promise<Claim> => {
        const [link] = await tx
          .select()
          .from(computerLinks)
          .where(eq(computerLinks.secretHash, secretHash))
          .for("update")
          .limit(1);
        if (!link) return { state: "gone" };
        if (link.expiresAt < now) {
          await tx.delete(computerLinks).where(eq(computerLinks.secretHash, secretHash));
          return { state: "gone" };
        }
        if (!link.userId || !link.name) return { state: "waiting" };
        await tx.insert(computers).values({ id, userId: link.userId, name: link.name, tokenHash });
        await tx.delete(computerLinks).where(eq(computerLinks.secretHash, secretHash));
        return { state: "linked", id, name: link.name };
      });
    },

    async byKey(tokenHash) {
      const [row] = await db()
        .select({ id: computers.id, userId: computers.userId })
        .from(computers)
        .where(eq(computers.tokenHash, tokenHash))
        .limit(1);
      return row ?? null;
    },

    async report(id, report, now) {
      await db()
        .update(computers)
        .set({ report: { ...report }, seenAt: now })
        .where(eq(computers.id, id));
    },

    async list(userId) {
      const rows = await db()
        .select({
          id: computers.id,
          name: computers.name,
          linkedAt: computers.linkedAt,
          seenAt: computers.seenAt,
          report: computers.report,
        })
        .from(computers)
        .where(eq(computers.userId, userId))
        .orderBy(asc(computers.linkedAt));
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        linkedAt: row.linkedAt.toISOString(),
        seenAt: row.seenAt ? row.seenAt.toISOString() : null,
        report: readReport(row.report),
      }));
    },

    async rename(userId, id, name) {
      const done = await db()
        .update(computers)
        .set({ name })
        .where(and(eq(computers.userId, userId), eq(computers.id, id)))
        .returning({ id: computers.id });
      return done.length > 0;
    },

    async remove(userId, id) {
      const done = await db()
        .delete(computers)
        .where(and(eq(computers.userId, userId), eq(computers.id, id)))
        .returning({ id: computers.id });
      return done.length > 0;
    },

    async saveSetup(userId, id, scheme, ciphertext) {
      await db()
        .insert(machineBackups)
        .values({ id, userId, scheme, ciphertext, sizeBytes: ciphertext.length });
      const newest = await db()
        .select({ id: machineBackups.id })
        .from(machineBackups)
        .where(eq(machineBackups.userId, userId))
        .orderBy(desc(machineBackups.createdAt))
        .limit(MAX_SETUPS);
      await db()
        .delete(machineBackups)
        .where(
          and(
            eq(machineBackups.userId, userId),
            notInArray(
              machineBackups.id,
              newest.map((row) => row.id),
            ),
          ),
        );
    },

    async setups(userId) {
      const rows = await db()
        .select()
        .from(machineBackups)
        .where(eq(machineBackups.userId, userId))
        .orderBy(desc(machineBackups.createdAt))
        .limit(MAX_SETUPS);
      return rows.map((row) => ({
        id: row.id,
        scheme: row.scheme,
        ciphertext: row.ciphertext,
        createdAt: row.createdAt.toISOString(),
      }));
    },

    async countSetups(userId) {
      const [row] = await db()
        .select({ n: count() })
        .from(machineBackups)
        .where(eq(machineBackups.userId, userId));
      return row?.n ?? 0;
    },

    async forgetSetups(userId) {
      await db().delete(machineBackups).where(eq(machineBackups.userId, userId));
    },
  };
}
