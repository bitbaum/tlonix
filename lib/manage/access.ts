import { createManagers, isNamedOwner } from "@bitbaum/accountkit/auth/managers";
import { sql, type SQL } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { portalOpen } from "@/lib/portal";

/**
 * Who runs Tlonix (fleet AGENTS.md, "The back office"): the role on the
 * account. The rules are accountkit's; the first admin is the owner the
 * deployment names (OWNER_EMAILS or OWNER_ACTOR_IDS), and only while there is
 * no admin. Everybody after that is invited from the People screen. With the
 * portal off nobody is signed in, so all of it answers 404.
 */
type User = NonNullable<Awaited<ReturnType<typeof getSession>>>["user"];

/** accountkit's `$1`-numbered statement as a drizzle one, on the app's one pool. */
export function statement(text: string, params: readonly unknown[]): SQL {
  const parts = text
    .split(/\$(\d+)/)
    .map((part, i) => (i % 2 ? sql`${sql.param(params[Number(part) - 1])}` : sql.raw(part)));
  return sql.join(parts);
}

export const access = createManagers<User>({
  run: async (text, params) => (await getDb().execute(statement(text, params))).rows,
  isBootstrapAdmin: (user) => isNamedOwner(user),
});

/** The signed-in account, or null; null too when accounts cannot be read. */
export async function signedIn(): Promise<User | null> {
  if (!portalOpen()) return null;
  return (await getSession().catch(() => null))?.user ?? null;
}

/** The signed-in person as a manager, or null. Read again in every action. */
export async function caller() {
  return access.managerOf(await signedIn());
}
