import { describe, expect, it } from "vitest";
import { buildCommit, builtAt } from "@/lib/release";
import { probeSignups } from "@/lib/signup-store";
import { handleHealth } from "./health";

describe("GET /api/health", () => {
  it("is 200 with the app's name and what is switched on, and is never cached", async () => {
    const res = await handleHealth({ env: {}, probe: async () => "unconfigured" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: true,
      app: "tlonix",
      commit: null,
      builtAt: null,
      db: "unconfigured",
      signup: false,
      mail: false,
      ask: false,
      voice: false,
      portal: "off",
    });
  });

  it("says the portal is closed until its switch, secret, database and mail are all there", async () => {
    const portal = async (env: Record<string, string>) =>
      ((await (await handleHealth({ env, probe: async () => "up" })).json()) as { portal: string })
        .portal;
    const secret = "s".repeat(40);
    const all = {
      TLONIX_PORTAL: "on",
      BETTER_AUTH_SECRET: secret,
      DATABASE_URL: "postgres://app@localhost/app",
      RESEND_API_KEY: "re_not_a_real_key_0123456789",
    };
    expect(await portal({})).toBe("off");
    expect(await portal({ ...all, TLONIX_PORTAL: "" })).toBe("off");
    expect(await portal({ ...all, BETTER_AUTH_SECRET: "" })).toBe("unconfigured");
    expect(await portal({ ...all, BETTER_AUTH_SECRET: "short" })).toBe("unconfigured");
    expect(await portal({ ...all, DATABASE_URL: "" })).toBe("unconfigured");
    expect(await portal({ ...all, RESEND_API_KEY: "" })).toBe("unconfigured");
    expect(await portal(all)).toBe("on");
    const text = await (await handleHealth({ env: all, probe: async () => "up" })).text();
    expect(text).not.toContain(secret);
  });

  it("stays 200 when the database is down: the site itself needs none", async () => {
    const res = await handleHealth({ env: {}, probe: async () => "down" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, db: "down", signup: false });
  });

  it("says what a key switches on, and never the key", async () => {
    const env = { GROQ_API_KEY: "gsk_not_a_real_key", RESEND_API_KEY: "re_not_a_real_key" };
    const res = await handleHealth({ env, probe: async () => "up" });
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({
      db: "up",
      signup: true,
      mail: true,
      ask: true,
      voice: true,
    });
    expect(text).not.toMatch(/not_a_real_key|gsk_|re_/);
  });
});

describe("the build stamp", () => {
  it("is a commit and a time, or null", () => {
    expect(buildCommit("622e81d0c0ffee")).toBe("622e81d0c0ffee");
    expect(buildCommit("")).toBeNull();
    expect(buildCommit("main")).toBeNull();
    expect(builtAt("2026-12-18T10:00:00.000Z")).toBe("2026-12-18T10:00:00.000Z");
    expect(builtAt("yesterday")).toBeNull();
  });
});

describe("probeSignups", () => {
  it("does not touch a database that is not configured", async () => {
    const db = () => {
      throw new Error("must not be called");
    };
    expect(await probeSignups(false, db)).toBe("unconfigured");
  });
  it("is down when the table cannot be read", async () => {
    const db = () => {
      throw new Error("permission denied for table signups");
    };
    expect(await probeSignups(true, db)).toBe("down");
  });
});
