// The person's OrangeCat account, if they want Virgil to have it: one sign-in,
// in their own browser, for OrangeCat (calendar, to-dos, bots, approvals) and
// Loki (projects, agents, sites). How that goes: signin.mjs, and
// orangecat.ch/docs/sign-in-with-orangecat.

import { hostname } from "node:os";
import { McpClient, McpError } from "@bitbaum/ai-kit/mcp";
import { SignIn } from "./signin.mjs";

export const ISSUER = "https://orangecat.ch";
export const SERVERS = {
  orangecat: { name: "OrangeCat", url: "https://orangecat.ch/api/mcp" },
  loki: { name: "Loki", url: "https://loki.orangecat.ch/api/mcp" },
};
// Named one by one: a sign-in that names none gets only the basic ones.
const SCOPE = "openid profile project.read planner.read planner.write bots.read bots.run approvals.read approvals.decide loki.chat loki.act";

/** The name in an id token. It came straight from the issuer over TLS, for this request. */
function nameIn(idToken) {
  try {
    const c = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString());
    return String(c.name || c.preferred_username || "").slice(0, 80);
  } catch {
    return "";
  }
}

export class Account extends SignIn {
  who = "OrangeCat";
  path = "/signed-in";
  thanks = "Virgil has your account now. You can close this page.";
  at = { token: "/oauth/token", revoke: "/oauth/revoke" };
  ended = ["invalid_grant"];
  first = "orangecat";

  constructor({ issuer = ISSUER, servers = SERVERS, device = hostname(), ...rest }) {
    super({ issuer, ...rest });
    Object.assign(this, { servers, device });
  }
  resource(name = this.first) {
    return this.servers[name].url;
  }
  async ask() {
    // The computer is registered without the port: which one is free differs each time.
    const { client_id: client } = await this.post("/oauth/register", JSON.stringify({ client_name: "Virgil on Tlonix", redirect_uris: [`http://127.0.0.1${this.path}`], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), "application/json");
    const q = new URLSearchParams({ scope: SCOPE, device_name: this.device.slice(0, 60) });
    for (const s of Object.values(this.servers)) q.append("resource", s.url);
    return { client, url: `${this.issuer}/oauth/authorize`, q };
  }
  check(t) {
    return { name: nameIn(t.id_token) };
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
