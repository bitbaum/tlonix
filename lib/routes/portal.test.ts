import { loadSigninProviders } from "@bitbaum/accountkit/auth";
import { describe, expect, it } from "vitest";
import { createLimits } from "@/lib/limits";
import { authEnv, portalMethods } from "@/lib/portal";
import { EMPTY_PROFILE, type PortalStore, type Profile } from "@/lib/portal-store";
import {
  DEFAULT_MACHINE_PREFS,
  MAX_SAVED,
  avatarFor,
  isWorkId,
  normaliseInitial,
  normaliseLanguages,
  normaliseMachinePrefs,
  normaliseName,
  renderFlakeSnippet,
} from "@/lib/profile";
import {
  handleProfile,
  handleSavedList,
  handleSavedWrite,
  handleSummary,
  type PortalDeps,
  type PortalUser,
} from "./portal";

function memoryStore(): PortalStore & {
  profiles: Map<string, Profile>;
  works: Map<string, Set<string>>;
} {
  const profiles = new Map<string, Profile>();
  const works = new Map<string, Set<string>>();
  const of = (id: string) => works.get(id) ?? works.set(id, new Set()).get(id)!;
  return {
    profiles,
    works,
    profile: async (id) => profiles.get(id) ?? EMPTY_PROFILE,
    saveProfile: async (id, p) => void profiles.set(id, p),
    saved: async (id) =>
      [...of(id)].map((workId) => ({ workId, savedAt: "2026-12-19T00:00:00.000Z" })),
    countSaved: async (id) => of(id).size,
    setSaved: async (id, workId, saved) =>
      void (saved ? of(id).add(workId) : of(id).delete(workId)),
  };
}

const ADA: PortalUser = { id: "u_ada", name: "Ada" };

function setup(overrides: Partial<PortalDeps> & { person?: PortalUser | null } = {}) {
  const store = memoryStore();
  const names: string[] = [];
  const person = overrides.person === undefined ? ADA : overrides.person;
  const deps: PortalDeps = {
    open: true,
    session: async () => person,
    setName: async (_request, name) => {
      names.push(name);
      return true;
    },
    store,
    limits: createLimits({}),
    knownWork: (id) => ["a01", "b02"].includes(id),
    ...overrides,
  };
  return { deps, store, names };
}

const get = (path: string) => new Request(`https://tlonix.com${path}`);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://tlonix.com${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", ...headers },
    body: JSON.stringify(body),
  });

describe("the portal switch", () => {
  it("answers 404 everywhere while the portal is off", async () => {
    const { deps } = setup({ open: false });
    expect((await handleSummary(get("/api/account/summary"), deps)).status).toBe(404);
    expect((await handleSavedList(get("/api/library/saved"), deps)).status).toBe(404);
    expect(
      (await handleSavedWrite(post("/api/library/saved", { workId: "a01", saved: true }), deps))
        .status,
    ).toBe(404);
    expect((await handleProfile(post("/api/account/profile", { name: "x" }), deps)).status).toBe(
      404,
    );
  });

  it("offers no password, and no provider the box did not switch on for Tlonix", async () => {
    const env = {
      NODE_ENV: "production",
      RESEND_API_KEY: "re_not_a_real_key_0123456789",
      ORANGECAT_OAUTH_CLIENT_ID: "someone-elses-app",
      ORANGECAT_OAUTH_CLIENT_SECRET: "x",
      SIGNIN_ISSUER: "https://signin.example.ch",
      SIGNIN_CLIENT_ID: "a",
      SIGNIN_CLIENT_SECRET: "b",
      AUTH_SECRET: "not-ours",
    };
    const methods = portalMethods(env);
    expect(methods.password).toBe(false);
    expect(methods.passwordReset).toBe(false);
    expect(methods.passkey).toBe(true);
    expect(methods.magicLink).toBe(true);
    expect(methods.orangecat).toBe(false);
    expect(methods.signin).toBe(false);
    expect(authEnv(env).AUTH_SECRET).toBeUndefined();
    expect(portalMethods({ ...env, TLONIX_ORANGECAT: "on" }).orangecat).toBe(true);
    // The shared sign-in counts only with the client made for Tlonix.
    const ours = { ...env, SIGNIN_CLIENT_ID: "tlonix" };
    await loadSigninProviders(authEnv(ours), async () =>
      Response.json({ providers: [{ label: "Google" }, { label: "GitHub" }] }),
    );
    expect(portalMethods(env).signin).toBe(false);
    const own = portalMethods(ours);
    expect(own.signinProviders).toEqual(["Google", "GitHub"]);
    expect(own.signin).toBe(true);
    expect(own.orangecat).toBe(false);
  });
});

describe("GET /api/account/summary", () => {
  it("tells a signed-out visitor only where signing in is, and is never cached", async () => {
    const { deps } = setup({ person: null });
    const res = await handleSummary(get("/api/account/summary"), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.json()).toEqual({ signedIn: false, links: { signIn: "/sign-in" } });
  });

  it("gives the header a name and the chosen initial as a drawn avatar, never the address", async () => {
    const { deps, store } = setup();
    store.profiles.set(ADA.id, {
      avatarInitial: "A",
      languages: ["en"],
      preferences: { ...DEFAULT_MACHINE_PREFS },
    });
    const body = (await (await handleSummary(get("/api/account/summary"), deps)).json()) as {
      signedIn: boolean;
      user: { name: string; image: string };
    };
    expect(body.signedIn).toBe(true);
    expect(body.user.name).toBe("Ada");
    expect(body.user.image).toMatch(/^data:image\/svg\+xml/);
    expect(JSON.stringify(body)).not.toContain("@");
  });
});

describe("POST /api/account/profile", () => {
  it("saves a name, an initial and languages", async () => {
    const { deps, store, names } = setup();
    const res = await handleProfile(
      post("/api/account/profile", {
        name: "  Ada   L. ",
        avatarInitial: "é",
        languages: ["de", "en", "en"],
      }),
      deps,
    );
    expect(res.status).toBe(200);
    expect(names).toEqual(["Ada L."]);
    expect(store.profiles.get(ADA.id)).toEqual({
      avatarInitial: "É",
      languages: ["en", "de"],
      preferences: { ...DEFAULT_MACHINE_PREFS },
    });
  });

  it("saves machine preferences without erasing profile identity fields", async () => {
    const { deps, store } = setup();
    store.profiles.set(ADA.id, {
      avatarInitial: "A",
      languages: ["en"],
      preferences: { ...DEFAULT_MACHINE_PREFS },
    });
    const res = await handleProfile(
      post("/api/account/profile", {
        preferences: {
          flakeUrl: "github:ada/my-tlonix",
          hardwareProfile: "light",
          skyLook: "still",
          terminal: "kitty-zellij",
          aiProvider: "openrouter",
          backupBackend: "ipfs",
          favoriteWorlds: ["foundry", "lake"],
        },
      }),
      deps,
    );
    expect(res.status).toBe(200);
    const saved = store.profiles.get(ADA.id)!;
    expect(saved.avatarInitial).toBe("A");
    expect(saved.languages).toEqual(["en"]);
    expect(saved.preferences.terminal).toBe("kitty-zellij");
    expect(saved.preferences.backupBackend).toBe("ipfs");
    expect(saved.preferences.favoriteWorlds).toEqual(["lake", "foundry"]);
    const snippet = renderFlakeSnippet(saved.preferences);
    expect(snippet).toContain("tlonix.light.enable = true;");
    expect(snippet).toContain('tlonix.sky.look = "still";');
    expect(snippet).toContain('tlonix.terminal = "kitty-zellij";');
    // What no computer can build from is not written: a provider without its address, a backup nobody made.
    expect(snippet).not.toMatch(/provider|backup|ipfs/i);
  });

  it("does not rewrite an unchanged name", async () => {
    const { deps, names } = setup();
    await handleProfile(post("/api/account/profile", { name: "Ada", languages: [] }), deps);
    expect(names).toEqual([]);
  });

  it("refuses what it cannot keep, and writes nothing", async () => {
    const { deps, store } = setup();
    for (const body of [
      { name: "x".repeat(81) },
      { name: "a‮b" },
      { avatarInitial: "AB" },
      { languages: ["xx"] },
      { languages: "en" },
      { preferences: { flakeUrl: "javascript:alert(1)" } },
      { preferences: { terminal: "invalid-term" } },
    ]) {
      const res = await handleProfile(post("/api/account/profile", body), deps);
      expect(res.status).toBe(400);
    }
    expect(store.profiles.size).toBe(0);
  });

  it("needs a signed-in person, and a request from this site's own pages", async () => {
    expect(
      (await handleProfile(post("/api/account/profile", {}), setup({ person: null }).deps)).status,
    ).toBe(401);
    const crossSite = post("/api/account/profile", {}, { "sec-fetch-site": "cross-site" });
    expect((await handleProfile(crossSite, setup().deps)).status).toBe(403);
  });
});

describe("/api/library/saved", () => {
  it("saves, lists and removes a work, and saving twice is saving once", async () => {
    const { deps } = setup();
    const save = (saved: boolean) =>
      handleSavedWrite(post("/api/library/saved", { workId: "a01", saved }), deps);
    expect((await save(true)).status).toBe(200);
    expect((await save(true)).status).toBe(200);
    let list = (await (await handleSavedList(get("/api/library/saved"), deps)).json()) as {
      saved: { workId: string }[];
    };
    expect(list.saved.map((s) => s.workId)).toEqual(["a01"]);
    expect((await save(false)).status).toBe(200);
    list = (await (await handleSavedList(get("/api/library/saved"), deps)).json()) as {
      saved: { workId: string }[];
    };
    expect(list.saved).toEqual([]);
  });

  it("keeps only works the Library lists", async () => {
    const { deps } = setup();
    for (const workId of ["zz9", "../a01", "A01", 5]) {
      const res = await handleSavedWrite(post("/api/library/saved", { workId, saved: true }), deps);
      expect(res.status).toBe(400);
    }
  });

  it("is full at its cap", async () => {
    const { deps, store } = setup({ knownWork: () => true });
    store.works.set(ADA.id, new Set(Array.from({ length: MAX_SAVED }, (_, i) => `w${i}`)));
    const res = await handleSavedWrite(
      post("/api/library/saved", { workId: "a01", saved: true }),
      deps,
    );
    expect(res.status).toBe(409);
  });

  it("is one person's: a signed-out request reads nothing", async () => {
    const { deps } = setup({ person: null });
    expect((await handleSavedList(get("/api/library/saved"), deps)).status).toBe(401);
  });
});

describe("what a profile may hold", () => {
  it("normalises names, initials, languages and work ids", () => {
    expect(normaliseName("")).toBe("");
    expect(normaliseName(5)).toBeNull();
    expect(normaliseInitial(null)).toBeNull();
    expect(normaliseInitial("ß")).toBe("ß");
    expect(normaliseInitial("7")).toBe("7");
    expect(normaliseInitial("🇨🇭")).toBe("🇨🇭");
    expect(normaliseInitial(" ")).toBeUndefined();
    expect(normaliseInitial(".")).toBeUndefined();
    expect(normaliseLanguages(["pt-BR", "en"])).toEqual(["en", "pt-BR"]);
    expect(
      normaliseLanguages(["en", "de", "fr", "es", "pt-BR", "it", "rm", "nl", "pl"]),
    ).toBeNull();
    expect(isWorkId("a01")).toBe(true);
    expect(isWorkId("a01/../x")).toBe(false);
    expect(normaliseMachinePrefs(null)?.terminal).toBe("kitty-zellij");
    expect(normaliseMachinePrefs({ flakeUrl: "ftp://bad" })).toBeNull();
  });

  it("draws an avatar that cannot carry markup", () => {
    expect(avatarFor(null)).toBeNull();
    const url = avatarFor("&")!;
    expect(decodeURIComponent(url)).toContain("&#38;");
    expect(decodeURIComponent(url)).not.toMatch(/<script/i);
  });
});
