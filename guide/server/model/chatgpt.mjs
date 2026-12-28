// The person's own ChatGPT plan, for a program that is open source and runs on
// their computer: "Sign in with ChatGPT", as OpenAI describes it
// (developers.openai.com/siwc/token-sharing-open-source, read on 2026-12-28).
// They say yes in their browser, and may set there how much of the plan Virgil
// takes. No key, and nothing is billed for an answer. Virgil gets no
// conversation of theirs. How a sign-in goes: ../signin.mjs.
import { createPublicKey, randomBytes, randomUUID, verify } from "node:crypto";
import { SignIn } from "../signin.mjs";

export const ISSUER = "https://auth.openai.com";
export const API = "https://api.openai.com/v1";
/** Where a person sees and limits what programs take of their plan. */
export const USAGE = "https://chatgpt.com/settings/usage";
const PLAN = "chatgpt.tokens.use.direct";
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN}`;
const NEW = "dynamic_agent_client"; // a first sign-in; the answer brings the client of this person

const part = (jwt, i) => JSON.parse(Buffer.from(String(jwt).split(".")[i] ?? "", "base64url").toString());

/** An ID token that OpenAI signed, for this client and this sign-in; throws otherwise. */
export function checked(jwt, keys, { issuer, client, nonce, now = Date.now() }) {
  const [head, body, sig] = String(jwt).split(".");
  const { alg, kid } = part(jwt, 0);
  const jwk = keys.find((k) => k.kid === kid && k.kty === "RSA");
  if (alg !== "RS256" || !jwk || !verify("RSA-SHA256", Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig ?? "", "base64url"))) throw new Error("the answer was not signed by OpenAI");
  const c = part(jwt, 1);
  const right = c.iss === issuer && [c.aud].flat().includes(client) && c.nonce === nonce && c.exp * 1000 > now - 60_000 && c.sub;
  if (!right) throw new Error("the answer from OpenAI belongs to another sign-in");
  return c;
}

export class ChatGpt extends SignIn {
  who = "ChatGPT";
  path = "/auth/callback";
  thanks = "Virgil can use your ChatGPT plan now. You can close this page.";
  at = { token: "/api/accounts/oauth/token", revoke: "/api/accounts/oauth/revoke" };
  ended = ["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"];
  first = "openai";

  constructor({ issuer = ISSUER, api = API, ...rest }) {
    super({ issuer, ...rest });
    this.api = api;
    this.list = []; // the models of this plan: [{ id, name }]
  }
  resource() {
    return this.api;
  }
  async ask() {
    // This computer's own number, made once and written down before the first sign-in.
    if (!this.before?.host) {
      this.before = { host: `urn:uuid:${randomUUID()}` };
      await this.keep.store(JSON.stringify(this.before));
    }
    const { host, client = NEW, email } = this.before;
    const nonce = randomBytes(24).toString("base64url");
    const q = { scope: SCOPE, resource: this.api, nonce, ext_agent_host_id: host, ...(client === NEW ? { agent_name_hint: "Virgil" } : email ? { login_hint: email } : {}) };
    return { client, nonce, host, sub: this.before.sub, url: `${this.issuer}/api/accounts/authorize`, q };
  }
  client(asked, back) {
    const given = back.get("client_id");
    if (asked.client === NEW ? !given || given === NEW : given && given !== asked.client) throw new Error("the sign-in at ChatGPT was not completed; try again");
    return asked.client === NEW ? given : asked.client;
  }
  async check(t, { client, nonce, host, sub }) {
    const r = await this.fetch(`${this.issuer}/.well-known/jwks.json`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`ChatGPT answered ${r.status}`);
    const c = checked(t.id_token, (await r.json()).keys ?? [], { issuer: this.issuer, client, nonce, now: this.now() });
    if (sub && c.sub !== sub) {
      this.before = { host }; // somebody else, on purpose: next time from the start
      await this.keep.store(JSON.stringify(this.before));
      throw new Error("that is another ChatGPT account than before; press once more to use it");
    }
    if (!String(t.scope || "").split(/[\s+]/).includes(PLAN)) throw new Error("signed in, but without the permission to use your ChatGPT plan");
    return { host, sub: c.sub, email: String(c.email || "").slice(0, 200), name: String(c.name || c.email || "").slice(0, 80) };
  }
  /** After signing out: which client this was, so that the next sign-in is short. No token. */
  left() {
    const { client, host, sub, email } = this.is ?? this.before ?? {};
    return host ? { client, host, sub, email } : null;
  }
  async forget() {
    this.list = [];
    await super.forget();
  }

  /** The models this plan has, in OpenAI's order. */
  async models() {
    const r = await this.fetch(`${this.api}/models`, { headers: { authorization: `Bearer ${await this.token()}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`ChatGPT answered ${r.status}`);
    const all = (await r.json()).models;
    this.list = (Array.isArray(all) ? all : []).filter((m) => m?.visibility === "list" && typeof m.slug === "string").map((m) => ({ id: m.slug, name: String(m.display_name || m.slug).slice(0, 60) }));
    return this.list;
  }
}
