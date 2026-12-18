import { isDatabaseConfigured } from "@/lib/db/client";
import { forbidden, fromThisSite, json, publicOrigin, readJson } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { mailConfigured, sendConfirmation, type SendConfirmation } from "@/lib/mail";
import {
  isToken,
  newToken,
  normaliseEmail,
  normaliseMachine,
  type SignupStore,
} from "@/lib/signup";
import { postgresSignupStore } from "@/lib/signup-store";
import { opaqueKey, visitorKey } from "@/lib/visitor";

/**
 * The sign-up routes. Each takes what it depends on as an argument, so a test
 * can run it against a store in memory and a mailer that sends nothing.
 *
 *   POST /api/signup               {email, machine?} -> {ok, status}
 *   POST /api/signup/confirm       token             -> confirmed
 *   POST /api/signup/unsubscribe   token             -> row deleted
 *
 * Nothing here logs an address, a token or what somebody typed.
 */
export interface SignupDeps {
  /** null: this deployment has no database, so sign-up is off. */
  store: SignupStore | null;
  limits: Limits;
  mailOn: boolean;
  send: SendConfirmation;
  origin: string;
  /** Runs work after the answer has gone (the mail), so the answer is as fast for a new address as for a known one. */
  defer: (work: () => Promise<void>) => void;
}

export function defaultSignupDeps(): SignupDeps {
  return {
    store: isDatabaseConfigured() ? postgresSignupStore() : null,
    limits: defaultLimits,
    mailOn: mailConfigured(),
    send: sendConfirmation,
    origin: publicOrigin(),
    defer: (work) =>
      void work().catch(() => console.error("[signup] confirmation not sent: error")),
  };
}

const unavailable = () => json({ error: "unavailable" }, 503);

function logFailure(what: string, error: unknown) {
  // A database error's message can carry the row; its code cannot.
  const code = (error as { code?: unknown } | null)?.code;
  console.error(`[signup] ${what} failed: ${typeof code === "string" ? code : "error"}`);
}

/**
 * The answer is the same whether the address is new, waiting or confirmed:
 * `pending` ("look in your inbox") when this deployment sends mail, `stored`
 * when it cannot yet. Saying "you were already on the list" would let anybody
 * ask whether somebody else is; the mail says it instead, to the one person
 * who can read it, and carries the link that removes them.
 */
export async function handleSignup(request: Request, deps: SignupDeps): Promise<Response> {
  if (!fromThisSite(request)) return forbidden();
  const visitor = visitorKey(request);
  const limited = deps.limits.signup.check(`signup:${visitor}`);
  if (!limited.allowed) return tooMany(limited);

  const body = (await readJson(request, 2_048)) as { email?: unknown; machine?: unknown } | null;
  if (!body || typeof body !== "object") return json({ error: "bad_request" }, 400);
  const email = normaliseEmail(body.email);
  if (!email) return json({ error: "invalid_email" }, 400);
  const machine = normaliseMachine(body.machine);
  if (machine === undefined) return json({ error: "invalid_machine" }, 400);

  if (!deps.store) return unavailable();
  const everyone = deps.limits.signupGlobal.check("signup:all");
  if (!everyone.allowed) return tooMany(everyone);

  let row: { token: string; confirmed: boolean };
  try {
    row = await deps.store.upsert({ email, machine, token: newToken() });
  } catch (error) {
    logFailure("storing", error);
    return unavailable();
  }

  if (!deps.mailOn) {
    console.info("[signup] stored (mail is off: unconfirmed)");
    return json({ ok: true, status: "stored" });
  }
  const mailbox = `mail:${opaqueKey(email)}`;
  if (
    deps.limits.mailPerAddress.check(mailbox).allowed &&
    deps.limits.mailPerAddressDaily.check(mailbox).allowed &&
    deps.limits.mailGlobal.check("mail:all").allowed
  ) {
    const kind = row.confirmed ? "listed" : "confirm";
    deps.defer(async () => {
      const result = await deps.send(email, row.token, deps.origin, kind);
      if (result.sent) console.info("[signup] confirmation sent");
      else console.error(`[signup] confirmation not sent: ${result.status ?? "no status"}`);
    });
  }
  console.info("[signup] accepted");
  return json({ ok: true, status: "pending" });
}

/** The token from a form post, a JSON body or the query string. */
async function tokenFrom(request: Request): Promise<{ token: string | null; oneClick: boolean }> {
  const url = new URL(request.url);
  let token: unknown = url.searchParams.get("token");
  let oneClick = false;
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body = (await readJson(request, 1_024)) as { token?: unknown } | null;
      token = body?.token ?? token;
    } else if (type.includes("form")) {
      const form = await request.formData();
      token = form.get("token") ?? token;
      // RFC 8058: a mail client's own unsubscribe button posts exactly this.
      oneClick = form.get("List-Unsubscribe") === "One-Click";
    }
  } catch {
    // An unreadable body leaves whatever the query string said.
  }
  return { token: isToken(token) ? token : null, oneClick };
}

const wantsJson = (request: Request) =>
  (request.headers.get("accept") ?? "").includes("application/json");

const seeOther = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

export async function handleConfirm(request: Request, deps: SignupDeps): Promise<Response> {
  const limited = deps.limits.confirm.check(`confirm:${visitorKey(request)}`);
  if (!limited.allowed) return tooMany(limited);
  const { token } = await tokenFrom(request);
  let confirmed = false;
  if (token && deps.store) {
    try {
      confirmed = await deps.store.confirm(token);
    } catch (error) {
      logFailure("confirming", error);
      return wantsJson(request) ? unavailable() : seeOther("/signup/confirm?done=later");
    }
  }
  if (confirmed) console.info("[signup] confirmed");
  if (wantsJson(request)) {
    return json(
      { ok: confirmed, status: confirmed ? "confirmed" : "unknown" },
      confirmed ? 200 : 404,
    );
  }
  return seeOther(`/signup/confirm?done=${confirmed ? "yes" : "no"}`);
}

/**
 * Deletes the row. The answer does not say whether there was one: asking twice
 * is as good as asking once, and a guessed token learns nothing.
 */
export async function handleUnsubscribe(request: Request, deps: SignupDeps): Promise<Response> {
  const limited = deps.limits.confirm.check(`confirm:${visitorKey(request)}`);
  if (!limited.allowed) return tooMany(limited);
  const { token, oneClick } = await tokenFrom(request);
  if (token && deps.store) {
    try {
      if (await deps.store.remove(token)) console.info("[signup] removed");
    } catch (error) {
      logFailure("removing", error);
      return oneClick || wantsJson(request)
        ? unavailable()
        : seeOther("/signup/unsubscribe?done=later");
    }
  }
  if (oneClick || wantsJson(request)) return json({ ok: true, status: "removed" });
  return seeOther("/signup/unsubscribe?done=yes");
}

/** A mail client that opens the one-click address instead of posting to it lands on the page. */
export function unsubscribePage(request: Request): Response {
  const token = new URL(request.url).searchParams.get("token");
  return seeOther(
    isToken(token)
      ? `/signup/unsubscribe?token=${encodeURIComponent(token)}`
      : "/signup/unsubscribe",
  );
}
