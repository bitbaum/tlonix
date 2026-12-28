// Signing in with a company in the person's own browser. OAuth for a program on
// a computer: PKCE, and the answer comes to a small server on 127.0.0.1 that
// lives only for the sign-in. Virgil never sees a password. Three use it:
// OrangeCat (account.mjs), a ChatGPT plan (model/chatgpt.mjs) and OpenRouter's
// models (openRouterKey, below).
//
// Kept in the keyring: the refresh token. It is spent at every use and a new
// one comes back, so refreshes go one after the other and the new one is
// written down before anything else happens. Access tokens live in memory.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const TIME = 10 * 60_000;
const b64 = (b) => Buffer.from(b).toString("base64url");
const alike = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

const page = (title, line) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:.6rem;text-align:center;background:#0b0b0c;color:#ededf0;font:18px/1.6 Inter,system-ui,sans-serif;padding:1rem}h1{font:500 2.6rem/1.1 Cormorant,Georgia,serif;color:#e8c07a;margin:0}p{margin:0}</style><h1>${title}</h1><p>${line}</p>`;

/**
 * A small server for one answer from the person's browser. Anybody on this
 * computer can knock; `mine` knows the address that belongs to this sign-in,
 * `yes` whether what came with a code may count.
 */
export function waiting({ thanks, mine, yes = () => true }) {
  let stop;
  let server;
  const answer = new Promise((resolve, reject) => {
    stop = reject;
    server = createServer((req, res) => {
      const say = (code, title, line) => res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" }).end(page(title, line));
      let u;
      try {
        u = new URL(`http://127.0.0.1${req.url}`);
      } catch {
        return say(400, "Not here", "That is no address.");
      }
      if (req.method !== "GET" || !mine(u)) return say(404, "Not here", "This page belongs to a sign-in that is over.");
      if (!u.searchParams.get("code") || !yes(u)) {
        say(200, "Not signed in", "Nothing was connected. You can close this page.");
        return reject(Object.assign(new Error("not signed in: it was not allowed in the browser"), { no: true }));
      }
      say(200, "Signed in", thanks);
      resolve(u.searchParams);
    });
  });
  answer.catch(() => {});
  return { server, answer, stop };
}

/**
 * A key of the person's own from OpenRouter, without copying one: they say yes
 * in their browser (openrouter.ai/docs/guides/overview/auth/oauth, read on
 * 2026-12-28). It is theirs, seen and ended on their page there.
 */
export async function openRouterKey({ open, fetch: f = (...a) => fetch(...a), site = "https://openrouter.ai", time = TIME }) {
  const verifier = b64(randomBytes(32));
  const path = `/openrouter/${b64(randomBytes(24))}`; // they send no "state" back: the address is it
  const { server, answer, stop } = waiting({ thanks: "Virgil can use OpenRouter's models now. You can close this page.", mine: (u) => alike(u.pathname, path) });
  const timer = setTimeout(() => stop(new Error("nobody signed in within ten minutes")), time);
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    const q = new URLSearchParams({ callback_url: `http://localhost:${server.address().port}${path}`, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
    await open(`${site}/auth?${q}`);
    const code = (await answer).get("code");
    const r = await f(`${site}/api/v1/auth/keys`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }), redirect: "error", signal: AbortSignal.timeout(20_000) });
    const { key } = await r.json().catch(() => ({}));
    if (!r.ok || typeof key !== "string") throw new Error(`OpenRouter gave no key (${r.status}); try again`);
    return key;
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

/**
 * What a company's sign-in adds:
 *   who, path            its name in a sentence; where the browser comes back to
 *   at                   { token, revoke }: its addresses, after `issuer`
 *   ended                the codes that mean "the person ended it there"
 *   resource(name)       what a token is for
 *   ask(redirect)        { client, url, q, ... }: where the person says yes, and what is asked
 *   check(t, asked)      what is kept beside the refresh token, once the answer is right
 *   left()               what stays in the keyring after signing out, or null
 */
export class SignIn {
  /**
   * open(url)  shows an address in the person's browser
   * keep       { read(), store(text), clear() }: the keyring
   * changed()  signed in or out
   */
  constructor({ open, keep, changed = () => {}, log = () => {}, wait = 20_000, fetch: f = (...a) => fetch(...a), issuer, now = Date.now }) {
    Object.assign(this, { open, keep, changed, log, wait, fetch: f, issuer, now });
    this.is = null; // { client, refresh, ... }
    this.tokens = new Map(); // name → { token, until }
    this.turn = Promise.resolve();
    this.asking = null; // the sign-in under way
    this.loaded = null;
  }
  left() {
    return null;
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
        this.before = is;
        if (is?.client && is?.refresh) this.is = is;
      } catch {
        // Nothing there, or nothing of ours.
      }
    })());
  }
  async view() {
    await this.load();
    return this.state();
  }
  state() {
    return { signedIn: Boolean(this.is), name: this.is?.name ?? "", asking: Boolean(this.asking), ...(this.shut ? { shut: true } : {}) };
  }

  async post(path, body, type = "application/x-www-form-urlencoded") {
    const r = await this.fetch(`${this.issuer}${path}`, { method: "POST", headers: { "content-type": type, accept: "application/json" }, body, redirect: "error", signal: AbortSignal.timeout(20_000) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(out.error_description || out.error || `${this.who} answered ${r.status}`), { code: out.error, status: r.status });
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
    const { server, answer, stop } = waiting({
      thanks: this.thanks,
      mine: (u) => u.pathname === this.path && alike(u.searchParams.get("state") ?? "", state),
      yes: (u) => !u.searchParams.get("iss") || u.searchParams.get("iss") === this.issuer,
    });
    this.server = server;
    const mine = (this.asking = { stop: (e) => ((mine.over = e), stop(e)) });
    const timer = setTimeout(() => mine.stop(new Error("nobody signed in within ten minutes")), TIME);
    this.changed();
    try {
      await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
      const redirect = `http://127.0.0.1:${server.address().port}${this.path}`;
      const asked = await this.ask(redirect);
      const q = new URLSearchParams(asked.q);
      for (const [k, v] of Object.entries({ response_type: "code", client_id: asked.client, redirect_uri: redirect, state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" })) q.set(k, v);
      await this.open(`${asked.url}?${q}`);
      const back = await answer;
      const client = this.client(asked, back);
      const t = await this.post(this.at.token, new URLSearchParams({ grant_type: "authorization_code", code: back.get("code"), redirect_uri: redirect, client_id: client, code_verifier: verifier, resource: this.resource() }));
      if (!t.refresh_token) throw new Error(`${this.who} gave no lasting sign-in`);
      if (mine.over) {
        // "Stop" came while the last step was under way: it counts.
        await this.revoke(t.refresh_token, client);
        throw mine.over;
      }
      const more = await (async () => this.check(t, { ...asked, client }))().catch(async (e) => {
        await this.revoke(t.refresh_token, client);
        throw e;
      });
      this.is = { client, refresh: t.refresh_token, ...more };
      this.remember("", t);
      await this.save();
      this.log(`signed in: ${this.who}`);
    } finally {
      clearTimeout(timer);
      server.close();
      if (this.asking === mine) this.asking = null;
      this.changed();
    }
    return this.view();
  }

  /** The client the answer belongs to. */
  client(asked) {
    return asked.client;
  }
  remember(name, t) {
    this.tokens.set(name || this.first, { token: t.access_token, until: this.now() + (Number(t.expires_in) || 300) * 1000 - 60_000 });
  }
  async save() {
    await this.keep.store(JSON.stringify(this.is)).catch((e) => this.log(`the sign-in was not written down, so it ends with this session: ${e.message}`));
  }

  /** Signed out here and there. Here also when they cannot be reached. */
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
    await this.post(this.at.revoke, new URLSearchParams({ token, client_id: client, token_type_hint: "refresh_token" })).catch((e) => this.log(`signing out at ${this.who}: ${e.message}`));
  }
  async forget() {
    const stays = this.left();
    this.is = null;
    this.before = stays;
    this.tokens.clear();
    await (stays ? this.keep.store(JSON.stringify(stays)) : this.keep.clear()).catch(() => {});
    this.changed();
  }

  token(name = this.first) {
    const work = this.turn.then(async () => {
      await this.load();
      if (!this.is) throw Object.assign(new Error("not signed in"), { signedOut: true });
      const has = this.tokens.get(name);
      if (has && has.until > this.now()) return has.token;
      try {
        const t = await this.post(this.at.token, new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.is.refresh, client_id: this.is.client, resource: this.resource(name) }));
        if (t.refresh_token && t.refresh_token !== this.is.refresh) {
          this.is = { ...this.is, refresh: t.refresh_token };
          await this.save();
        }
        this.remember(name, t);
        return t.access_token;
      } catch (e) {
        // Only this means "the person disconnected it"; anything else is tried again later.
        if (!this.ended.includes(e.code)) throw e;
        await this.forget();
        throw Object.assign(new Error(`the sign-in was ended at ${this.who}`), { signedOut: true });
      }
    });
    this.turn = work.catch(() => {});
    return work;
  }
}
