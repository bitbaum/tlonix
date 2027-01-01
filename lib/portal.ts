import { orangecatOidc, signInMethods, type SignInMethods } from "@bitbaum/accountkit/auth";
import { authStatusFor } from "@bitbaum/accountkit/auth/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { mailConfigured } from "@/lib/mail";

/**
 * The portal: accounts, a profile at /me and "My library". One switch on the
 * box, and it fails closed.
 *
 *   TLONIX_PORTAL=on        the owner's switch; anything else is off
 *   BETTER_AUTH_SECRET      32+ characters, the key sessions are signed with
 *   DATABASE_URL            the same Postgres as sign-ups
 *   RESEND_API_KEY          so a first sign-in link can arrive
 *   TLONIX_ORANGECAT=on     and ORANGECAT_OAUTH_CLIENT_ID/_SECRET: the
 *                           OrangeCat button (off until tlonix has its own client)
 *   SIGNIN_CLIENT_ID=tlonix and SIGNIN_ISSUER, SIGNIN_CLIENT_SECRET: Google and
 *                           GitHub, through the shared sign-in (bitbaum/heteronymous)
 *
 * "off": every portal address answers 404 and the site shows nothing.
 * "unconfigured": the switch is on but something it needs is missing; the
 * same as off to a visitor, and /api/health says so. "on": open.
 * The website and /api/health never depend on any of it.
 */
type Env = Record<string, string | undefined>;

export type PortalState = "off" | "unconfigured" | "on";

const on = (value: string | undefined) => /^(1|true|on|yes)$/i.test(value?.trim() ?? "");

/**
 * The environment accounts see. Sign-in providers are allow-listed here, not
 * inherited: the fleet's shared environment can carry another app's OIDC
 * client, and its button must not appear on Tlonix. OrangeCat passes only
 * behind TLONIX_ORANGECAT; the shared sign-in (Google, GitHub) only with the
 * client that was made for Tlonix.
 */
export function authEnv(env: Env = process.env): NodeJS.ProcessEnv {
  const out: Env = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith("SIGNIN_") && env.SIGNIN_CLIENT_ID?.trim() !== "tlonix") continue;
    // One session key, Tlonix's own: never a next-auth AUTH_SECRET from elsewhere.
    if (key === "AUTH_SECRET") continue;
    if (key.startsWith("ORANGECAT_OAUTH_") && !on(env.TLONIX_ORANGECAT)) continue;
    out[key] = value;
  }
  return out as NodeJS.ProcessEnv;
}

/**
 * The ways in this deployment offers: passkey, link, OrangeCat. Never a
 * password (`passwords: false`, the same value lib/auth.ts gives the server).
 */
export function portalMethods(env: Env = process.env): SignInMethods {
  const scoped = authEnv(env);
  return signInMethods(scoped, mailConfigured(scoped), { passwords: false });
}

export function portalState(env: Env = process.env): PortalState {
  if (!on(env.TLONIX_PORTAL)) return "off";
  const scoped = authEnv(env);
  // The key is required in every environment, not only in production as
  // accountkit asks: an open portal signed with a development key is not one.
  if ((scoped.BETTER_AUTH_SECRET?.trim().length ?? 0) < 32) return "unconfigured";
  if (!authStatusFor(isDatabaseConfigured(scoped), scoped).ready) return "unconfigured";
  // Without passwords, a first sign-in needs a link (mail) or OrangeCat.
  const firstWayIn = mailConfigured(scoped) || orangecatOidc(scoped) !== null;
  return firstWayIn ? "on" : "unconfigured";
}

export const portalOpen = (env: Env = process.env): boolean => portalState(env) === "on";

/** The answer every portal address gives while the portal is not open. */
export const notFound = (): Response =>
  Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
