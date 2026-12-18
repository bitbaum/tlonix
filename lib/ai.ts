import {
  chainFrom,
  createHealthTracker,
  createLinkCooldown,
  freeChain,
  usableChain,
  type Env,
  type Link,
} from "@bitbaum/ai-kit";

/**
 * Which models answer, by @bitbaum/ai-kit and nothing else: no vendor SDK, no
 * hand-rolled fetch to a model, no pinned model id.
 *
 * `freeChain` is the fleet's chain of FREE models (the box holds the shared
 * keys in /opt/fleet/env; loki scripts/hetzner/fleet-keys.conf). A provider
 * that bills is refused by ai-kit itself unless a deployment opts in
 * (AI_PAID_OK, with daily caps): this site does not, so a question costs
 * nothing, and when the free allowance is spent the guide rests
 * (lib/ask/prompt.ts) instead of spending money.
 *
 * TLONIX_MODEL picks where in the chain to start; it is never a pin.
 */
const ENV_PREFIX = "TLONIX";

export const aiHealth = createHealthTracker();
/** A link that refused for the day is skipped until the day turns. */
export const aiCooldown = createLinkCooldown();

export function askLinks(env: Env): Link[] {
  return chainFrom(env[`${ENV_PREFIX}_MODEL`], usableChain(freeChain(ENV_PREFIX), env));
}

export function askAvailable(env: Env): boolean {
  return askLinks(env).length > 0;
}

/** What a model call is logged under in the box's usage log (never a prompt, never an answer). */
export const AI_APP = "tlonix";
