// The person's OrangeCat account, if they want Virgil to have it: one sign-in,
// in their own browser, for OrangeCat (calendar, to-dos, bots, approvals) and
// Loki (projects, agents, sites). OAuth for a program on a computer: PKCE, the
// answer comes to a small server on 127.0.0.1 that lives only for the sign-in
// (orangecat.ch/docs/sign-in-with-orangecat). Virgil never sees a password.
//
// Kept in the keyring: the refresh token. It is spent at every use and a new
// one comes back, so refreshes go one after the other and the new one is
// written down before anything else happens. Access tokens live in memory.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { hostname } from "node:os";
import { McpClient, McpError } from "@bitbaum/ai-kit/mcp";

export const ISSUER = "https://orangecat.ch";
export const SERVERS = {
  orangecat: { name: "OrangeCat", url: "https://orangecat.ch/api/mcp" },
  loki: { name: "Loki", url: "https://loki.orangecat.ch/api/mcp" },
};
// Named one by one: a sign-in that names none gets only the basic ones.
const SCOPE = "openid profile project.read planner.read planner.write bots.read bots.run approvals.read approvals.decide loki.chat loki.act";
const PATH = "/signed-in";
const TIME = 10 * 60_000;
const b64 = (b) => Buffer.from(b).toString("base64url");
const alike = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

const page = (title, line) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:.6rem;text-align:center;background:#0b0b0c;color:#ededf0;font:18px/1.6 Inter,system-ui,sans-serif;padding:1rem}h1{font:500 2.6rem/1.1 Cormorant,Georgia,serif;color:#e8c07a;margin:0}p{margin:0}</style><h1>${title}</h1><p>${line}</p>`;

/** The name in an id token. It came straight from the issuer over TLS, for this request. */
function nameIn(idToken) {
  try {
    const c = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString());
    return String(c.name || c.preferred_username || "").slice(0, 80);
  } catch {
    return "";
  }
}

export class Account {
  /**
   * open(url)  shows an address in the person's browser
   * keep       { read(), store(text), clear() }: the keyring
   * changed()  signed in or out
   */
  constructor({ open, keep, changed = () => {}, log = () => {}, wait = 20_000, fetch: f = (...a) => fetch(...a), issuer = ISSUER, servers = SERVERS, now = Date.now, device = hostname() }) {
    Object.assign(this, { open, keep, changed, log, wait, fetch: f, issuer, servers, now, device });
    this.is = null; // { client, refresh, name }
    this.tokens = new Map(); // server → { token, until }
    this.turn = Promise.resolve();
    this.asking = null; // the sign-in under way
    this.loaded = null;
  }

  load() {
    return (this.loaded ??= (async () => {
      let text;
      try {
        text = await this.keep.read();
        this.shut = null;
      } catch (e) {
        // Locked, or not up yet just after the login: asked again, soon and later.
        this.shut = e.message;
        this.loaded = null;
        clearTimeout(this.again);
        this.again = setTimeout(() => void this.load().then(() => this.shut || this.changed()), this.wait);
        this.again.unref?.();
        return;
      }
      try {
        const is = JSON.parse(text);
        if (is?.client && is?.refresh) this.is = is;
      } catch {
        // Nothing there, or nothing of ours.
      }
    })());
  }
  async view() {
    await this.load();
    return { signedIn: Boolean(this.is), name: this.is?.name ?? "", asking: Boolean(this.asking), ...(this.shut ? { shut: true } : {}) };
  }

  async post(path, body, type = "application/x-www-form-urlencoded") {
    const r = await this.fetch(`${this.issuer}${path}`, { method: "POST", headers: { "content-type": type, accept: "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(20_000) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(out.error_description || out.error || `OrangeCat answered ${r.status}`), { code: out.error, status: r.status });
    return out;
  }

  /** Opens the browser and waits for the person's yes there. */
  async signIn() {
    await this.load();
    if (this.is) return this.view();
    if (this.shut) throw new Error(`${this.shut}: unlock it, and try again`);
    this.asking?.stop(new Error("begun again"));
    const verifier = b64(randomBytes(32));
    const state = b64(randomBytes(24));
    let stop;
    const answer = new Promise((resolve, reject) => {
      stop = reject;
      this.server = createServer((req, res) => {
        const say = (code, title, line) => res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" }).end(page(title, line));
        let u;
        try {
          u = new URL(`http://127.0.0.1${req.url}`);
        } catch {
          return say(400, "Not here", "That is no address.");
        }
        // Anybody on this computer can knock here; only the answer to this sign-in counts.
        if (req.method !== "GET" || u.pathname !== PATH || !alike(u.searchParams.get("state") ?? "", state)) return say(404, "Not here", "This page belongs to a sign-in that is over.");
        const iss = u.searchParams.get("iss");
        const code = u.searchParams.get("code");
        if (!code || (iss && iss !== this.issuer)) {
          say(200, "Not signed in", "Nothing was connected. You can close this page.");
          return reject(Object.assign(new Error("not signed in: it was not allowed in the browser"), { no: true }));
        }
        say(200, "Signed in", "Virgil has your account now. You can close this page.");
        resolve(code);
      });
    });
    answer.catch(() => {});
    const { server } = this;
    const mine = (this.asking = { stop: (e) => ((mine.over = e), stop(e)) });
    const timer = setTimeout(() => mine.stop(new Error("nobody signed in within ten minutes")), TIME);
    this.changed();
    try {
      await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
      const redirect = `http://127.0.0.1:${server.address().port}${PATH}`;
      // The computer is registered without the port: which one is free differs each time.
      const { client_id: client } = await this.post("/oauth/register", JSON.stringify({ client_name: "Virgil on Tlonix", redirect_uris: [`http://127.0.0.1${PATH}`], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), "application/json");
      const q = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: redirect, scope: SCOPE, state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", device_name: this.device.slice(0, 60) });
      for (const s of Object.values(this.servers)) q.append("resource", s.url);
      await this.open(`${this.issuer}/oauth/authorize?${q}`);
      const code = await answer;
      const t = await this.post("/oauth/token", new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: client, code_verifier: verifier, resource: this.servers.orangecat.url }));
      if (!t.refresh_token) throw new Error("OrangeCat gave no lasting sign-in");
      if (mine.over) {
        // "Stop" came while the last step was under way: it counts.
        await this.revoke(t.refresh_token, client);
        throw mine.over;
      }
      this.is = { client, refresh: t.refresh_token, name: nameIn(t.id_token) };
      this.remember("orangecat", t);
      await this.save();
      this.log("signed in to OrangeCat and Loki");
    } finally {
      clearTimeout(timer);
      server.close();
      if (this.asking === mine) this.asking = null;
      this.changed();
    }
    return this.view();
  }

  remember(server, t) {
    this.tokens.set(server, { token: t.access_token, until: this.now() + (Number(t.expires_in) || 300) * 1000 - 60_000 });
  }
  async save() {
    await this.keep.store(JSON.stringify(this.is)).catch((e) => this.log(`the sign-in was not written down, so it ends with this session: ${e.message}`));
  }

  /** Signed out here and at OrangeCat. Here also when OrangeCat cannot be reached. */
  async signOut() {
    await this.load();
    this.asking?.stop(new Error("signed out"));
    await this.turn.catch(() => {});
    const { is } = this;
    await this.forget();
    if (is) await this.revoke(is.refresh, is.client);
    return this.view();
  }
  async revoke(token, client) {
    await this.post("/oauth/revoke", new URLSearchParams({ token, client_id: client })).catch((e) => this.log(`signing out at OrangeCat: ${e.message}`));
  }
  async forget() {
    this.is = null;
    this.tokens.clear();
    this.clients?.clear();
    await this.keep.clear().catch(() => {});
    this.changed();
  }

  token(server) {
    const work = this.turn.then(async () => {
      await this.load();
      if (!this.is) throw Object.assign(new Error("not signed in"), { signedOut: true });
      const has = this.tokens.get(server);
      if (has && has.until > this.now()) return has.token;
      try {
        const t = await this.post("/oauth/token", new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.is.refresh, client_id: this.is.client, resource: this.servers[server].url }));
        if (t.refresh_token && t.refresh_token !== this.is.refresh) {
          this.is = { ...this.is, refresh: t.refresh_token };
          await this.save();
        }
        this.remember(server, t);
        return t.access_token;
      } catch (e) {
        // Only this means "the person disconnected it"; anything else is tried again later.
        if (e.code !== "invalid_grant") throw e;
        await this.forget();
        throw Object.assign(new Error("the sign-in was ended at OrangeCat"), { signedOut: true });
      }
    });
    this.turn = work.catch(() => {});
    return work;
  }

  /** One question to one product, with one more try when its token was no longer taken. */
  async with(server, work) {
    if (!this.servers[server]) throw new Error(`there is no product called "${server}"`);
    for (let again = false; ; again = true) {
      const token = await this.token(server);
      try {
        return await work(new McpClient({ url: this.servers[server].url, token, clientInfo: { name: "Virgil", version: "0.1.0" }, fetchImpl: this.fetch, timeoutMs: 60_000 }));
      } catch (e) {
        if (again || !(e instanceof McpError) || e.code !== 401) throw e;
        this.tokens.delete(server);
      }
    }
  }
}
