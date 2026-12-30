import { describe, expect, it, vi } from "vitest";
import { ownKeyCookie, readOwnKey } from "@/lib/ask/own-key";
import { strongFrom } from "@/lib/ask/strong";
import { createLimits } from "@/lib/limits";
import {
  handleCheck,
  handleConnect,
  handleConnected,
  handleForget,
  handleOwn,
  type OwnDeps,
} from "./own";

const env = { BETTER_AUTH_SECRET: "s".repeat(40), APP_URL: "https://tlonix.test" };
/** Shaped like nothing real: the secret scan reads every commit. */
const KEY = "k".repeat(24);
const STRONG = [
  {
    id: "a/best",
    name: "Best",
    company: "A",
    score: 60,
    open: false,
    per100: 3,
    asked: 4,
    answered: 20,
    value: false,
  },
  {
    id: "b/cheap",
    name: "Cheap",
    company: "B",
    score: 40,
    open: true,
    per100: 0.02,
    asked: 0.02,
    answered: 0.1,
    value: true,
  },
];

function setup(over: Partial<OwnDeps> = {}) {
  const deps: OwnDeps = {
    env,
    limits: createLimits({}),
    fetch: vi.fn(async () => Response.json({ key: KEY })) as unknown as typeof fetch,
    probe: vi.fn(async () => ({
      ok: true,
      status: 200,
      message: "",
      models: ["z/other", "a/best"],
      suggested: "z/other",
    })) as unknown as OwnDeps["probe"],
    strong: async () => STRONG,
    ...over,
  };
  return deps;
}
const at = (path: string, cookie = "", init: RequestInit = {}) =>
  new Request(`https://tlonix.test${path}`, {
    ...init,
    headers: { ...(cookie ? { cookie } : {}), ...(init.headers as Record<string, string>) },
  });
const pair = (setCookie: string) => setCookie.split(";")[0] ?? "";
const post = (body: unknown, cookie = "", headers: Record<string, string> = {}) =>
  at("/api/ask/check", cookie, { method: "POST", body: JSON.stringify(body), headers });

describe("one sign-in for the models of every company", () => {
  it("asks at OpenRouter with a proof, a limit and an end, and keeps the key where no script reads it", async () => {
    const deps = setup();
    const out = handleConnect(at("/api/ask/openrouter"), deps);
    const to = new URL(out.headers.get("location") ?? "");
    expect(to.origin + to.pathname).toBe("https://openrouter.ai/auth");
    expect(to.searchParams.get("callback_url")).toBe("https://tlonix.test/api/ask/openrouter/back");
    expect(to.searchParams.get("code_challenge_method")).toBe("S256");
    expect(to.searchParams.get("limit")).toBe("5");
    expect(to.searchParams.get("expiration")).toBe("90-days");
    const wait = pair(out.headers.getSetCookie()[0] ?? "");

    const back = await handleConnected(
      at(`/api/ask/openrouter/back?code=abc&state=${to.searchParams.get("state")}`, wait),
      deps,
    );
    expect(back.headers.get("location")).toBe("https://tlonix.test/ai?connected=yes");
    const own = back.headers.getSetCookie()[0] ?? "";
    expect(own).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(own).not.toContain(KEY);
    expect(readOwnKey(at("/", pair(own)), env)).toEqual({ vendor: "openrouter", key: KEY });

    const said = await handleOwn(at("/api/ask/own", pair(own)), deps).text();
    expect(said).not.toContain(KEY);
    expect(JSON.parse(said)).toMatchObject({ connected: true, vendor: "openrouter" });
  });

  it("takes no key that this browser did not ask for", async () => {
    const deps = setup();
    const out = handleConnect(at("/api/ask/openrouter"), deps);
    const wait = pair(out.headers.getSetCookie()[0] ?? "");
    for (const request of [
      at("/api/ask/openrouter/back?code=abc&state=forged", wait),
      at("/api/ask/openrouter/back?code=abc", wait),
      at("/api/ask/openrouter/back?code=abc&state=x"),
      at("/api/ask/openrouter/back", wait),
    ]) {
      const back = await handleConnected(request, deps);
      expect(back.headers.get("location")).toBe("https://tlonix.test/ai?connected=no");
      expect(back.headers.getSetCookie().join()).not.toContain("tlonix-own");
    }
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it("opens no cookie that was changed, sealed elsewhere, or put in another one's place", () => {
    const good = pair(ownKeyCookie({ vendor: "openrouter", key: KEY }, env));
    const last = good.at(-1) === "0" ? "1" : "0";
    expect(readOwnKey(at("/", good.slice(0, -1) + last), env)).toBeNull();
    expect(readOwnKey(at("/", good), { BETTER_AUTH_SECRET: "t".repeat(40) })).toBeNull();
    expect(readOwnKey(at("/", good), {})).toBeNull();
    const wait = pair(
      handleConnect(at("/api/ask/openrouter"), setup()).headers.getSetCookie()[0] ?? "",
    );
    expect(readOwnKey(at("/", `__Host-tlonix-own=${wait.split("=")[1]}`), env)).toBeNull();
  });

  it("offers nothing where no secret is set", () => {
    const out = handleConnect(at("/api/ask/openrouter"), setup({ env: { APP_URL: env.APP_URL } }));
    expect(out.headers.get("location")).toBe("https://tlonix.test/ai?connected=no");
  });
});

describe("a key of one's own", () => {
  it("is kept only when it works, and never said back", async () => {
    const deps = setup();
    const res = await handleCheck(post({ vendor: "openrouter", key: KEY, keep: true }), deps);
    expect(res.headers.get("set-cookie")).toContain("__Host-tlonix-own=");
    const body = await res.text();
    expect(body).not.toContain(KEY);
    // The strong ones first, and the best value is what is suggested.
    expect(JSON.parse(body)).toMatchObject({
      models: ["a/best", "b/cheap", "z/other"],
      suggested: "b/cheap",
      kept: true,
    });
    const refused = setup({
      probe: (async () => ({
        ok: false,
        status: 401,
        message: "no",
        models: [],
        suggested: null,
      })) as unknown as OwnDeps["probe"],
    });
    const no = await handleCheck(post({ vendor: "openai", key: KEY, keep: true }), refused);
    expect(no.headers.get("set-cookie")).toBeNull();
  });

  it("is used for its own company only", async () => {
    const deps = setup();
    const cookie = pair(ownKeyCookie({ vendor: "openrouter", key: KEY }, env));
    await handleCheck(post({ vendor: "openrouter" }, cookie), deps);
    expect(deps.probe).toHaveBeenCalledWith("openrouter", KEY);
    const other = await handleCheck(post({ vendor: "openai" }, cookie), deps);
    expect(await other.json()).toMatchObject({ ok: false });
    expect(deps.probe).toHaveBeenCalledTimes(1);
  });

  it("is forgotten when asked, and out of reach of another site", async () => {
    const deps = setup();
    expect(
      handleForget(at("/api/ask/own", "", { method: "DELETE" }), deps).headers.get("set-cookie"),
    ).toContain("Max-Age=0");
    const elsewhere = { "sec-fetch-site": "cross-site" };
    expect((await handleCheck(post({ vendor: "openrouter" }, "", elsewhere), deps)).status).toBe(
      403,
    );
    expect(
      handleForget(at("/api/ask/own", "", { method: "DELETE", headers: elsewhere }), deps).status,
    ).toBe(403);
  });
});

describe("the strong models", () => {
  const model = (id: string, name: string, score: number | null, dollars: number, more = {}) => ({
    id,
    name,
    is_open_weight: false,
    architecture: { output_modalities: ["text"] },
    pricing: { prompt: String(dollars / 1e6), completion: String((dollars * 5) / 1e6) },
    benchmarks: { artificial_analysis: { intelligence_index: score } },
    ...more,
  });

  it("are the best of each company, with a price, and one that is the best value", () => {
    const list = strongFrom([
      model("a/old", "A: Old", 50, 1),
      model("a/new", "A: New", 60, 4),
      model("a/new:batch", "A: New (batch)", 60, 2),
      model("b/open", "B: Open", 40, 0.02, { is_open_weight: true }),
      model("c/weak", "C: Weak", 20, 0.01),
      model("d/unmeasured", "D: Unmeasured", null, 1),
      model("e/free", "E: No price", 55, 0),
      model("f/pictures", "F: Pictures", 58, 1, {
        architecture: { output_modalities: ["text", "image"] },
      }),
      model("g/leaving", "G: Leaving", 59, 1, { expiration_date: "2027-01-01" }),
    ]);
    expect(list.map((m) => m.id)).toEqual(["a/new", "b/open"]);
    expect(list[0]).toMatchObject({ name: "New", company: "A", value: false });
    expect(list[1]).toMatchObject({ open: true, value: true });
    // 3500 words in at 4 dollars a million, 1000 out at 20: 3.4 cents a question.
    expect(list[0]?.per100).toBeCloseTo(3.4);
  });

  it("are suggested by our own exam once there is one, whatever the public measure says", () => {
    const list = [
      model("a/best", "A: Best", 60, 4),
      model("b/cheap", "B: Cheap", 40, 0.02),
      model("c/fair", "C: Fair", 38, 0.1),
    ];
    const suggested = (marks: Record<string, { right: number; of: number }>) =>
      strongFrom(list, { at: "2026-12-28", marks }).find((m) => m.value)?.id;
    expect(suggested({})).toBe("b/cheap");
    expect(suggested({ "b/cheap": { right: 40, of: 50 }, "c/fair": { right: 47, of: 50 } })).toBe(
      "c/fair",
    );
    // One that nobody examined is not suggested over one that passed.
    expect(suggested({ "a/best": { right: 50, of: 50 } })).toBe("a/best");
  });

  it("are none when the list says nothing", () => {
    expect(strongFrom([])).toEqual([]);
    expect(strongFrom([{}, { id: 3 }])).toEqual([]);
  });
});
