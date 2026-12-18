import type { SendResult } from "@bitbaum/mail-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLimits } from "@/lib/limits";
import { isToken, memorySignupStore, type SignupStore } from "@/lib/signup";
import {
  handleConfirm,
  handleSignup,
  handleUnsubscribe,
  unsubscribePage,
  type SignupDeps,
} from "./signup";

const ORIGIN = "https://tlonix.example";

function setup(overrides: Partial<SignupDeps> = {}) {
  const store = memorySignupStore();
  const sent: { to: string; token: string; origin: string; kind: string }[] = [];
  const work: Promise<void>[] = [];
  const deps: SignupDeps = {
    store,
    limits: createLimits({}),
    mailOn: true,
    send: async (to, token, origin, kind): Promise<SendResult> => {
      sent.push({ to, token, origin, kind });
      return { sent: true, id: "mail-1" };
    },
    origin: ORIGIN,
    defer: (job) => void work.push(job()),
    ...overrides,
  };
  return { deps, store, sent, settle: () => Promise.all(work) };
}

let visitor = 0;
/** A request from a visitor of its own, unless one is named. */
function post(
  path: string,
  body: unknown,
  init: { from?: string; headers?: Record<string, string> } = {},
) {
  const form = body instanceof URLSearchParams;
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": form ? "application/x-www-form-urlencoded" : "application/json",
      "x-forwarded-for": init.from ?? `203.0.113.${++visitor % 250}`,
      ...init.headers,
    },
    body: form ? body : typeof body === "string" ? body : JSON.stringify(body),
  });
}

const info = vi.spyOn(console, "info").mockImplementation(() => {});
const error = vi.spyOn(console, "error").mockImplementation(() => {});
afterEach(() => {
  info.mockClear();
  error.mockClear();
});

describe("POST /api/signup", () => {
  it("stores the normalised address, unconfirmed, and mails a confirmation link", async () => {
    const { deps, store, sent, settle } = setup();
    const res = await handleSignup(
      post("/api/signup", { email: " Ada@Example.org ", machine: "laptop" }),
      deps,
    );
    await settle();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, status: "pending" });

    const row = store.rows.get("ada@example.org");
    expect(row).toMatchObject({ machine: "laptop", confirmedAt: null });
    expect(isToken(row?.token)).toBe(true);
    expect(sent).toEqual([
      { to: "ada@example.org", token: row?.token, origin: ORIGIN, kind: "confirm" },
    ]);
  });

  it("stores only what was asked for: no address of the network, no browser", async () => {
    const { deps, store } = setup();
    await handleSignup(
      post(
        "/api/signup",
        { email: "ada@example.org", name: "Ada", note: "x" },
        {
          from: "198.51.100.7",
          headers: { "user-agent": "TestBrowser/1.0", referer: "https://elsewhere.example/" },
        },
      ),
      deps,
    );
    const stored = JSON.stringify([...store.rows.entries()]);
    expect(Object.keys(store.rows.get("ada@example.org") ?? {}).sort()).toEqual([
      "confirmedAt",
      "machine",
      "token",
    ]);
    expect(stored).not.toMatch(/198\.51\.100\.7|TestBrowser|elsewhere|Ada"/);
  });

  it("is the same answer the second time, with one row and no second mail", async () => {
    const { deps, store, sent, settle } = setup();
    const first = await handleSignup(post("/api/signup", { email: "ada@example.org" }), deps);
    const token = store.rows.get("ada@example.org")?.token;
    const second = await handleSignup(
      post("/api/signup", { email: "ADA@example.org", machine: "desktop" }),
      deps,
    );
    await settle();

    expect(await second.json()).toEqual(await first.json());
    expect(second.status).toBe(first.status);
    expect(store.rows.size).toBe(1);
    expect(store.rows.get("ada@example.org")).toMatchObject({ token, machine: "desktop" });
    expect(sent).toHaveLength(1);
  });

  it("does not say whether an address is already confirmed; the mail tells its owner, with the way off", async () => {
    const { deps, store, sent, settle } = setup();
    await handleSignup(post("/api/signup", { email: "ada@example.org" }), deps);
    await store.confirm(store.rows.get("ada@example.org")?.token ?? "");
    const fresh = setup();
    const known = await handleSignup(post("/api/signup", { email: "ada@example.org" }), {
      ...deps,
      limits: createLimits({}),
    });
    const unknown = await handleSignup(
      post("/api/signup", { email: "ada@example.org" }),
      fresh.deps,
    );
    await settle();

    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
    expect(sent.map((mail) => mail.kind)).toEqual(["confirm", "listed"]);
    expect(sent[1]?.token).toBe(store.rows.get("ada@example.org")?.token);
  });

  it("mails one address at most three times a day, whatever is sent", async () => {
    const { deps, sent, settle } = setup();
    for (let i = 0; i < 6; i++) {
      const res = await handleSignup(post("/api/signup", { email: "ada@example.org" }), {
        ...deps,
        // As if ten minutes had passed each time: only the day's limit is left.
        limits: { ...deps.limits, mailPerAddress: createLimits({}).mailPerAddress },
      });
      expect(res.status).toBe(200);
    }
    await settle();
    expect(sent).toHaveLength(3);
  });

  it("stores without confirmation when this deployment cannot send mail", async () => {
    const { deps, store, sent, settle } = setup({ mailOn: false });
    const res = await handleSignup(post("/api/signup", { email: "ada@example.org" }), deps);
    await settle();
    expect(await res.json()).toEqual({ ok: true, status: "stored" });
    expect(store.rows.get("ada@example.org")?.confirmedAt).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("still answers when the mail could not be sent, and says so in the log without the address", async () => {
    const { deps, settle } = setup({
      send: async () => ({
        sent: false,
        error: "quota for ada@example.org",
        status: 429,
        retryable: true,
      }),
    });
    const res = await handleSignup(post("/api/signup", { email: "ada@example.org" }), deps);
    await settle();
    expect(res.status).toBe(200);
    expect(error).toHaveBeenCalledWith("[signup] confirmation not sent: 429");
  });

  it("never logs an address, a token or what somebody typed", async () => {
    const { deps, store, settle } = setup();
    await handleSignup(
      post("/api/signup", { email: "ada@example.org", machine: "my old thinkpad" }),
      deps,
    );
    await settle();
    const logged = JSON.stringify([...info.mock.calls, ...error.mock.calls]);
    expect(logged).not.toMatch(/ada|example\.org|thinkpad/);
    expect(logged).not.toContain(store.rows.get("ada@example.org")?.token);
  });

  it("refuses a bad address, a bad machine and a body that is not JSON", async () => {
    const { deps, store } = setup();
    const cases: [unknown, string][] = [
      [{ email: "not an address" }, "invalid_email"],
      [{}, "invalid_email"],
      [{ email: "ada@example.org", machine: "x".repeat(81) }, "invalid_machine"],
      [{ email: "ada@example.org", machine: 5 }, "invalid_machine"],
      ["{not json", "bad_request"],
      ["null", "bad_request"],
      [{ email: "ada@example.org", machine: "y".repeat(5000) }, "bad_request"],
    ];
    for (const [body, code] of cases) {
      const res = await handleSignup(post("/api/signup", body), deps);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: code });
    }
    expect(store.rows.size).toBe(0);
  });

  it("refuses a browser that signs somebody up from another site's page", async () => {
    const { deps, store } = setup();
    const res = await handleSignup(
      post(
        "/api/signup",
        { email: "ada@example.org" },
        { headers: { "sec-fetch-site": "cross-site" } },
      ),
      deps,
    );
    expect(res.status).toBe(403);
    expect(store.rows.size).toBe(0);
  });

  it("limits one visitor to five an hour, and says when to come back", async () => {
    const { deps } = setup();
    const from = "198.51.100.20";
    for (let i = 0; i < 5; i++) {
      const res = await handleSignup(
        post("/api/signup", { email: `a${i}@example.org` }, { from }),
        deps,
      );
      expect(res.status).toBe(200);
    }
    const sixth = await handleSignup(
      post("/api/signup", { email: "a6@example.org" }, { from }),
      deps,
    );
    expect(sixth.status).toBe(429);
    expect(Number(sixth.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await sixth.json()).toMatchObject({ error: "rate_limited" });
    const other = await handleSignup(
      post("/api/signup", { email: "b@example.org" }, { from: "198.51.100.21" }),
      deps,
    );
    expect(other.status).toBe(200);
  });

  it("stops mailing at the day's cap but keeps storing", async () => {
    const { deps, store, sent, settle } = setup({
      limits: createLimits({ SIGNUP_DAILY_MAILS: "2" }),
    });
    for (let i = 0; i < 4; i++) {
      const res = await handleSignup(post("/api/signup", { email: `a${i}@example.org` }), deps);
      expect(res.status).toBe(200);
    }
    await settle();
    expect(store.rows.size).toBe(4);
    expect(sent).toHaveLength(2);
  });

  it("says it is unavailable without a database, or when the database fails", async () => {
    const off = await handleSignup(
      post("/api/signup", { email: "ada@example.org" }),
      setup({ store: null }).deps,
    );
    expect(off.status).toBe(503);
    expect(await off.json()).toEqual({ error: "unavailable" });

    const broken: SignupStore = {
      upsert: async () => {
        throw Object.assign(new Error('duplicate key "ada@example.org"'), { code: "23505" });
      },
      confirm: async () => false,
      remove: async () => false,
    };
    const res = await handleSignup(
      post("/api/signup", { email: "ada@example.org" }),
      setup({ store: broken }).deps,
    );
    expect(res.status).toBe(503);
    expect(error).toHaveBeenCalledWith("[signup] storing failed: 23505");
  });
});

describe("POST /api/signup/confirm", () => {
  async function signedUp() {
    const ctx = setup();
    await handleSignup(post("/api/signup", { email: "ada@example.org" }), ctx.deps);
    return { ...ctx, token: ctx.store.rows.get("ada@example.org")?.token ?? "" };
  }

  it("confirms from the page's form and sends the browser back to it", async () => {
    const { deps, store, token } = await signedUp();
    const res = await handleConfirm(
      post("/api/signup/confirm", new URLSearchParams({ token })),
      deps,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/signup/confirm?done=yes");
    expect(store.rows.get("ada@example.org")?.confirmedAt).toBeInstanceOf(Date);
  });

  it("answers JSON to a client that asks for it", async () => {
    const { deps, token } = await signedUp();
    const res = await handleConfirm(
      post("/api/signup/confirm", { token }, { headers: { accept: "application/json" } }),
      deps,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "confirmed" });
  });

  it("confirms nothing for a token nobody has", async () => {
    const { deps, store } = await signedUp();
    const guess = "A".repeat(43);
    const res = await handleConfirm(
      post("/api/signup/confirm", new URLSearchParams({ token: guess })),
      deps,
    );
    expect(res.headers.get("location")).toBe("/signup/confirm?done=no");
    const asJson = await handleConfirm(
      post("/api/signup/confirm", { token: "short" }, { headers: { accept: "application/json" } }),
      deps,
    );
    expect(asJson.status).toBe(404);
    expect(store.rows.get("ada@example.org")?.confirmedAt).toBeNull();
  });

  it("is limited, so tokens cannot be guessed at speed", async () => {
    const { deps } = await signedUp();
    const from = "198.51.100.30";
    let last = 0;
    for (let i = 0; i < 31; i++) {
      last = (
        await handleConfirm(
          post("/api/signup/confirm", new URLSearchParams({ token: "x" }), { from }),
          deps,
        )
      ).status;
    }
    expect(last).toBe(429);
  });
});

describe("POST /api/signup/unsubscribe", () => {
  async function signedUp() {
    const ctx = setup();
    await handleSignup(
      post("/api/signup", { email: "ada@example.org", machine: "laptop" }),
      ctx.deps,
    );
    return { ...ctx, token: ctx.store.rows.get("ada@example.org")?.token ?? "" };
  }

  it("deletes the row from the page's form", async () => {
    const { deps, store, token } = await signedUp();
    const res = await handleUnsubscribe(
      post("/api/signup/unsubscribe", new URLSearchParams({ token })),
      deps,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/signup/unsubscribe?done=yes");
    expect(store.rows.size).toBe(0);
  });

  it("deletes the row from a mail program's own unsubscribe button (RFC 8058)", async () => {
    const { deps, store, token } = await signedUp();
    const res = await handleUnsubscribe(
      post(
        `/api/signup/unsubscribe?token=${token}`,
        new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
      ),
      deps,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "removed" });
    expect(store.rows.size).toBe(0);
  });

  it("gives the same answer for a token nobody has, and removes nothing", async () => {
    const { deps, store } = await signedUp();
    const res = await handleUnsubscribe(
      post("/api/signup/unsubscribe", new URLSearchParams({ token: "B".repeat(43) })),
      deps,
    );
    expect(res.headers.get("location")).toBe("/signup/unsubscribe?done=yes");
    expect(store.rows.size).toBe(1);
  });

  it("lets the address sign up again afterwards, as new", async () => {
    const { deps, store, token, sent, settle } = await signedUp();
    await handleUnsubscribe(post("/api/signup/unsubscribe", new URLSearchParams({ token })), deps);
    await handleSignup(post("/api/signup", { email: "ada@example.org" }), {
      ...deps,
      limits: createLimits({}),
    });
    await settle();
    const row = store.rows.get("ada@example.org");
    expect(row?.token).not.toBe(token);
    expect(row?.machine).toBeNull();
    expect(sent).toHaveLength(2);
  });

  it("sends a browser that opens the one-click address to the page with the button", () => {
    const token = "C".repeat(43);
    const res = unsubscribePage(
      new Request(`http://localhost/api/signup/unsubscribe?token=${token}`),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/signup/unsubscribe?token=${token}`);
    expect(
      unsubscribePage(
        new Request("http://localhost/api/signup/unsubscribe?token=%22%3E"),
      ).headers.get("location"),
    ).toBe("/signup/unsubscribe");
  });
});
