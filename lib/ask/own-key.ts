import { openSecret, sealSecret } from "@bitbaum/ai-kit/seal";
import { byokVendor } from "@bitbaum/ai-kit/byok";

/**
 * A visitor's own key to a model company, kept without an account and without
 * a database: sealed by this server into a cookie of their browser that no
 * script can read (HttpOnly) and that no other site's request carries
 * (SameSite=Strict). The browser holds what it cannot open, the server can open
 * what it does not hold. It used to lie open in localStorage, where any script
 * on the page could have read it.
 */
type Env = Record<string, string | undefined>;

const OWN = "__Host-tlonix-own";
/** Between leaving for OpenRouter and coming back: ten minutes. */
const WAIT = "__Host-tlonix-connect";
const DAYS_90 = 90 * 24 * 3600;

export interface OwnKey {
  vendor: string;
  key: string;
}

const secretOf = (env: Env): string | null => {
  const secret = env.BETTER_AUTH_SECRET?.trim() ?? "";
  return secret.length >= 32 ? secret : null;
};
/** Without a secret of its own a deployment keeps no key and offers no sign-in. */
export const canKeepKeys = (env: Env): boolean => secretOf(env) !== null;

function read(request: Request, name: string, env: Env): Record<string, unknown> | null {
  const secret = secretOf(env);
  if (!secret) return null;
  for (const part of (request.headers.get("cookie") ?? "").split(/;\s*/)) {
    if (!part.startsWith(`${name}=`)) continue;
    try {
      const held: unknown = JSON.parse(openSecret(part.slice(name.length + 1), secret, name));
      return held && typeof held === "object" ? (held as Record<string, unknown>) : null;
    } catch {
      return null; // not ours, changed, or sealed with an earlier secret
    }
  }
  return null;
}

function write(name: string, value: object, maxAge: number, sameSite: string, env: Env): string {
  const secret = secretOf(env);
  if (!secret) throw new Error("no secret to seal a key with");
  const sealed = sealSecret(JSON.stringify(value), secret, name);
  return `${name}=${sealed}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`;
}
const clear = (name: string, sameSite: string) =>
  `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=${sameSite}`;

export function readOwnKey(request: Request, env: Env): OwnKey | null {
  const held = read(request, OWN, env);
  if (typeof held?.vendor !== "string" || typeof held.key !== "string") return null;
  return byokVendor(held.vendor) ? { vendor: held.vendor, key: held.key } : null;
}
export const ownKeyCookie = (own: OwnKey, env: Env): string =>
  write(OWN, { vendor: own.vendor, key: own.key }, DAYS_90, "Strict", env);
export const forgetOwnKey = (): string => clear(OWN, "Strict");

export interface Waiting {
  verifier: string;
  state: string;
}
/** Lax: the way back from OpenRouter is a navigation from another site, and must find it. */
export const waitingCookie = (waiting: Waiting, env: Env): string =>
  write(WAIT, waiting, 600, "Lax", env);
export function readWaiting(request: Request, env: Env): Waiting | null {
  const held = read(request, WAIT, env);
  return typeof held?.verifier === "string" && typeof held.state === "string"
    ? { verifier: held.verifier, state: held.state }
    : null;
}
export const forgetWaiting = (): string => clear(WAIT, "Lax");
