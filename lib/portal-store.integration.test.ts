import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db/client";
import { postgresPortalStore } from "@/lib/portal-store";
import { DEFAULT_MACHINE_PREFS } from "@/lib/profile";

/**
 * The portal's rows against a real Postgres holding the repo's migrations
 * (drizzle/0001_portal.sql, applied by CI before this runs). The promise that
 * matters most is the last one: deleting an account deletes everything the
 * portal keeps for that person, in the database's own statement.
 */
const store = postgresPortalStore();

async function person(id: string) {
  await getDb().execute(
    sql`insert into users (id, email, name) values (${id}, ${`${id}@example.org`}, '')`,
  );
}

beforeEach(async () => {
  await getDb().execute(sql`delete from users`);
});
afterAll(closeDb);

const count = async (table: string, userId: string) =>
  Number(
    (
      (
        await getDb().execute(
          sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${userId}`,
        )
      ).rows[0] as { n: number }
    ).n,
  );

describe("the portal in Postgres", () => {
  it("keeps a profile, and a second save replaces the first", async () => {
    await person("u1");
    expect(await store.profile("u1")).toEqual({
      avatarInitial: null,
      languages: [],
      preferences: DEFAULT_MACHINE_PREFS,
    });
    const customPrefs = {
      ...DEFAULT_MACHINE_PREFS,
      hardwareProfile: "light" as const,
      skyLook: "still" as const,
      terminal: "ghostty" as const,
      backupBackend: "ipfs" as const,
    };
    await store.saveProfile("u1", {
      avatarInitial: "A",
      languages: ["en", "de"],
      preferences: customPrefs,
    });
    await store.saveProfile("u1", {
      avatarInitial: null,
      languages: ["fr"],
      preferences: customPrefs,
    });
    expect(await store.profile("u1")).toEqual({
      avatarInitial: null,
      languages: ["fr"],
      preferences: customPrefs,
    });
  });

  it("saves a work once, however often, and removes it", async () => {
    await person("u1");
    await store.setSaved("u1", "a01", true);
    await store.setSaved("u1", "a01", true);
    await store.setSaved("u1", "b02", true);
    expect(await store.countSaved("u1")).toBe(2);
    expect((await store.saved("u1")).map((s) => s.workId).sort()).toEqual(["a01", "b02"]);
    await store.setSaved("u1", "a01", false);
    expect((await store.saved("u1")).map((s) => s.workId)).toEqual(["b02"]);
  });

  it("deleting the account deletes everything the portal keeps, and nobody else's", async () => {
    await person("u1");
    await person("u2");
    for (const id of ["u1", "u2"]) {
      await store.saveProfile(id, {
        avatarInitial: "X",
        languages: ["en"],
        preferences: DEFAULT_MACHINE_PREFS,
      });
      await store.setSaved(id, "a01", true);
      await getDb().execute(
        sql`insert into machine_backups (id, user_id, scheme, ciphertext, size_bytes)
            values (${`b-${id}`}, ${id}, 'test-v0', '\\x00'::bytea, 1)`,
      );
    }
    await getDb().execute(sql`delete from users where id = 'u1'`);
    for (const table of ["profiles", "library_saved", "machine_backups"]) {
      expect(await count(table, "u1")).toBe(0);
      expect(await count(table, "u2")).toBe(1);
    }
  });
});
