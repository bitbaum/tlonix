import { readFileSync } from "node:fs";
import { readPairingCode } from "@bitbaum/accountkit/pairing";
import { newPairingSecret, pairingHash } from "@bitbaum/accountkit/pairing/server";
import { describe, expect, it } from "vitest";
import type { Claim, Computer, ComputerStore, StoredSetup } from "@/lib/computer-store";
import {
  MAX_COMPUTERS,
  MAX_SETUPS,
  SETUP_SCHEMES,
  UPDATE_STATES,
  normaliseComputerName,
  normaliseReport,
  readReport,
  type ComputerReport,
} from "@/lib/computers";
import { createLimits } from "@/lib/limits";
import {
  LISTENING_MS,
  WISH_KINDS,
  WISH_MS,
  normaliseListening,
  normaliseWish,
  readAllows,
  wait,
  wake,
  type Wish,
  type WishAnswer,
} from "@/lib/wishes";
import {
  handleLinkClaim,
  handleLinkStart,
  handleListen,
  handleMine,
  handleMineChange,
  handleReport,
  handleSelfUnlink,
  handleSetupSave,
  handleSetups,
  type ComputerDeps,
} from "./computers";

interface Link {
  secretHash: string;
  userId: string | null;
  name: string | null;
  loki: boolean;
  expiresAt: Date;
}
interface Row extends Computer {
  userId: string;
  tokenHash: string;
}

interface WishRow extends Wish {
  computerId: string;
  askedAt: Date;
  taken: boolean;
  answer: WishAnswer | null;
}

/** The store's rules, in memory: the same answers as lib/computer-store.ts gives from Postgres. */
function memoryStore(): ComputerStore & {
  links: Map<string, Link>;
  rows: Row[];
  kept: Map<string, StoredSetup[]>;
  wishes: WishRow[];
} {
  const wishes: WishRow[] = [];
  const links = new Map<string, Link>();
  const rows: Row[] = [];
  const kept = new Map<string, StoredSetup[]>();
  return {
    links,
    rows,
    kept,
    wishes,
    async listen(id, { allows, answers }, now) {
      const row = rows.find((r) => r.id === id);
      if (row) Object.assign(row, { allows, listeningAt: now.toISOString() });
      for (const a of answers) {
        const wish = wishes.find((w) => w.id === a.id && w.computerId === id);
        if (wish) wish.answer = a.answer;
      }
    },
    async takeWishes(id, now) {
      const mine = wishes.filter(
        (w) => w.computerId === id && !w.taken && now.getTime() - w.askedAt.getTime() <= WISH_MS,
      );
      for (const w of mine) w.taken = true;
      return mine.map(({ id, what, value }) => ({ id, what, value }));
    },
    async askWish(userId, id, wish, now) {
      const row = rows.find((r) => r.userId === userId && r.id === id);
      if (!row) return "unknown";
      if (!row.allows.includes(wish.what)) return "not_allowed";
      if (!row.listeningAt || now.getTime() - Date.parse(row.listeningAt) > LISTENING_MS)
        return "away";
      wishes.push({ ...wish, computerId: id, askedAt: now, taken: false, answer: null });
      return "asked";
    },
    async wishAnswer(userId, wishId) {
      const wish = wishes.find((w) => w.id === wishId);
      const mine = wish && rows.some((r) => r.id === wish.computerId && r.userId === userId);
      return mine ? wish.answer : "unknown";
    },
    async startLink(codeHash, secretHash, expiresAt, now) {
      for (const [code, link] of links) if (link.expiresAt < now) links.delete(code);
      links.set(codeHash, { secretHash, userId: null, name: null, loki: false, expiresAt });
    },
    async approveLink(codeHash, userId, name, loki, now) {
      if (rows.filter((row) => row.userId === userId).length >= MAX_COMPUTERS) return "full";
      const link = links.get(codeHash);
      if (!link || link.userId) return "unknown";
      if (link.expiresAt < now) {
        links.delete(codeHash);
        return "unknown";
      }
      link.userId = userId;
      link.name = name;
      link.loki = loki;
      return "approved";
    },
    async claimLink(secretHash, id, tokenHash, now): Promise<Claim> {
      const found = [...links].find(([, link]) => link.secretHash === secretHash);
      if (!found) return { state: "gone" };
      const [code, link] = found;
      if (link.expiresAt < now) {
        links.delete(code);
        return { state: "gone" };
      }
      if (!link.userId || !link.name) return { state: "waiting" };
      rows.push({
        id,
        userId: link.userId,
        name: link.name,
        tokenHash,
        linkedAt: now.toISOString(),
        seenAt: null,
        report: null,
        allows: [],
        listeningAt: null,
      });
      links.delete(code);
      return { state: "linked", id, name: link.name, loki: link.loki };
    },
    async byKey(tokenHash) {
      const row = rows.find((r) => r.tokenHash === tokenHash);
      return row ? { id: row.id, userId: row.userId } : null;
    },
    async report(id, report, now) {
      const row = rows.find((r) => r.id === id);
      if (row) Object.assign(row, { report, seenAt: now.toISOString() });
    },
    async list(userId) {
      return rows
        .filter((row) => row.userId === userId)
        .map(({ id, name, linkedAt, seenAt, report, allows, listeningAt }) => ({
          id,
          name,
          linkedAt,
          seenAt,
          report,
          allows,
          listeningAt,
        }));
    },
    async rename(userId, id, name) {
      const row = rows.find((r) => r.userId === userId && r.id === id);
      if (row) row.name = name;
      return Boolean(row);
    },
    async remove(userId, id) {
      const at = rows.findIndex((r) => r.userId === userId && r.id === id);
      if (at >= 0) rows.splice(at, 1);
      return at >= 0;
    },
    async saveSetup(userId, id, scheme, ciphertext) {
      const mine = kept.get(userId) ?? [];
      mine.unshift({ id, scheme, ciphertext, createdAt: new Date().toISOString() });
      kept.set(userId, mine.slice(0, MAX_SETUPS));
    },
    setups: async (userId) => kept.get(userId) ?? [],
    countSetups: async (userId) => (kept.get(userId) ?? []).length,
    forgetSetups: async (userId) => void kept.delete(userId),
  };
}

function setup(overrides: Partial<ComputerDeps> & { person?: { id: string } | null } = {}) {
  const store = memoryStore();
  const clock = { now: new Date("2026-12-24T10:00:00Z") };
  const person = overrides.person === undefined ? { id: "u_ada" } : overrides.person;
  const deps: ComputerDeps = {
    open: true,
    session: async () => person,
    store,
    limits: createLimits({}),
    visitor: () => "somewhere",
    origin: "https://tlonix.com",
    now: () => clock.now,
    // (Nobody waits in a test: the time passes at once.)
    wait: async (_id, ms) => {
      clock.now = new Date(clock.now.getTime() + ms);
    },
    wake: () => {},
    ...overrides,
  };
  return { deps, store, clock };
}

const SITE = "https://tlonix.com";
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(SITE + path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
/** As the site's own page sends it. */
const page = (body: unknown) =>
  send("POST", "/api/account/computers", body, { "sec-fetch-site": "same-origin" });
const withKey = (key: string) => ({ authorization: `Bearer ${key}` });

const REPORT: ComputerReport = {
  version: "26.11",
  update: "current",
  updatedAt: "2026-12-24T00:25:00.000Z",
};
/** What age writes first; the rest is bytes nobody here can read. */
const SEALED = Buffer.concat([
  Buffer.from("age-encryption.org/v1\n-> scrypt abc 18\n"),
  Buffer.from([0, 255, 7, 9]),
]).toString("base64");

/** A computer linked by Ada, as the three steps do it. */
async function linked(deps: ComputerDeps, name = "Laptop") {
  const started = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
  const yes = await handleMineChange(page({ action: "link", code: started.code, name }), deps);
  expect(yes.status).toBe(200);
  const claimed = await (
    await handleLinkClaim(
      send("POST", "/api/computers/link/claim", { secret: started.secret }),
      deps,
    )
  ).json();
  expect(claimed.state).toBe("linked");
  return {
    key: claimed.key as string,
    code: started.code as string,
    secret: started.secret as string,
  };
}

describe("linking a computer", () => {
  it("is off, as if it did not exist, while the portal is off", async () => {
    const { deps } = setup({ open: false });
    for (const answer of [
      await handleLinkStart(send("POST", "/api/computers/link"), deps),
      await handleLinkClaim(send("POST", "/api/computers/link/claim", { secret: "x" }), deps),
      await handleReport(send("POST", "/api/computers/report", REPORT), deps),
      await handleSetups(send("GET", "/api/computers/setup"), deps),
      await handleMine(send("GET", "/api/account/computers"), deps),
      await handleMineChange(page({ action: "forget-setups" }), deps),
    ]) {
      expect(answer.status).toBe(404);
    }
  });

  it("gives the computer a code to show, and keeps neither the code nor the secret", async () => {
    const { deps, store } = setup();
    const answer = await handleLinkStart(send("POST", "/api/computers/link"), deps);
    const body = await answer.json();
    expect(body.code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(body).toMatchObject({ minutes: 10, where: "https://tlonix.com/link" });
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const stored = JSON.stringify([...store.links]);
    expect(stored).not.toContain(body.code);
    expect(stored).not.toContain(body.secret);
    expect(store.links.has(pairingHash(body.code))).toBe(true);
  });

  it("waits until the owner says yes, then hands over a key once", async () => {
    const { deps, store } = setup();
    const started = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
    const claim = () =>
      handleLinkClaim(send("POST", "/api/computers/link/claim", { secret: started.secret }), deps);

    expect(await (await claim()).json()).toEqual({ state: "waiting" });
    // Typed as people type: small letters, a space, no dash.
    const typed = `${started.code.slice(0, 4).toLowerCase()} ${started.code.slice(5)}`;
    const yes = await handleMineChange(
      page({ action: "link", code: typed, name: "  Cato's   laptop " }),
      deps,
    );
    expect(await yes.json()).toEqual({ ok: true, name: "Cato's laptop" });

    const first = await (await claim()).json();
    expect(first).toMatchObject({ state: "linked", name: "Cato's laptop" });
    expect(first.key).toMatch(/^tlx_[A-Za-z0-9_-]{43}$/);
    // The key is in nobody's table, only what it is found by.
    expect(JSON.stringify(store.rows)).not.toContain(first.key);
    expect(store.rows[0]?.tokenHash).toBe(pairingHash(first.key));

    const again = await claim();
    expect(again.status).toBe(410);
    expect(await again.json()).toEqual({ state: "gone" });
    expect(store.rows).toHaveLength(1);
  });

  it("says to the computer whether its owner wants Loki there too, and off is what it is", async () => {
    const { deps } = setup();
    for (const [given, told] of [
      [undefined, false],
      ["yes", false],
      [true, true],
    ] as const) {
      const start = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
      const yes = page({ action: "link", code: start.code, name: "Laptop", loki: given });
      expect((await handleMineChange(yes, deps)).status).toBe(200);
      const claim = send("POST", "/api/computers/link/claim", { secret: start.secret });
      expect(await (await handleLinkClaim(claim, deps)).json()).toMatchObject({ loki: told });
    }
  });

  it("a code is good for ten minutes and for one answer", async () => {
    const { deps, clock } = setup();
    const late = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
    clock.now = new Date(clock.now.getTime() + 11 * 60_000);
    const tooLate = await handleMineChange(
      page({ action: "link", code: late.code, name: "Late" }),
      deps,
    );
    expect(tooLate.status).toBe(404);
    expect(
      (
        await handleLinkClaim(
          send("POST", "/api/computers/link/claim", { secret: late.secret }),
          deps,
        )
      ).status,
    ).toBe(410);

    const once = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
    expect(
      (await handleMineChange(page({ action: "link", code: once.code, name: "One" }), deps)).status,
    ).toBe(200);
    const second = await handleMineChange(
      page({ action: "link", code: once.code, name: "Two" }),
      deps,
    );
    expect(await second.json()).toEqual({ error: "unknown_code" });
  });

  it("lets nobody guess a code: ten tries in ten minutes, right or wrong", async () => {
    const { deps } = setup();
    for (let i = 0; i < 10; i++) {
      const miss = await handleMineChange(
        page({ action: "link", code: "2222-2222", name: "Guess" }),
        deps,
      );
      expect(miss.status).toBe(404);
    }
    const stopped = await handleMineChange(
      page({ action: "link", code: "2222-2222", name: "Guess" }),
      deps,
    );
    expect(stopped.status).toBe(429);
  });

  it("needs the owner signed in, on this site's own page", async () => {
    const signedOut = setup({ person: null });
    expect(
      (
        await handleMineChange(
          page({ action: "link", code: "2222-2222", name: "X" }),
          signedOut.deps,
        )
      ).status,
    ).toBe(401);
    expect((await handleMine(send("GET", "/api/account/computers"), signedOut.deps)).status).toBe(
      401,
    );

    const { deps } = setup();
    const elsewhere = send(
      "POST",
      "/api/account/computers",
      { action: "link", code: "2222-2222", name: "X" },
      {
        "sec-fetch-site": "cross-site",
      },
    );
    expect((await handleMineChange(elsewhere, deps)).status).toBe(403);
  });

  it("refuses a code or a name that cannot be one, and a twenty-first computer", async () => {
    const { deps, store } = setup();
    expect(
      await (
        await handleMineChange(page({ action: "link", code: "nope", name: "X" }), deps)
      ).json(),
    ).toEqual({
      error: "invalid_code",
    });
    const started = await (await handleLinkStart(send("POST", "/api/computers/link"), deps)).json();
    expect(
      await (
        await handleMineChange(page({ action: "link", code: started.code, name: "a\u202eb" }), deps)
      ).json(),
    ).toEqual({ error: "invalid_name" });

    for (let i = 0; i < MAX_COMPUTERS; i++) {
      store.rows.push({
        id: `c${i}`,
        userId: "u_ada",
        name: `C${i}`,
        tokenHash: `h${i}`,
        linkedAt: "",
        seenAt: null,
        report: null,
        allows: [],
        listeningAt: null,
      });
    }
    const full = await handleMineChange(
      page({ action: "link", code: started.code, name: "One more" }),
      deps,
    );
    expect(full.status).toBe(409);
  });
});

describe("what a linked computer may do", () => {
  it("says how it is, and that is what its owner sees", async () => {
    const { deps } = setup();
    const { key } = await linked(deps);
    const told = await handleReport(
      send("POST", "/api/computers/report", REPORT, withKey(key)),
      deps,
    );
    expect(told.status).toBe(200);
    const mine = await (await handleMine(send("GET", "/api/account/computers"), deps)).json();
    expect(mine.computers).toHaveLength(1);
    expect(mine.computers[0]).toMatchObject({
      name: "Laptop",
      report: REPORT,
      seenAt: "2026-12-24T10:00:00.000Z",
    });
    expect(JSON.stringify(mine)).not.toContain(key);
  });

  it("is refused without its key, with a wrong one, and once it was unlinked", async () => {
    const { deps, store } = setup();
    const { key } = await linked(deps);
    const wrong = `tlx_${"A".repeat(43)}`;
    for (const headers of [{}, withKey(wrong), { authorization: "Bearer nothing" }]) {
      const answer = await handleReport(
        send("POST", "/api/computers/report", REPORT, headers),
        deps,
      );
      expect(answer.status).toBe(401);
    }
    const id = store.rows[0]?.id;
    expect((await handleMineChange(page({ action: "remove", id }), deps)).status).toBe(200);
    expect(
      (await handleReport(send("POST", "/api/computers/report", REPORT, withKey(key)), deps))
        .status,
    ).toBe(401);
    expect(
      (await handleSetups(send("GET", "/api/computers/setup", undefined, withKey(key)), deps))
        .status,
    ).toBe(401);
  });

  it("can say nothing but what the list allows", async () => {
    const { deps, store } = setup();
    const { key } = await linked(deps);
    for (const extra of [
      { ...REPORT, hostname: "cato-thinkpad" },
      { ...REPORT, address: "203.0.113.7" },
      { ...REPORT, world: "lake" },
      { ...REPORT, update: "whatever" },
      { ...REPORT, update: "fine" },
      { ...REPORT, updatedAt: "2031-01-01T00:00:00Z" },
      "a string",
      [REPORT],
    ]) {
      const answer = await handleReport(
        send("POST", "/api/computers/report", extra, withKey(key)),
        deps,
      );
      expect(answer.status, JSON.stringify(extra)).toBe(400);
    }
    expect(store.rows[0]?.report).toBeNull();
  });

  it("keeps a setup it cannot read, and gives it to the person's other computers only", async () => {
    const { deps, store } = setup();
    const laptop = await linked(deps, "Laptop");
    const desk = await linked(deps, "Desk");
    const saved = await handleSetupSave(
      send(
        "PUT",
        "/api/computers/setup",
        { scheme: "age-scrypt-v1", ciphertext: SEALED },
        withKey(laptop.key),
      ),
      deps,
    );
    expect(saved.status).toBe(200);
    const got = await (
      await handleSetups(send("GET", "/api/computers/setup", undefined, withKey(desk.key)), deps)
    ).json();
    expect(got.setups).toHaveLength(1);
    expect(got.setups[0]).toMatchObject({ scheme: "age-scrypt-v1", ciphertext: SEALED });

    // Somebody else's computer sees none of it.
    store.rows.push({
      id: "other",
      userId: "u_bob",
      name: "Bob's",
      tokenHash: pairingHash(`tlx_${"B".repeat(43)}`),
      linkedAt: "",
      seenAt: null,
      report: null,
      allows: [],
      listeningAt: null,
    });
    const bob = await (
      await handleSetups(
        send("GET", "/api/computers/setup", undefined, withKey(`tlx_${"B".repeat(43)}`)),
        deps,
      )
    ).json();
    expect(bob.setups).toEqual([]);
  });

  it("takes only what is encrypted, and not more than a setup can be", async () => {
    const { deps } = setup();
    const { key } = await linked(deps);
    const put = (body: unknown) =>
      handleSetupSave(send("PUT", "/api/computers/setup", body, withKey(key)), deps);
    const plain = Buffer.from('{"packages":["blender"]}').toString("base64");
    expect((await put({ scheme: "age-scrypt-v1", ciphertext: plain })).status).toBe(400);
    expect((await put({ scheme: "rot13", ciphertext: SEALED })).status).toBe(400);
    const huge = Buffer.concat([
      Buffer.from("age-encryption.org/v1\n"),
      Buffer.alloc(300 * 1024),
    ]).toString("base64");
    expect((await put({ scheme: "age-scrypt-v1", ciphertext: huge })).status).toBe(400);
  });

  it("keeps the newest few setups, and the owner can forget them all", async () => {
    const { deps } = setup();
    const { key } = await linked(deps);
    for (let i = 0; i < MAX_SETUPS + 2; i++) {
      await handleSetupSave(
        send(
          "PUT",
          "/api/computers/setup",
          { scheme: "age-scrypt-v1", ciphertext: SEALED },
          withKey(key),
        ),
        deps,
      );
    }
    expect(
      (await (await handleMine(send("GET", "/api/account/computers"), deps)).json()).setups,
    ).toBe(MAX_SETUPS);
    expect((await handleMineChange(page({ action: "forget-setups" }), deps)).status).toBe(200);
    expect(
      (await (await handleMine(send("GET", "/api/account/computers"), deps)).json()).setups,
    ).toBe(0);
  });

  it("can give its own key back, and the owner can rename it", async () => {
    const { deps, store } = setup();
    const { key } = await linked(deps);
    const id = store.rows[0]?.id;
    expect(
      await (await handleMineChange(page({ action: "rename", id, name: "Desk" }), deps)).json(),
    ).toEqual({
      ok: true,
      name: "Desk",
    });
    expect(
      (await handleMineChange(page({ action: "rename", id: "someone-elses", name: "X" }), deps))
        .status,
    ).toBe(404);
    expect(
      (await handleSelfUnlink(send("DELETE", "/api/computers/self", undefined, withKey(key)), deps))
        .status,
    ).toBe(200);
    expect(store.rows).toHaveLength(0);
  });
});

describe("the rules for codes, names and reports", () => {
  it("reads a code as it was typed", () => {
    expect(readPairingCode("k7m2 9qxp")).toBe("K7M2-9QXP");
    expect(readPairingCode("K7M2-9QXP")).toBe("K7M2-9QXP");
    // 0, 1, I and O are never in a code: they are what people misread.
    for (const bad of ["K7M2-9QX0", "K7M2-9QXI", "K7M2", "", 12345678, null]) {
      expect(readPairingCode(bad)).toBeNull();
    }
  });
  it("keeps a name that can be shown", () => {
    expect(normaliseComputerName(" Küche  PC ")).toBe("Küche PC");
    for (const bad of ["", "   ", "x".repeat(41), "a\u0000b", 7])
      expect(normaliseComputerName(bad)).toBeNull();
  });
  it("reads an old or empty stored report as nothing", () => {
    expect(readReport({})).toBeNull();
    expect(readReport({ version: "26.11", somethingOld: true })).toBeNull();
    expect(readReport(REPORT)).toEqual(REPORT);
    expect(normaliseReport({ ...REPORT, updatedAt: null, update: "off" })).toMatchObject({
      updatedAt: null,
    });
  });
  it("takes exactly what the computer says", () => {
    const account = readFileSync("distro/pkgs/agents/tlonix_agents/account.py", "utf8");
    const words = /^WORDS = \{\n([\s\S]*?)^\}/m.exec(account)?.[1] ?? "";
    const said = [...words.matchAll(/^ {4}"(\w+)":/gm)].map((m) => m[1]);
    expect(said.sort()).toEqual(Object.keys(REPORT).sort());
    const states = /current, ready, waiting, failed or off/.exec(words)?.[0].split(/, | or /);
    expect(states).toEqual([...UPDATE_STATES]);
    const setups = readFileSync("distro/pkgs/agents/tlonix_agents/setups.py", "utf8");
    for (const scheme of SETUP_SCHEMES) expect(setups).toContain(`"scheme": "${scheme}"`);
  });
});

describe("steering a computer", () => {
  const listen = (key: string, body: unknown, deps: ComputerDeps) =>
    handleListen(send("POST", "/api/computers/listen", body, withKey(key)), deps);
  const asked = async (deps: ComputerDeps, body: Record<string, unknown>) => {
    const answer = await handleMineChange(page({ action: "ask", ...body }), deps);
    return { status: answer.status, ...(await answer.json()) };
  };

  it("asks nothing of a computer whose owner did not allow it there", async () => {
    const { deps, store } = setup();
    await linked(deps);
    const id = store.rows[0]!.id;
    expect(await asked(deps, { id, what: "lock" })).toMatchObject({
      status: 409,
      error: "not_allowed",
    });
    expect(store.wishes).toEqual([]);
  });

  it("hands a wish over once, and passes on what the computer says came of it", async () => {
    const { deps, store } = setup();
    const { key } = await linked(deps);
    const id = store.rows[0]!.id;
    const allows = ["music", "lock"];
    expect(await (await listen(key, { allows }, deps)).json()).toEqual({ wishes: [] });
    const { wish } = await asked(deps, { id, what: "music", value: "next" });
    const answer = () => handleMineChange(page({ action: "asked", wish }), deps);
    expect(await (await answer()).json()).toEqual({ answer: null });
    expect(await (await listen(key, { allows }, deps)).json()).toEqual({
      wishes: [{ id: wish, what: "music", value: "next" }],
    });
    const done = { allows, answers: [{ id: wish, answer: "done" }] };
    expect(await (await listen(key, done, deps)).json()).toEqual({ wishes: [] });
    expect(await (await answer()).json()).toEqual({ answer: "done" });
    expect(await asked(deps, { id, what: "app", value: "blender" })).toMatchObject({
      error: "not_allowed",
    });
  });

  it("asks nothing of one that is not listening, and does nothing late", async () => {
    const { deps, store, clock } = setup();
    const { key } = await linked(deps);
    const id = store.rows[0]!.id;
    await listen(key, { allows: ["lock"] }, deps);
    await asked(deps, { id, what: "lock" });
    clock.now = new Date(clock.now.getTime() + LISTENING_MS + 1);
    expect(await asked(deps, { id, what: "lock" })).toMatchObject({ status: 409, error: "away" });
    expect(await (await listen(key, { allows: ["lock"] }, deps)).json()).toEqual({ wishes: [] });
  });

  it("is the owner's alone", async () => {
    const mine = setup();
    const { key } = await linked(mine.deps);
    const id = mine.store.rows[0]!.id;
    await listen(key, { allows: ["lock"] }, mine.deps);
    const theirs = { ...mine.deps, session: async () => ({ id: "u_eve" }) };
    expect(await asked(theirs, { id, what: "lock" })).toMatchObject({ status: 404 });
    const { wish } = await asked(mine.deps, { id, what: "lock" });
    expect((await handleMineChange(page({ action: "asked", wish }), theirs)).status).toBe(404);
    const elsewhere = send(
      "POST",
      "/api/account/computers",
      { action: "ask", id, what: "lock" },
      { "sec-fetch-site": "cross-site" },
    );
    expect((await handleMineChange(elsewhere, mine.deps)).status).toBe(403);
    const wrong = await listen("tlx_" + "x".repeat(43), { allows: ["lock"] }, mine.deps);
    expect(wrong.status).toBe(401);
  });

  it("knows six things and no seventh", () => {
    expect(normaliseWish("app", "blender")).toEqual({ what: "app", value: "blender" });
    for (const [what, value] of [
      ["run", "id"],
      ["app", "a; id"],
      ["app", "--option"],
      ["world", "../x"],
      ["volume", "101"],
      ["lock", "now"],
      ["toString", ""],
      ["app", ["blender"]],
    ])
      expect(normaliseWish(what, value), String(what)).toBeNull();
    expect(normaliseListening({ allows: ["lock"], more: 1 })).toBeNull();
    expect(normaliseListening({ allows: ["run"] })).toBeNull();
    expect(readAllows(["lock", "run"])).toEqual(["lock"]);
  });

  it("has the same list as the computer, which decides", () => {
    const there = readFileSync("distro/pkgs/agents/tlonix_agents/remote.py", "utf8");
    const list = there.slice(there.indexOf("MAY = {"));
    expect([...list.matchAll(/^    "(\w+)": \(r"/gm)].map((m) => m[1]).sort()).toEqual(
      [...WISH_KINDS].sort(),
    );
  });

  it("wakes a computer that waits, and forgets it when it went", async () => {
    const start = Date.now();
    const waiting = wait("c1", 5_000);
    wake("c1");
    await waiting;
    const gone = new AbortController();
    const left = wait("c1", 5_000, gone.signal);
    gone.abort();
    await left;
    expect(Date.now() - start).toBeLessThan(1_000);
  });
});
