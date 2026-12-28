import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { byokKeyHint, byokVendor } from "@bitbaum/ai-kit/byok";
import { probeByokKey } from "@bitbaum/ai-kit/byok-probe";
import { z } from "zod";
import {
  canKeepKeys,
  forgetOwnKey,
  forgetWaiting,
  ownKeyCookie,
  readOwnKey,
  readWaiting,
  waitingCookie,
} from "@/lib/ask/own-key";
import { strongModels } from "@/lib/ask/strong";
import { forbidden, fromThisSite, json, publicOrigin, readJson } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { SITE } from "@/lib/site";
import { visitorKey } from "@/lib/visitor";

/**
 * A visitor's own way to stronger models, without an account here: one yes at
 * OpenRouter, which serves the models of every company (its sign-in for apps:
 * openrouter.ai/docs/guides/overview/auth/oauth, read on 2026-12-28), or a key
 * they paste. What they use is on their own bill. How the key is kept:
 * lib/ask/own-key.ts.
 */
export interface OwnDeps {
  env: Record<string, string | undefined>;
  limits: Limits;
  fetch: typeof fetch;
  probe: typeof probeByokKey;
  strong: typeof strongModels;
}
export const defaultOwnDeps = (): OwnDeps => ({
  env: process.env,
  limits: defaultLimits,
  fetch,
  probe: probeByokKey,
  strong: strongModels,
});

const OPENROUTER = "https://openrouter.ai";
/** Filled in on OpenRouter's page, where the person can change both. */
const LIMIT_DOLLARS = "5";
const EXPIRES = "90-days";

function go(url: string, cookies: string[]): Response {
  const headers = new Headers({ Location: url, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/** GET /api/ask/openrouter: to OpenRouter's page, which asks for the yes. */
export function handleConnect(request: Request, deps: OwnDeps): Response {
  const allowed = deps.limits.ownKey.check(`own:${visitorKey(request)}`);
  if (!allowed.allowed) return tooMany(allowed);
  const home = publicOrigin(deps.env);
  if (!canKeepKeys(deps.env)) return go(`${home}/ai?connected=no`, []);
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const query = new URLSearchParams({
    callback_url: `${home}/api/ask/openrouter/back`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    key_label: `${SITE.guide} on ${new URL(home).host}`,
    limit: LIMIT_DOLLARS,
    expiration: EXPIRES,
  });
  return go(`${OPENROUTER}/auth?${query}`, [waitingCookie({ verifier, state }, deps.env)]);
}

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** GET /api/ask/openrouter/back: the person said yes (or no) and is sent here. */
export async function handleConnected(request: Request, deps: OwnDeps): Promise<Response> {
  const home = publicOrigin(deps.env);
  const no = () => go(`${home}/ai?connected=no`, [forgetWaiting()]);
  const allowed = deps.limits.ownKey.check(`own:${visitorKey(request)}`);
  if (!allowed.allowed) return tooMany(allowed);
  const given = new URL(request.url).searchParams;
  const code = given.get("code") ?? "";
  const waiting = readWaiting(request, deps.env);
  // The state says that this browser asked: nobody can hand it a key of theirs.
  if (!waiting || !code || code.length > 500 || !same(given.get("state") ?? "", waiting.state))
    return no();
  try {
    const res = await deps.fetch(`${OPENROUTER}/api/v1/auth/keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        code_verifier: waiting.verifier,
        code_challenge_method: "S256",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const key = res.ok ? ((await res.json()) as { key?: unknown }).key : null;
    if (typeof key !== "string" || !key || key.length > 400) return no();
    return go(`${home}/ai?connected=yes`, [
      ownKeyCookie({ vendor: "openrouter", key }, deps.env),
      forgetWaiting(),
    ]);
  } catch {
    return no();
  }
}

/** What a kept key can use, best first; OpenRouter's hundreds start with the strong ones. */
async function reach(vendor: string, key: string, deps: OwnDeps) {
  const found = await deps.probe(vendor, key);
  let { models, suggested } = found;
  if (found.ok && vendor === "openrouter") {
    const strong = await deps.strong();
    const first = strong.map((m) => m.id);
    models = [...first, ...models.filter((id) => !first.includes(id))];
    suggested = strong.find((m) => m.value)?.id ?? suggested;
  }
  return {
    ok: found.ok,
    models,
    suggested,
    message: found.message,
    reachable: found.status !== null,
  };
}

/** GET /api/ask/own: whose key this browser holds. Never the key. */
export function handleOwn(request: Request, deps: OwnDeps): Response {
  const own = readOwnKey(request, deps.env);
  if (!own) return json({ connected: false, canConnect: canKeepKeys(deps.env) });
  return json({
    connected: true,
    canConnect: true,
    vendor: own.vendor,
    hint: byokKeyHint(own.key),
    // The page where its owner changes the limit or ends the key; it opens for nobody else.
    ...(own.vendor === "openrouter"
      ? { manage: `${OPENROUTER}/keys/${createHash("sha256").update(own.key).digest("hex")}` }
      : {}),
  });
}

const Check = z.object({
  vendor: z.string().trim().min(1).max(40),
  /** Absent: the key this browser already keeps. */
  key: z.string().trim().min(1).max(400).optional(),
  /** Keep it, when it works. */
  keep: z.boolean().optional(),
});

/** POST /api/ask/check: does this key work, which models does it reach, and (`keep`) keep it. */
export async function handleCheck(request: Request, deps: OwnDeps): Promise<Response> {
  if (!fromThisSite(request, deps.env)) return forbidden();
  const allowed = deps.limits.ownKey.check(`own:${visitorKey(request)}`);
  if (!allowed.allowed) return tooMany(allowed);
  const parsed = Check.safeParse(await readJson(request, 8_192));
  const vendor = parsed.success ? byokVendor(parsed.data.vendor) : null;
  if (!parsed.success || !vendor) return json({ ok: false, message: "Choose a company." }, 400);
  const kept = readOwnKey(request, deps.env);
  const key = parsed.data.key ?? (kept?.vendor === vendor.id ? kept.key : null);
  if (!key) return json({ ok: false, reachable: true, message: `No key for ${vendor.label} yet.` });
  const result = await reach(vendor.id, key, deps);
  const keep = parsed.data.keep === true && result.ok && canKeepKeys(deps.env);
  return json(
    { ...result, kept: keep },
    200,
    keep ? { "Set-Cookie": ownKeyCookie({ vendor: vendor.id, key }, deps.env) } : {},
  );
}

/** DELETE /api/ask/own: this browser forgets the key. */
export function handleForget(request: Request, deps: OwnDeps): Response {
  if (!fromThisSite(request, deps.env)) return forbidden();
  return json({ connected: false }, 200, { "Set-Cookie": forgetOwnKey() });
}
