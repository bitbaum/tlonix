import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { tooMany, type Limits } from "@/lib/limits";
import { notFound } from "@/lib/portal";
import type { PortalStore } from "@/lib/portal-store";
import {
  MAX_SAVED,
  avatarFor,
  isWorkId,
  normaliseInitial,
  normaliseLanguages,
  normaliseMachinePrefs,
  normaliseName,
} from "@/lib/profile";

/**
 * The portal's own routes. Accounts themselves (sign-in, passkeys, sign-out,
 * deleting the account) are accountkit's, under /api/auth; these are the few
 * things Tlonix keeps beside them.
 *
 *   GET  /api/account/summary   who is signed in, for the site's header
 *   POST /api/account/profile   {name, avatarInitial, languages}
 *   GET  /api/library/saved     {saved: [{workId, savedAt}]}
 *   POST /api/library/saved     {workId, saved}
 *
 * With the portal off each answers 404, as if it did not exist. Each takes
 * what it depends on as an argument, so its test needs no database and no
 * account system. Nothing here logs who asked or what they wrote.
 */
export interface PortalUser {
  id: string;
  name: string;
  /** Their own picture, kept with the account (accountkit). */
  image?: string | null;
}

export interface PortalDeps {
  /** portalOpen(): the switch is on and everything it needs is there. */
  open: boolean;
  /** The signed-in person behind this request, or null. */
  session: (request: Request) => Promise<PortalUser | null>;
  /** Writes the display name through accountkit (users.name, what the menu shows). */
  setName: (request: Request, name: string) => Promise<boolean>;
  store: PortalStore;
  limits: Pick<Limits, "portalWrite">;
  /** Is this a work the Library lists. */
  knownWork: (workId: string) => boolean;
}

const SIGN_IN = "/sign-in";

const signInRequired = () => json({ error: "sign_in_required" }, 401);
const unavailable = () => json({ error: "unavailable" }, 503);

function logFailure(what: string, error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  console.error(`[portal] ${what} failed: ${typeof code === "string" ? code : "error"}`);
}

/**
 * The header's question: is anybody signed in here? The shape is what
 * accountkit's `fetchAccountSummary` expects. A signed-out visitor carries no
 * cookie and is told only where signing in is; nothing is set or stored.
 */
export async function handleSummary(request: Request, deps: PortalDeps): Promise<Response> {
  if (!deps.open) return notFound();
  let person: PortalUser | null;
  try {
    person = await deps.session(request);
  } catch (error) {
    logFailure("reading the session", error);
    person = null;
  }
  if (!person) return json({ signedIn: false, links: { signIn: SIGN_IN } });
  let initial: string | null = null;
  try {
    initial = (await deps.store.profile(person.id)).avatarInitial;
  } catch (error) {
    logFailure("reading the profile", error);
  }
  return json({
    signedIn: true,
    user: { name: person.name || null, handle: null, image: person.image || avatarFor(initial) },
    links: { signIn: SIGN_IN, me: "/me", library: "/me#library" },
  });
}

/** Signed in, from this site's own pages, and within the write limit: the person, or the answer instead. */
async function writer(
  request: Request,
  deps: PortalDeps,
): Promise<{ person: PortalUser; response?: never } | { person?: never; response: Response }> {
  if (!deps.open) return { response: notFound() };
  if (!fromThisSite(request)) return { response: forbidden() };
  const person = await deps.session(request).catch(() => null);
  if (!person) return { response: signInRequired() };
  const limited = deps.limits.portalWrite.check(`portal:${person.id}`);
  if (!limited.allowed) return { response: tooMany(limited) };
  return { person };
}

export async function handleProfile(request: Request, deps: PortalDeps): Promise<Response> {
  const who = await writer(request, deps);
  if (who.response) return who.response;
  const body = (await readJson(request, 4_096)) as {
    name?: unknown;
    avatarInitial?: unknown;
    languages?: unknown;
    preferences?: unknown;
  } | null;
  if (!body || typeof body !== "object") return json({ error: "bad_request" }, 400);

  const hasName = "name" in body;
  const hasInitial = "avatarInitial" in body;
  const hasLanguages = "languages" in body;
  const hasPreferences = "preferences" in body;

  const name = hasName ? normaliseName(body.name ?? "") : who.person.name;
  if (name === null) return json({ error: "invalid_name" }, 400);
  const nextInitial = hasInitial ? normaliseInitial(body.avatarInitial ?? null) : undefined;
  if (hasInitial && nextInitial === undefined) return json({ error: "invalid_initial" }, 400);
  const nextLanguages = hasLanguages ? normaliseLanguages(body.languages ?? []) : null;
  if (hasLanguages && nextLanguages === null) return json({ error: "invalid_languages" }, 400);
  const nextPrefs = hasPreferences ? normaliseMachinePrefs(body.preferences) : null;
  if (hasPreferences && nextPrefs === null) return json({ error: "invalid_preferences" }, 400);

  let avatarInitial: string | null;
  let languages: string[];
  let preferences;
  try {
    const existing = await deps.store.profile(who.person.id);
    avatarInitial = hasInitial ? (nextInitial ?? null) : existing.avatarInitial;
    languages = hasLanguages ? (nextLanguages ?? []) : existing.languages;
    preferences = hasPreferences ? nextPrefs! : existing.preferences;
    if (hasName && name !== who.person.name && !(await deps.setName(request, name))) {
      return unavailable();
    }
    await deps.store.saveProfile(who.person.id, { avatarInitial, languages, preferences });
  } catch (error) {
    logFailure("saving the profile", error);
    return unavailable();
  }
  console.info("[portal] profile saved");
  return json({ ok: true, profile: { name, avatarInitial, languages, preferences } });
}

export async function handleSavedList(request: Request, deps: PortalDeps): Promise<Response> {
  if (!deps.open) return notFound();
  const person = await deps.session(request).catch(() => null);
  if (!person) return signInRequired();
  try {
    return json({ saved: await deps.store.saved(person.id) });
  } catch (error) {
    logFailure("reading saved works", error);
    return unavailable();
  }
}

export async function handleSavedWrite(request: Request, deps: PortalDeps): Promise<Response> {
  const who = await writer(request, deps);
  if (who.response) return who.response;
  const body = (await readJson(request, 512)) as { workId?: unknown; saved?: unknown } | null;
  if (!body || typeof body !== "object" || typeof body.saved !== "boolean") {
    return json({ error: "bad_request" }, 400);
  }
  if (!isWorkId(body.workId) || !deps.knownWork(body.workId)) {
    return json({ error: "unknown_work" }, 400);
  }
  try {
    if (body.saved && (await deps.store.countSaved(who.person.id)) >= MAX_SAVED) {
      return json({ error: "library_full" }, 409);
    }
    await deps.store.setSaved(who.person.id, body.workId, body.saved);
  } catch (error) {
    logFailure("saving a work", error);
    return unavailable();
  }
  return json({ ok: true, workId: body.workId, saved: body.saved });
}
