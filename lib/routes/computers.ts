import { readPairingCode } from "@bitbaum/accountkit/pairing";
import {
  isPairingSecret,
  newPairingCode,
  newPairingSecret,
  pairingHash,
} from "@bitbaum/accountkit/pairing/server";
import type { ComputerStore } from "@/lib/computer-store";
import {
  LINK_MINUTES,
  MAX_SETUP_BYTES,
  bearerKey,
  decodeSetup,
  newComputerKey,
  newId,
  normaliseComputerName,
  normaliseReport,
} from "@/lib/computers";
import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { tooMany, type Limits } from "@/lib/limits";
import { notFound } from "@/lib/portal";
import { HOLD_MS, normaliseListening, normaliseWish } from "@/lib/wishes";

/**
 * Linked computers.
 *
 * A computer and the website never share a password. The computer shows a
 * code; its owner, signed in on any device, types the code and says yes; the
 * computer then collects a key of its own.
 *
 *   The computer, with nothing but what it was given:
 *   POST   /api/computers/link          -> {code, secret, minutes, where}
 *   POST   /api/computers/link/claim    {secret} -> {state: "waiting"} | {state: "linked", key, name, loki}
 *
 *   The computer, with its key (Authorization: Bearer tlx_...):
 *   POST   /api/computers/report        {version, update, updatedAt}
 *   GET    /api/computers/setup         -> {setups: [{id, scheme, ciphertext, createdAt}]}
 *   PUT    /api/computers/setup         {scheme, ciphertext}
 *   DELETE /api/computers/self          the computer unlinks itself
 *   POST   /api/computers/listen        {allows, answers} -> {wishes: [{id, what, value}]}
 *                                       held open until there is one, for 25 seconds at most;
 *                                       only from a computer whose owner allowed it there
 *
 *   The owner, signed in, from this site's pages:
 *   GET    /api/account/computers       -> {computers, setups}
 *   POST   /api/account/computers       {action: "link", code, name, loki}
 *                                       {action: "rename", id, name}
 *                                       {action: "remove", id}
 *                                       {action: "forget-setups"}
 *                                       {action: "ask", id, what, value} -> {wish}
 *                                       {action: "asked", wish} -> {answer}
 *
 * `loki`: the owner switched "Let Loki's agents work here" on. The computer is
 * only told so; it then asks Loki, and Loki asks the owner. This site holds no
 * key for that and cannot say yes to it.
 *
 * With the portal off each answers 404. Each takes what it depends on as an
 * argument, so its test needs no database. Nothing here logs a code, a key,
 * a name or who asked.
 */
export interface ComputerDeps {
  open: boolean;
  /** The signed-in person behind this request, or null. */
  session: (request: Request) => Promise<{ id: string } | null>;
  store: ComputerStore;
  limits: Pick<
    Limits,
    | "linkStart"
    | "linkStartGlobal"
    | "linkClaim"
    | "linkApprove"
    | "computerReport"
    | "computerSetup"
    | "computerListen"
    | "computerWish"
    | "portalWrite"
  >;
  /** An opaque key for where a request comes from, for limits only (lib/visitor.ts). */
  visitor: (request: Request) => string;
  /** The site's own address, where the owner types the code. */
  origin: string;
  now: () => Date;
  /** Sleeps until the computer's owner asks something, or for `ms` (lib/wishes.ts). */
  wait: (id: string, ms: number, signal?: AbortSignal) => Promise<void>;
  wake: (id: string) => void;
}

const invalid = (what: string) => json({ error: what }, 400);
const signInRequired = () => json({ error: "sign_in_required" }, 401);
const keyRequired = () => json({ error: "not_linked" }, 401);
const unavailable = () => json({ error: "unavailable" }, 503);

function failed(what: string, error: unknown): Response {
  const code = (error as { code?: unknown } | null)?.code;
  console.error(`[computers] ${what} failed: ${typeof code === "string" ? code : "error"}`);
  return unavailable();
}

/** A computer asks to be linked: it gets a code to show and a secret to wait with. */
export async function handleLinkStart(request: Request, deps: ComputerDeps): Promise<Response> {
  if (!deps.open) return notFound();
  const mine = deps.limits.linkStart.check(`link:${deps.visitor(request)}`);
  if (!mine.allowed) return tooMany(mine);
  const all = deps.limits.linkStartGlobal.check("link");
  if (!all.allowed) return tooMany(all);

  const code = newPairingCode();
  const secret = newPairingSecret();
  const now = deps.now();
  try {
    await deps.store.startLink(
      pairingHash(code),
      pairingHash(secret),
      new Date(now.getTime() + LINK_MINUTES * 60_000),
      now,
    );
  } catch (error) {
    return failed("starting a link", error);
  }
  return json({ code, secret, minutes: LINK_MINUTES, where: `${deps.origin}/link` });
}

/** The waiting computer asks whether its owner answered. The key is given once, here. */
export async function handleLinkClaim(request: Request, deps: ComputerDeps): Promise<Response> {
  if (!deps.open) return notFound();
  const body = (await readJson(request, 1024)) as { secret?: unknown } | null;
  const secret = body?.secret;
  if (!isPairingSecret(secret)) return invalid("invalid_secret");
  const waiting = pairingHash(secret);
  const limited = deps.limits.linkClaim.check(`claim:${waiting}`);
  if (!limited.allowed) return tooMany(limited);

  const key = newComputerKey();
  try {
    const claim = await deps.store.claimLink(waiting, newId(), pairingHash(key), deps.now());
    if (claim.state === "linked")
      return json({ state: "linked", key, name: claim.name, loki: claim.loki });
    return json({ state: claim.state }, claim.state === "gone" ? 410 : 200);
  } catch (error) {
    return failed("collecting a key", error);
  }
}

/** The computer behind this request's key, or the answer instead. */
async function computer(
  request: Request,
  deps: ComputerDeps,
): Promise<{ id: string; userId: string; response?: never } | { response: Response }> {
  if (!deps.open) return { response: notFound() };
  const key = bearerKey(request);
  if (!key) return { response: keyRequired() };
  try {
    const found = await deps.store.byKey(pairingHash(key));
    return found ?? { response: keyRequired() };
  } catch (error) {
    return { response: failed("reading a key", error) };
  }
}

export async function handleReport(request: Request, deps: ComputerDeps): Promise<Response> {
  const who = await computer(request, deps);
  if (who.response) return who.response;
  const limited = deps.limits.computerReport.check(`report:${who.id}`);
  if (!limited.allowed) return tooMany(limited);
  const report = normaliseReport(await readJson(request, 2048));
  if (!report) return invalid("invalid_report");
  try {
    await deps.store.report(who.id, report, deps.now());
  } catch (error) {
    return failed("keeping a report", error);
  }
  return json({ ok: true });
}

export async function handleSetups(request: Request, deps: ComputerDeps): Promise<Response> {
  const who = await computer(request, deps);
  if (who.response) return who.response;
  const limited = deps.limits.computerSetup.check(`setup:${who.id}`);
  if (!limited.allowed) return tooMany(limited);
  try {
    const setups = await deps.store.setups(who.userId);
    return json({
      setups: setups.map((setup) => ({
        id: setup.id,
        scheme: setup.scheme,
        ciphertext: setup.ciphertext.toString("base64"),
        createdAt: setup.createdAt,
      })),
    });
  } catch (error) {
    return failed("reading setups", error);
  }
}

export async function handleSetupSave(request: Request, deps: ComputerDeps): Promise<Response> {
  const who = await computer(request, deps);
  if (who.response) return who.response;
  const limited = deps.limits.computerSetup.check(`setup:${who.id}`);
  if (!limited.allowed) return tooMany(limited);
  // base64 is a third larger than what it carries; the rest is the two names.
  const body = (await readJson(request, Math.ceil(MAX_SETUP_BYTES / 3) * 4 + 512)) as {
    scheme?: unknown;
    ciphertext?: unknown;
  } | null;
  const bytes = decodeSetup(body?.scheme, body?.ciphertext);
  if (!bytes) return invalid("invalid_setup");
  try {
    await deps.store.saveSetup(who.userId, newId(), body?.scheme as string, bytes);
  } catch (error) {
    return failed("keeping a setup", error);
  }
  return json({ ok: true });
}

/**
 * The computer listens. Its question stays open until there is a wish or the
 * time is up, so a wish arrives within a second and nothing ever connects to
 * the computer from outside.
 */
export async function handleListen(request: Request, deps: ComputerDeps): Promise<Response> {
  const who = await computer(request, deps);
  if (who.response) return who.response;
  const limited = deps.limits.computerListen.check(`listen:${who.id}`);
  if (!limited.allowed) return tooMany(limited);
  const listening = normaliseListening(await readJson(request, 2048));
  if (!listening) return invalid("invalid_listening");
  try {
    await deps.store.listen(who.id, listening, deps.now());
    if (!listening.allows.length) return json({ wishes: [] });
    const end = deps.now().getTime() + HOLD_MS;
    for (;;) {
      const wishes = await deps.store.takeWishes(who.id, deps.now());
      const left = end - deps.now().getTime();
      if (wishes.length || left <= 0 || request.signal.aborted) return json({ wishes });
      await deps.wait(who.id, Math.min(left, 5_000), request.signal);
      if (request.signal.aborted) return json({ wishes: [] });
    }
  } catch (error) {
    return failed("listening", error);
  }
}

/** `tlonix account unlink`: the computer gives its key back. */
export async function handleSelfUnlink(request: Request, deps: ComputerDeps): Promise<Response> {
  const who = await computer(request, deps);
  if (who.response) return who.response;
  try {
    await deps.store.remove(who.userId, who.id);
  } catch (error) {
    return failed("unlinking", error);
  }
  return json({ ok: true });
}

/** What the You screen shows: the person's computers, and how many setups are kept. */
export async function handleMine(request: Request, deps: ComputerDeps): Promise<Response> {
  if (!deps.open) return notFound();
  const person = await deps.session(request).catch(() => null);
  if (!person) return signInRequired();
  try {
    const [computers, setups] = await Promise.all([
      deps.store.list(person.id),
      deps.store.countSetups(person.id),
    ]);
    return json({ computers, setups });
  } catch (error) {
    return failed("listing computers", error);
  }
}

export async function handleMineChange(request: Request, deps: ComputerDeps): Promise<Response> {
  if (!deps.open) return notFound();
  if (!fromThisSite(request)) return forbidden();
  const person = await deps.session(request).catch(() => null);
  if (!person) return signInRequired();
  const limited = deps.limits.portalWrite.check(`portal:${person.id}`);
  if (!limited.allowed) return tooMany(limited);

  const body = (await readJson(request, 1024)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return invalid("invalid_request");
  try {
    switch (body.action) {
      case "link": {
        // Counted before the code is looked at: ten tries in ten minutes, right or wrong.
        const tries = deps.limits.linkApprove.check(`approve:${person.id}`);
        if (!tries.allowed) return tooMany(tries);
        const code = readPairingCode(body.code);
        const name = normaliseComputerName(body.name);
        if (!code) return invalid("invalid_code");
        if (!name) return invalid("invalid_name");
        const answer = await deps.store.approveLink(
          pairingHash(code),
          person.id,
          name,
          body.loki === true,
          deps.now(),
        );
        if (answer === "full") return json({ error: "too_many_computers" }, 409);
        if (answer === "unknown") return json({ error: "unknown_code" }, 404);
        return json({ ok: true, name });
      }
      case "rename": {
        const name = normaliseComputerName(body.name);
        if (typeof body.id !== "string" || !name) return invalid("invalid_name");
        const done = await deps.store.rename(person.id, body.id, name);
        return done ? json({ ok: true, name }) : json({ error: "unknown_computer" }, 404);
      }
      case "remove": {
        if (typeof body.id !== "string") return invalid("invalid_request");
        const done = await deps.store.remove(person.id, body.id);
        return done ? json({ ok: true }) : json({ error: "unknown_computer" }, 404);
      }
      case "ask": {
        const often = deps.limits.computerWish.check(`wish:${person.id}`);
        if (!often.allowed) return tooMany(often);
        const wish = normaliseWish(body.what, body.value);
        if (typeof body.id !== "string" || !wish) return invalid("invalid_wish");
        const id = newId();
        const asked = await deps.store.askWish(person.id, body.id, { id, ...wish }, deps.now());
        if (asked === "unknown") return json({ error: "unknown_computer" }, 404);
        if (asked !== "asked") return json({ error: asked }, 409);
        deps.wake(body.id);
        return json({ ok: true, wish: id });
      }
      case "asked": {
        if (typeof body.wish !== "string") return invalid("invalid_wish");
        const answer = await deps.store.wishAnswer(person.id, body.wish);
        return answer === "unknown" ? json({ error: "unknown_wish" }, 404) : json({ answer });
      }
      case "forget-setups":
        await deps.store.forgetSetups(person.id);
        return json({ ok: true });
      default:
        return invalid("invalid_request");
    }
  } catch (error) {
    return failed("changing computers", error);
  }
}
