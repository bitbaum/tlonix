import { and, asc, count, desc, eq, gte, inArray, isNull, lt, notInArray, or } from "drizzle-orm";
import { MAX_COMPUTERS, MAX_SETUPS, readReport, type ComputerReport } from "@/lib/computers";
import { getDb, type Database } from "@/lib/db/client";
import { computerLinks, computerWishes, computers, machineBackups } from "@/lib/db/schema";
import {
  LISTENING_MS,
  MAX_WAITING_WISHES,
  WISH_MS,
  normaliseWish,
  readAllows,
  type Listening,
  type Wish,
  type WishAnswer,
  type WishKind,
} from "@/lib/wishes";

export interface Computer {
  id: string;
  name: string;
  linkedAt: string;
  seenAt: string | null;
  report: ComputerReport | null;
  /** What it lets its owner ask from here; nothing until that was said at the computer. */
  allows: WishKind[];
  listeningAt: string | null;
}

/** What came of asking: "away" is a computer that is not listening now. */
export type Asked = "asked" | "unknown" | "away" | "not_allowed" | "full";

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
  | { state: "linked"; id: string; name: string; loki: boolean };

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
    loki: boolean,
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
  /** The computer listens: what it allows, and what came of what it fetched. */
  listen(id: string, listening: Listening, now: Date): Promise<void>;
  /** The wishes waiting for it; each is handed out once, and an old one never. */
  takeWishes(id: string, now: Date): Promise<Wish[]>;
  askWish(userId: string, id: string, wish: Wish, now: Date): Promise<Asked>;
  /** What came of a wish: null while the computer has not said, "unknown" if there is none. */
  wishAnswer(userId: string, wishId: string): Promise<WishAnswer | null | "unknown">;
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

    async approveLink(codeHash, userId, name, loki, now) {
      const [have] = await db()
        .select({ n: count() })
        .from(computers)
        .where(eq(computers.userId, userId));
      if ((have?.n ?? 0) >= MAX_COMPUTERS) return "full";
      // One statement decides: a code can be answered once, by one person.
      const answered = await db()
        .update(computerLinks)
        .set({ userId, name, loki })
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
        return { state: "linked", id, name: link.name, loki: link.loki };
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
          allows: computers.allows,
          listeningAt: computers.listeningAt,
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
        allows: readAllows(row.allows),
        listeningAt: row.listeningAt ? row.listeningAt.toISOString() : null,
      }));
    },

    async listen(id, { allows, answers }, now) {
      await db().update(computers).set({ allows, listeningAt: now }).where(eq(computers.id, id));
      for (const { id: wish, answer } of answers)
        await db()
          .update(computerWishes)
          .set({ answer })
          .where(and(eq(computerWishes.id, wish), eq(computerWishes.computerId, id)));
    },

    async takeWishes(id, now) {
      const taken = await db()
        .update(computerWishes)
        .set({ takenAt: now })
        .where(
          and(
            eq(computerWishes.computerId, id),
            isNull(computerWishes.takenAt),
            gte(computerWishes.askedAt, new Date(now.getTime() - WISH_MS)),
          ),
        )
        .returning();
      return taken
        .sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime())
        .flatMap((row) => {
          const wish = normaliseWish(row.what, row.value);
          return wish ? [{ id: row.id, ...wish }] : [];
        });
    },

    async askWish(userId, id, wish, now) {
      const [row] = await db()
        .select({ allows: computers.allows, listeningAt: computers.listeningAt })
        .from(computers)
        .where(and(eq(computers.userId, userId), eq(computers.id, id)))
        .limit(1);
      if (!row) return "unknown";
      if (!readAllows(row.allows).includes(wish.what)) return "not_allowed";
      if (!row.listeningAt || now.getTime() - row.listeningAt.getTime() > LISTENING_MS)
        return "away";
      const old = new Date(now.getTime() - WISH_MS);
      await db()
        .delete(computerWishes)
        .where(
          and(
            eq(computerWishes.computerId, id),
            or(
              and(isNull(computerWishes.takenAt), lt(computerWishes.askedAt, old)),
              lt(computerWishes.askedAt, new Date(now.getTime() - 86_400_000)),
            ),
          ),
        );
      const [waiting] = await db()
        .select({ n: count() })
        .from(computerWishes)
        .where(and(eq(computerWishes.computerId, id), isNull(computerWishes.takenAt)));
      if ((waiting?.n ?? 0) >= MAX_WAITING_WISHES) return "full";
      await db()
        .insert(computerWishes)
        .values({ ...wish, computerId: id, askedAt: now });
      return "asked";
    },

    async wishAnswer(userId, wishId) {
      const [row] = await db()
        .select({ answer: computerWishes.answer })
        .from(computerWishes)
        .where(
          and(
            eq(computerWishes.id, wishId),
            inArray(
              computerWishes.computerId,
              db().select({ id: computers.id }).from(computers).where(eq(computers.userId, userId)),
            ),
          ),
        )
        .limit(1);
      return row ? (row.answer as WishAnswer | null) : "unknown";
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
