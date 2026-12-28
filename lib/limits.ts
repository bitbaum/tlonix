import {
  fixedWindow,
  slidingWindow,
  toHeaders,
  type Limiter,
  type LimitResult,
} from "@bitbaum/limitkit";

/**
 * Every limit this site applies, in one place. limitkit decides; these are the
 * numbers. Counts live in this process's memory (bounded, see limitkit's
 * MemoryStore) under keys that cannot be turned back into a visitor
 * (lib/visitor.ts). A restart forgets them, which is fine for what they are:
 * a brake on scripts and on cost, not a ledger.
 *
 * "Per visitor" windows slide. "Global" windows are fixed days in UTC, the
 * day the model vendors' free allowances are counted in.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Env = Record<string, string | undefined>;

/** A whole number from the environment, or the default. Never below zero. */
export function envLimit(name: string, fallback: number, env: Env = process.env): number {
  const raw = env[name]?.trim();
  if (!raw || !/^\d{1,7}$/.test(raw)) return fallback;
  return Number(raw);
}

export const ASK_DAILY_LIMIT = 120;
export const ASK_DAILY_PER_VISITOR = 20;

export interface Limits {
  signup: Limiter;
  signupGlobal: Limiter;
  /** Confirmation mails: the shared mail account allows 100 a day for every product. */
  mailGlobal: Limiter;
  /** One mail to one address in ten minutes, however many times the form is sent. */
  mailPerAddress: Limiter;
  /** And three in a day: the form cannot be used to pester somebody. */
  mailPerAddressDaily: Limiter;
  confirm: Limiter;
  askBurst: Limiter;
  askDaily: Limiter;
  /** Model answers a day, for everybody together: the cap on cost. */
  askGlobal: Limiter;
  /** Connecting, checking or changing a key of one's own. */
  ownKey: Limiter;
  transcribeBurst: Limiter;
  transcribeDaily: Limiter;
  transcribeGlobal: Limiter;
  /** Portal writes (profile, a saved work) by one signed-in person. */
  portalWrite: Limiter;
  /** A computer asking to be linked, by where it asks from; and all of them together. */
  linkStart: Limiter;
  linkStartGlobal: Limiter;
  /** A waiting computer asking whether it was answered (it asks every few seconds). */
  linkClaim: Limiter;
  /** Codes one person may try: what keeps a code from being guessed. */
  linkApprove: Limiter;
  /** What one linked computer may send: it reports hourly and keeps a setup now and then. */
  computerReport: Limiter;
  computerSetup: Limiter;
  /** A listening computer asks again every 25 seconds, and at once after a wish. */
  computerListen: Limiter;
  /** What a person may ask of their computers. */
  computerWish: Limiter;
}

export function createLimits(env: Env = process.env): Limits {
  return {
    signup: slidingWindow({ limit: 5, windowMs: HOUR }),
    signupGlobal: fixedWindow({ limit: 500, windowMs: DAY }),
    mailGlobal: fixedWindow({ limit: envLimit("SIGNUP_DAILY_MAILS", 40, env), windowMs: DAY }),
    mailPerAddress: slidingWindow({ limit: 1, windowMs: 10 * MINUTE }),
    mailPerAddressDaily: slidingWindow({ limit: 3, windowMs: DAY }),
    confirm: slidingWindow({ limit: 30, windowMs: HOUR }),
    askBurst: slidingWindow({ limit: 5, windowMs: MINUTE }),
    askDaily: slidingWindow({
      limit: envLimit("ASK_DAILY_PER_VISITOR", ASK_DAILY_PER_VISITOR, env),
      windowMs: DAY,
    }),
    askGlobal: fixedWindow({
      limit: envLimit("ASK_DAILY_LIMIT", ASK_DAILY_LIMIT, env),
      windowMs: DAY,
    }),
    ownKey: slidingWindow({ limit: 40, windowMs: 10 * MINUTE }),
    transcribeBurst: slidingWindow({ limit: 6, windowMs: MINUTE }),
    transcribeDaily: slidingWindow({ limit: 40, windowMs: DAY }),
    transcribeGlobal: fixedWindow({ limit: 300, windowMs: DAY }),
    portalWrite: slidingWindow({ limit: 60, windowMs: MINUTE }),
    linkStart: slidingWindow({ limit: 10, windowMs: HOUR }),
    linkStartGlobal: fixedWindow({ limit: 2000, windowMs: DAY }),
    linkClaim: slidingWindow({ limit: 300, windowMs: 10 * MINUTE }),
    linkApprove: slidingWindow({ limit: 10, windowMs: 10 * MINUTE }),
    computerReport: slidingWindow({ limit: 30, windowMs: HOUR }),
    computerSetup: slidingWindow({ limit: 40, windowMs: DAY }),
    computerListen: slidingWindow({ limit: 60, windowMs: 5 * MINUTE }),
    computerWish: slidingWindow({ limit: 40, windowMs: 5 * MINUTE }),
  };
}

export const limits: Limits = createLimits();

export function tooMany(result: LimitResult): Response {
  return Response.json(
    { error: "rate_limited", retryAfterSeconds: result.retryAfterSeconds },
    { status: 429, headers: { ...toHeaders(result), "Cache-Control": "no-store" } },
  );
}
