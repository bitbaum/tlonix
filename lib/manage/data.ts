import { sql } from "drizzle-orm";
import { getDb, type Database } from "@/lib/db/client";

/**
 * What the people who run Tlonix see: counts, and what somebody said they
 * would run it on. Never an address, a name or who it was (docs/privacy.md).
 */
export interface Weeks {
  now: number;
  before: number;
  all: number;
}

export interface Interest {
  signups: Weeks;
  confirmed: number;
  accounts: Weeks;
}

const n = (value: unknown) => Number(value ?? 0);

export async function interest(db: () => Database = getDb): Promise<Interest> {
  const weeks = sql`
    count(*) as "all",
    count(*) filter (where created_at > now() - interval '7 days') as "now",
    count(*) filter (where created_at > now() - interval '14 days'
                       and created_at <= now() - interval '7 days') as "before"`;
  const [signups, accounts] = await Promise.all([
    db().execute(
      sql`select ${weeks}, count(*) filter (where confirmed_at is not null) as confirmed from signups`,
    ),
    db().execute(sql`select ${weeks} from users`),
  ]);
  const of = (row: Record<string, unknown> | undefined): Weeks => ({
    now: n(row?.now),
    before: n(row?.before),
    all: n(row?.all),
  });
  return {
    signups: of(signups.rows[0]),
    confirmed: n(signups.rows[0]?.confirmed),
    accounts: of(accounts.rows[0]),
  };
}

export interface Machine {
  id: string;
  machine: string;
  at: string;
  confirmed: boolean;
}

/** What people said they would run it on, newest first. The id is a hash, so nothing leads back to the row's token. */
export async function machines(db: () => Database = getDb, limit = 100): Promise<Machine[]> {
  const { rows } = await db().execute(sql`
    select left(encode(sha256(token::bytea), 'hex'), 12) as id, machine, created_at, confirmed_at
      from signups where machine is not null and machine <> ''
     order by created_at desc limit ${limit}`);
  return rows.map((row) => ({
    id: String(row.id),
    machine: String(row.machine),
    at: new Date(row.created_at as string | Date).toISOString(),
    confirmed: row.confirmed_at !== null,
  }));
}
