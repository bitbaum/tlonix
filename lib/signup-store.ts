import { eq, sql } from "drizzle-orm";
import { getDb, type Database } from "@/lib/db/client";
import { signups } from "@/lib/db/schema";
import type { SignupStore } from "@/lib/signup";

/** Sign-ups in Postgres (table `signups`, drizzle/0000_signups.sql). */
export function postgresSignupStore(db: () => Database = getDb): SignupStore {
  return {
    async upsert({ email, machine, token }) {
      const [row] = await db()
        .insert(signups)
        .values({ email, machine, token })
        .onConflictDoUpdate({
          target: signups.email,
          // A repeat sign-up changes nothing but an answer that was missing.
          set: { machine: sql`coalesce(excluded.machine, ${signups.machine})` },
        })
        .returning({ token: signups.token, confirmedAt: signups.confirmedAt });
      if (!row) throw new Error("sign-up was not stored");
      return { token: row.token, confirmed: row.confirmedAt !== null };
    },
    async confirm(token) {
      const rows = await db()
        .update(signups)
        .set({ confirmedAt: sql`coalesce(${signups.confirmedAt}, now())` })
        .where(eq(signups.token, token))
        .returning({ token: signups.token });
      return rows.length > 0;
    },
    async remove(token) {
      const rows = await db()
        .delete(signups)
        .where(eq(signups.token, token))
        .returning({ token: signups.token });
      return rows.length > 0;
    },
  };
}

export type DbState = "up" | "down" | "unconfigured";

/**
 * "up" means the app's own role can READ its own table, not merely that the
 * server answered: a migration once created a table an app could not read
 * (fleet: vitareba), and `select 1` was green throughout.
 */
export async function probeSignups(
  configured: boolean,
  db: () => Database = getDb,
  timeoutMs = 2_000,
): Promise<DbState> {
  if (!configured) return "unconfigured";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const query = db().execute(sql`select 1 from signups limit 1`);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    });
    await Promise.race([query, timeout]);
    return "up";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}
