import { speechConfigured } from "@bitbaum/ai-kit";
import { askAvailable } from "@/lib/ai";
import { isDatabaseConfigured } from "@/lib/db/client";
import { json } from "@/lib/http";
import { mailConfigured } from "@/lib/mail";
import { portalState, type PortalState } from "@/lib/portal";
import { buildCommit, builtAt } from "@/lib/release";
import { probeSignups, type DbState } from "@/lib/signup-store";

/**
 * GET /api/health — the one thing to curl after a deploy.
 *
 * 200 whenever the process serves, with the commit it was built from: the
 * website needs nothing else to work. The rest says which of the server's own
 * features are switched on, in booleans and states only: never a key, a host
 * or a connection string.
 */
export interface Health {
  ok: true;
  app: "tlonix";
  commit: string | null;
  builtAt: string | null;
  /** Can the app read its own sign-ups table. */
  db: DbState;
  /** POST /api/signup stores addresses. */
  signup: boolean;
  /** Confirmation mail can be sent (without it sign-ups are stored unconfirmed). */
  mail: boolean;
  /** A model can answer in /api/ask (without one the guide rests and links the pages). */
  ask: boolean;
  /** The microphone's server leg (/api/transcribe). */
  voice: boolean;
  /**
   * Accounts and profiles (lib/portal.ts): "off" until the owner sets
   * TLONIX_PORTAL, "unconfigured" when it is set but a secret, the database or
   * mail is missing (closed, as if off), "on" when open.
   */
  portal: PortalState;
}

export interface HealthDeps {
  env: Record<string, string | undefined>;
  probe: () => Promise<DbState>;
}

export function defaultHealthDeps(): HealthDeps {
  return { env: process.env, probe: () => probeSignups(isDatabaseConfigured()) };
}

export async function handleHealth(deps: HealthDeps): Promise<Response> {
  const db = await deps.probe();
  const health: Health = {
    ok: true,
    app: "tlonix",
    commit: buildCommit(),
    builtAt: builtAt(),
    db,
    signup: db === "up",
    mail: mailConfigured(deps.env),
    ask: askAvailable(deps.env),
    voice: speechConfigured(deps.env),
    portal: portalState(deps.env),
  };
  return json(health);
}
