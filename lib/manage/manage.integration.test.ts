import { createManagers, isNamedOwner } from "@bitbaum/accountkit/auth/managers";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db/client";
import { interest, machines } from "@/lib/manage/data";
import { statement } from "@/lib/manage/access";
import { usageFacts } from "@/lib/manage/usage";
import { postgresSignupStore } from "@/lib/signup-store";

/** The back office on a real Postgres holding the repo's migrations (drizzle/0003). */
const access = createManagers<{ id: string; email: string; emailVerified: boolean }>({
  run: async (text, params) => (await getDb().execute(statement(text, params))).rows,
  isBootstrapAdmin: (who) => isNamedOwner(who, { OWNER_EMAILS: "owner@example.org" }),
});
const person = (id: string) =>
  getDb().execute(
    sql`insert into users (id, email, name) values (${id}, ${`${id}@example.org`}, '')`,
  );

beforeEach(async () => {
  for (const table of ["admin_invites", "admin_events", "users", "signups"])
    await getDb().execute(sql`delete from ${sql.identifier(table)}`);
});
afterAll(closeDb);

describe("the back office in Postgres", () => {
  it("the owner becomes the admin once, by a confirmed address, and invites the next", async () => {
    await person("owner");
    await person("ada");
    const owner = { id: "owner", email: "owner@example.org", emailVerified: false };
    expect(await access.claimFirstAdmin(owner)).toBe(false);
    expect(await access.claimFirstAdmin({ ...owner, emailVerified: true })).toBe(true);
    expect(await access.claimFirstAdmin({ ...owner, emailVerified: true })).toBe(false);
    const token = await access.invite({ userId: "owner", role: "admin" }, "staff");
    expect(await access.peek(token)).toBe("staff");
    expect(await access.accept(token, "ada")).toBe("staff");
    expect(await access.accept(token, "ada")).toBeNull();
    expect((await access.managers()).map((m) => m.role)).toEqual(["admin", "staff"]);
    expect(await access.remove({ userId: "owner", role: "admin" }, "ada")).toBe(true);
    expect((await access.recentEvents()).length).toBe(4);
  });

  it("shows counts and machines, and nothing that says who", async () => {
    const store = postgresSignupStore();
    await store.upsert({ email: "ada@example.org", machine: "an old laptop", token: "token-1" });
    await store.upsert({ email: "bob@example.org", machine: null, token: "token-2" });
    await store.confirm("token-2");
    const seen = await machines();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ machine: "an old laptop", confirmed: false });
    expect(JSON.stringify(seen)).not.toMatch(/example\.org|token-/);
    expect(await interest()).toEqual({
      signups: { now: 2, before: 0, all: 2 },
      confirmed: 1,
      accounts: { now: 0, before: 0, all: 0 },
    });
  });

  it("the Numbers screen counts people and acts, and never says who", async () => {
    await person("ada");
    await getDb().execute(sql`insert into library_saved (user_id, work_id) values ('ada', 'w1')`);
    const store = postgresSignupStore();
    await store.upsert({ email: "bob@example.org", machine: null, token: "token-3" });
    const facts = await usageFacts();
    expect(facts.people).toHaveLength(1);
    expect(facts.people[0]).toMatchObject({ via: "Email link", name: null, email: null });
    expect(facts.use.map(({ actor, what, times }) => ({ actor, what, times }))).toEqual(
      expect.arrayContaining([
        { actor: null, what: "Signed up for early access", times: 1 },
        { actor: null, what: "Saved a work from the Library", times: 1 },
      ]),
    );
    expect(facts.use).toHaveLength(2);
    expect(JSON.stringify(facts)).not.toMatch(/example\.org|token-/);
  });
});
