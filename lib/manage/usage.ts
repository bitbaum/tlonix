import { sql } from "drizzle-orm";
import { accountUsage } from "@bitbaum/accountkit/auth/usage";
import type { UsageFacts } from "@bitbaum/adminkit/numbers";
import { getDb, type Database } from "@/lib/db/client";
import { statement } from "./access";

/**
 * How many people have an account and what is done with one, for the Numbers
 * screen (@bitbaum/adminkit/numbers). docs/privacy.md promises that the people
 * who run Tlonix see how many there are and not who: names and addresses are
 * never read (`who: false`), and an act carries no person.
 */
export async function usageFacts(db: () => Database = getDb): Promise<UsageFacts> {
  const [accounts, acts] = await Promise.all([
    accountUsage(async (text, params) => (await db().execute(statement(text, params))).rows, {
      who: false,
    }),
    db().execute(sql`
      select to_char(at at time zone 'Europe/Zurich', 'YYYY-MM-DD') as day, what, count(*) as times
        from (
          select created_at as at, 'Signed up for early access' as what from signups
          union all
          select confirmed_at, 'Confirmed their address' from signups where confirmed_at is not null
          union all
          select saved_at, 'Saved a work from the Library' from library_saved
        ) done
       where at > now() - interval '61 days'
       group by 1, 2`),
  ]);
  return {
    ...accounts,
    use: acts.rows.map((row) => ({
      actor: null,
      day: String(row.day),
      what: String(row.what),
      times: Number(row.times),
    })),
  };
}
