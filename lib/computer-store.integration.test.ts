import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { postgresComputerStore } from "@/lib/computer-store";
import { MAX_SETUPS, type ComputerReport } from "@/lib/computers";
import { closeDb, getDb } from "@/lib/db/client";

/**
 * Linked computers against a real Postgres holding the repo's migrations
 * (drizzle/0004_computers.sql, applied by CI before this runs): the same
 * rules lib/routes/computers.test.ts holds in memory, where the database is
 * what decides them.
 */
const store = postgresComputerStore();
const NOW = new Date("2026-12-24T10:00:00Z");
const SOON = new Date("2026-12-24T10:10:00Z");
const LATER = new Date("2026-12-24T10:11:00Z");
const REPORT: ComputerReport = {
  version: "26.11",
  update: "ready",
  updatedAt: "2026-12-24T00:25:00.000Z",
};

async function person(id: string) {
  await getDb().execute(
    sql`insert into users (id, email, name) values (${id}, ${`${id}@example.org`}, '')`,
  );
}
const rows = async (table: string) =>
  Number(
    (
      (await getDb().execute(sql`select count(*)::int as n from ${sql.identifier(table)}`))
        .rows[0] as { n: number }
    ).n,
  );

beforeEach(async () => {
  await getDb().execute(sql`delete from users`);
  await getDb().execute(sql`delete from computer_links`);
});
afterAll(closeDb);

describe("linked computers in Postgres", () => {
  it("a code is answered once, and the computer collects its key once", async () => {
    await person("u1");
    await person("u2");
    await store.startLink("code", "secret", SOON, NOW);
    expect(await store.claimLink("secret", "c1", "key", NOW)).toEqual({ state: "waiting" });
    expect(await store.approveLink("no-such-code", "u1", "Laptop", false, NOW)).toBe("unknown");
    expect(await store.approveLink("code", "u1", "Laptop", true, NOW)).toBe("approved");
    // Somebody else with the same code comes too late.
    expect(await store.approveLink("code", "u2", "Theirs", false, NOW)).toBe("unknown");

    expect(await store.claimLink("secret", "c1", "key", NOW)).toEqual({
      state: "linked",
      id: "c1",
      name: "Laptop",
      // The person's switch, told to the computer once.
      loki: true,
    });
    expect(await store.claimLink("secret", "c2", "key2", NOW)).toEqual({ state: "gone" });
    expect(await store.byKey("key")).toEqual({ id: "c1", userId: "u1" });
    expect(await store.byKey("key2")).toBeNull();
    expect(await rows("computer_links")).toBe(0);
  });

  it("a code nobody answered in time is gone, and the next start sweeps it", async () => {
    await person("u1");
    await store.startLink("old", "old-secret", SOON, NOW);
    expect(await store.approveLink("old", "u1", "Late", false, LATER)).toBe("unknown");
    await store.startLink("stale", "stale-secret", SOON, NOW);
    expect(await store.claimLink("stale-secret", "c1", "key", LATER)).toEqual({ state: "gone" });
    await store.startLink("left", "left-secret", SOON, NOW);
    await store.startLink("fresh", "fresh-secret", new Date(LATER.getTime() + 600_000), LATER);
    expect(await rows("computer_links")).toBe(1);
  });

  it("keeps what a computer said, for its owner only", async () => {
    await person("u1");
    await person("u2");
    await store.startLink("code", "secret", SOON, NOW);
    await store.approveLink("code", "u1", "Laptop", false, NOW);
    await store.claimLink("secret", "c1", "key", NOW);
    expect((await store.list("u1"))[0]).toMatchObject({
      name: "Laptop",
      seenAt: null,
      report: null,
    });

    await store.report("c1", REPORT, SOON);
    expect((await store.list("u1"))[0]).toMatchObject({
      seenAt: SOON.toISOString(),
      report: REPORT,
    });
    expect(await store.list("u2")).toEqual([]);

    expect(await store.rename("u2", "c1", "Mine now")).toBe(false);
    expect(await store.remove("u2", "c1")).toBe(false);
    expect(await store.rename("u1", "c1", "Desk")).toBe(true);
    expect((await store.list("u1"))[0]?.name).toBe("Desk");
    expect(await store.remove("u1", "c1")).toBe(true);
    expect(await store.byKey("key")).toBeNull();
  });

  it("keeps the newest few setups, byte for byte", async () => {
    await person("u1");
    const bytes = Buffer.from([0, 255, 1, 254, 10, 13]);
    for (let i = 0; i < MAX_SETUPS + 2; i++) {
      await store.saveSetup(
        "u1",
        `s${i}`,
        "age-scrypt-v1",
        Buffer.concat([bytes, Buffer.from([i])]),
      );
      // created_at is the database's clock; the order below is by it.
      await new Promise((done) => setTimeout(done, 5));
    }
    const kept = await store.setups("u1");
    expect(kept.map((setup) => setup.id)).toEqual(["s6", "s5", "s4", "s3", "s2"]);
    expect(
      Buffer.from(kept[0]?.ciphertext ?? []).equals(Buffer.concat([bytes, Buffer.from([6])])),
    ).toBe(true);
    expect(await store.countSetups("u1")).toBe(MAX_SETUPS);
    await store.forgetSetups("u1");
    expect(await store.countSetups("u1")).toBe(0);
  });

  it("deleting the account unlinks every computer and drops every setup", async () => {
    await person("u1");
    await person("u2");
    for (const id of ["u1", "u2"]) {
      await store.startLink(`code-${id}`, `secret-${id}`, SOON, NOW);
      await store.approveLink(`code-${id}`, id, "Laptop", false, NOW);
      await store.claimLink(`secret-${id}`, `c-${id}`, `key-${id}`, NOW);
      await store.saveSetup(id, `s-${id}`, "age-scrypt-v1", Buffer.from([1]));
      // And one link answered but not yet collected.
      await store.startLink(`open-${id}`, `open-secret-${id}`, SOON, NOW);
      await store.approveLink(`open-${id}`, id, "Desk", false, NOW);
    }
    await getDb().execute(sql`delete from users where id = 'u1'`);
    expect(await store.byKey("key-u1")).toBeNull();
    expect(await store.byKey("key-u2")).toEqual({ id: "c-u2", userId: "u2" });
    expect(await store.setups("u1")).toEqual([]);
    expect(await store.countSetups("u2")).toBe(1);
    expect(await store.claimLink("open-secret-u1", "x", "kx", NOW)).toEqual({ state: "gone" });
    expect(await rows("computer_links")).toBe(1);
  });
});

describe("wishes in Postgres", () => {
  const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

  it("are asked only of a listening computer, handed out once, and answered by it alone", async () => {
    for (const n of ["1", "2"]) {
      await person(`u${n}`);
      await store.startLink(`code${n}`, `secret${n}`, SOON, NOW);
      await store.approveLink(`code${n}`, `u${n}`, "Laptop", false, NOW);
      await store.claimLink(`secret${n}`, `c${n}`, `key${n}`, NOW);
    }
    const lock = { id: "w1", what: "lock", value: "" } as const;
    expect(await store.askWish("u1", "c1", lock, NOW)).toBe("not_allowed");
    await store.listen("c1", { allows: ["lock"], answers: [] }, NOW);
    expect(await store.askWish("u2", "c1", lock, NOW)).toBe("unknown");
    expect(await store.askWish("u1", "c1", lock, at(100))).toBe("away");
    expect(await store.askWish("u1", "c1", lock, at(1))).toBe("asked");
    expect(await store.takeWishes("c2", at(2))).toEqual([]);
    expect(await store.takeWishes("c1", at(2))).toEqual([lock]);
    expect(await store.takeWishes("c1", at(3))).toEqual([]);
    const done = { allows: ["lock" as const], answers: [{ id: "w1", answer: "done" as const }] };
    await store.listen("c2", done, at(3));
    expect(await store.wishAnswer("u1", "w1")).toBeNull();
    await store.listen("c1", done, at(4));
    expect(await store.wishAnswer("u1", "w1")).toBe("done");
    expect(await store.wishAnswer("u2", "w1")).toBe("unknown");

    // One nobody fetched in a minute is never handed out.
    await store.askWish("u1", "c1", { ...lock, id: "w2" }, at(5));
    expect(await store.takeWishes("c1", at(70))).toEqual([]);
    // And with the computer everything asked of it goes.
    await store.remove("u1", "c1");
    expect(await rows("computer_wishes")).toBe(0);
  });
});
