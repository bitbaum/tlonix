import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Linked computers: what a code, a key, a name and a report may be, checked
 * in one place for the routes, the store and the pages.
 */

/** Letters and digits that cannot be mistaken for each other when read off a screen. */
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;
/** How long a computer waits for its owner, and a code is good for. */
export const LINK_MINUTES = 10;
export const MAX_COMPUTERS = 20;
export const MAX_COMPUTER_NAME = 40;
/** Setups kept for one person; a newer one pushes the oldest out. */
export const MAX_SETUPS = 5;
/** A setup is a small file of choices; this is many times its size. */
export const MAX_SETUP_BYTES = 256 * 1024;

/** A code as the computer shows it: "K7M2-9QXP". Eight of 32 signs, so a guess is one in a million million. */
export function newCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** A code as somebody typed it (small letters, spaces, no dash), or null if it cannot be one. */
export function normaliseCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const signs = value.toUpperCase().replace(/[\s-]/g, "");
  if (signs.length !== CODE_LENGTH) return null;
  for (const sign of signs) if (!CODE_ALPHABET.includes(sign)) return null;
  return `${signs.slice(0, 4)}-${signs.slice(4)}`;
}

/** What the computer holds while it waits, and afterwards its key: long, random, shown once. */
export const newSecret = (): string => randomBytes(32).toString("base64url");
export const newComputerKey = (): string => `tlx_${randomBytes(32).toString("base64url")}`;
export const newId = (): string => randomBytes(12).toString("base64url");

/** Codes and keys are looked up by this and never stored themselves. */
export const fingerprint = (secret: string): string =>
  createHash("sha256").update(secret).digest("hex");

/** The key from "Authorization: Bearer tlx_...", or null. */
export function bearerKey(request: Request): string | null {
  const match = /^Bearer (tlx_[A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

// Control and invisible characters: a name is shown on a page.
// eslint-disable-next-line no-control-regex
const UNSHOWABLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/;

/** A computer's name as its owner gave it: something to show, at most 40 signs. */
export function normaliseComputerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > MAX_COMPUTER_NAME || UNSHOWABLE.test(name)) return null;
  return name;
}

export const UPDATE_STATES = ["current", "ready", "failed"] as const;
export type UpdateState = (typeof UPDATE_STATES)[number];

/**
 * What a computer says about itself. This is all of it: a report that
 * carries anything else is refused whole, so nothing a later version of the
 * computer's program adds can land here without this list being changed.
 */
export interface ComputerReport {
  /** The release, as /etc/os-release has it: "26.11". */
  version: string;
  /** The commit of Tlonix it was built from, or "" if it does not know. */
  commit: string;
  /** current: on the newest it knows. ready: an update is built and waits for a restart. failed: the last update did not build. */
  update: UpdateState;
  /** When the system it runs was put in place, or null. */
  updatedAt: string | null;
  /** The World on its desktop, by its id, or "". */
  world: string;
}

const REPORT_KEYS = ["version", "commit", "update", "updatedAt", "world"];

export function normaliseReport(value: unknown): ComputerReport | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) if (!REPORT_KEYS.includes(key)) return null;

  const { version, commit, update, updatedAt, world } = raw;
  if (typeof version !== "string" || !/^[0-9A-Za-z][0-9A-Za-z._-]{0,23}$/.test(version))
    return null;
  if (typeof commit !== "string" || !/^([0-9a-f]{7,40})?$/.test(commit)) return null;
  if (!UPDATE_STATES.includes(update as UpdateState)) return null;
  if (typeof world !== "string" || !/^([a-z0-9][a-z0-9-]{0,39})?$/.test(world)) return null;
  let at: string | null = null;
  if (updatedAt !== null && updatedAt !== undefined) {
    if (typeof updatedAt !== "string" || updatedAt.length > 40) return null;
    const time = Date.parse(updatedAt);
    // Not from before Tlonix, and not from a clock running ahead by more than a day.
    if (Number.isNaN(time) || time < Date.UTC(2025, 0, 1) || time > Date.now() + 86_400_000)
      return null;
    at = new Date(time).toISOString();
  }
  return { version, commit, update: update as UpdateState, updatedAt: at, world };
}

/** A stored report, read back: the same rules, so an old row in an old shape shows as nothing. */
export const readReport = (value: unknown): ComputerReport | null =>
  value && typeof value === "object" && Object.keys(value).length > 0
    ? normaliseReport(value)
    : null;

/** The names of the ways a setup may be encrypted. The server cannot check more than the name. */
export const SETUP_SCHEMES = ["age-scrypt-v1"] as const;

/** A setup as the computer sends it: base64 of what age wrote. The bytes, or null. */
export function decodeSetup(scheme: unknown, ciphertext: unknown): Buffer | null {
  if (!SETUP_SCHEMES.includes(scheme as (typeof SETUP_SCHEMES)[number])) return null;
  if (typeof ciphertext !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext)) return null;
  if (ciphertext.length > Math.ceil(MAX_SETUP_BYTES / 3) * 4) return null;
  const bytes = Buffer.from(ciphertext, "base64");
  if (bytes.length === 0 || bytes.length > MAX_SETUP_BYTES) return null;
  // age's own first line: what is stored here is always something encrypted.
  if (!bytes.subarray(0, 22).toString("latin1").startsWith("age-encryption.org/v1")) return null;
  return bytes;
}
