import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db/client";
import { postgresSignupStore, probeSignups } from "@/lib/signup-store";

/**
 * The store against a real Postgres holding the repo's own migration
 * (drizzle/0000_signups.sql, applied by CI before this runs): what the
 * in-memory store promises in the route tests, the database must do too.
 */
const store = postgresSignupStore();

beforeEach(async () => {
  await getDb().execute(sql`delete from signups`);
});
afterAll(closeDb);

const rows = async () =>
  (await getDb().execute(sql`select * from signups order by email`)).rows as Record<
    string,
    unknown
  >[];

describe("sign-ups in Postgres", () => {
  it("stores exactly five things about a person", async () => {
    await store.upsert({ email: "ada@example.org", machine: "laptop", token: "token-1" });
    const [row] = await rows();
    expect(Object.keys(row ?? {}).sort()).toEqual([
      "confirmed_at",
      "created_at",
      "email",
      "machine",
      "token",
    ]);
    expect(row).toMatchObject({
      email: "ada@example.org",
      machine: "laptop",
      token: "token-1",
      confirmed_at: null,
    });
    expect(Number.isNaN(Date.parse(String(row?.created_at)))).toBe(false);
  });

  it("keeps the first row on a repeat: its token, its date, its confirmation", async () => {
    const first = await store.upsert({ email: "ada@example.org", machine: null, token: "token-1" });
    const [before] = await rows();
    expect(await store.confirm("token-1")).toBe(true);
    const again = await store.upsert({
      email: "ada@example.org",
      machine: "desktop",
      token: "token-2",
    });
    const after = await rows();

    expect(first).toEqual({ token: "token-1", confirmed: false });
    expect(again).toEqual({ token: "token-1", confirmed: true });
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      token: "token-1",
      machine: "desktop",
      created_at: before?.created_at,
    });
  });

  it("does not blank an answer on a repeat that gives none", async () => {
    await store.upsert({ email: "ada@example.org", machine: "laptop", token: "token-1" });
    await store.upsert({ email: "ada@example.org", machine: null, token: "token-2" });
    expect((await rows())[0]?.machine).toBe("laptop");
  });

  it("confirms once, and keeps the first confirmation time", async () => {
    await store.upsert({ email: "ada@example.org", machine: null, token: "token-1" });
    expect(await store.confirm("nobody")).toBe(false);
    expect(await store.confirm("token-1")).toBe(true);
    const [first] = await rows();
    expect(await store.confirm("token-1")).toBe(true);
    const [second] = await rows();
    expect(Number.isNaN(Date.parse(String(first?.confirmed_at)))).toBe(false);
    expect(second?.confirmed_at).toEqual(first?.confirmed_at);
  });

  it("deletes the whole row, and only that row", async () => {
    await store.upsert({ email: "ada@example.org", machine: null, token: "token-1" });
    await store.upsert({ email: "bo@example.org", machine: null, token: "token-2" });
    expect(await store.remove("token-1")).toBe(true);
    expect(await store.remove("token-1")).toBe(false);
    expect((await rows()).map((row) => row.email)).toEqual(["bo@example.org"]);
  });

  it("can be probed by the health route", async () => {
    expect(await probeSignups(true)).toBe("up");
  });
});
