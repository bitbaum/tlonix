import { createHmac, randomBytes } from "node:crypto";
import { clientIp } from "@bitbaum/limitkit";

/**
 * Who is asking, for rate limits only.
 *
 * The limits need to tell one visitor from the next, and the only thing a
 * request carries for that is its network address. It is never stored and
 * never logged: what the limiter keeps, in memory, is a keyed hash of it, and
 * the key is made when the process starts and dies with it. So a count cannot
 * be turned back into an address, and nothing survives a restart.
 */
const SALT = randomBytes(32);

export function visitorKey(request: Request): string {
  // Caddy is the one proxy in front (loki lib.sh caddy_vhost): the last
  // forwarded hop is the one it wrote. limitkit reads exactly that.
  const address = clientIp(request.headers);
  return createHmac("sha256", SALT).update(address).digest("base64url").slice(0, 22);
}

/** The same, for a value that is not an address (a mailbox being written to). */
export function opaqueKey(value: string): string {
  return createHmac("sha256", SALT).update(value).digest("base64url").slice(0, 22);
}
