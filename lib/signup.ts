import { randomBytes } from "node:crypto";
import { domainToASCII } from "node:url";

/**
 * Early-access sign-up: what is accepted, and what the storage must do.
 *
 * Kept apart from the database (lib/signup-store.ts) so the rules can be
 * tested without one.
 */
export const MAX_EMAIL = 254;
export const MAX_MACHINE = 80;

const LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/**
 * An address as it is stored: trimmed, lower-cased, an international domain in
 * its ASCII form. null when it cannot be an address. The mailbox part is
 * lower-cased too: the standard allows providers to tell "Ada" from "ada" and
 * none that matters does, while two rows for one person would mean two mails.
 */
export function normaliseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.normalize("NFC").trim().toLowerCase();
  if (!value || value.length > MAX_EMAIL) return null;
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const local = value.slice(0, at);
  const domain = domainToASCII(value.slice(at + 1));
  if (!domain || local.length > 64 || !LOCAL.test(local) || !DOMAIN.test(domain)) return null;
  const email = `${local}@${domain}`;
  return email.length <= MAX_EMAIL ? email : null;
}

/**
 * "What would you run it on?" as it is stored: one line, at most 80
 * characters. null when nothing was said; undefined when it cannot be kept
 * (not text, or too long), which the route answers with 400 rather than
 * silently cutting somebody's sentence.
 */
export function normaliseMachine(raw: unknown): string | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") return undefined;
  const value = raw
    .normalize("NFC")
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return null;
  return [...value].length <= MAX_MACHINE ? value : undefined;
}

/** 32 random bytes: the key to one row, for the person it belongs to. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export interface SignupStore {
  /**
   * Store the address if it is new; a repeat keeps the first row (its token,
   * its date, its confirmation) and only fills in `machine` when one is given.
   */
  upsert(input: {
    email: string;
    machine: string | null;
    token: string;
  }): Promise<{ token: string; confirmed: boolean }>;
  /** Mark the row with this token confirmed. False when no row has it. */
  confirm(token: string): Promise<boolean>;
  /** Delete the row with this token. False when no row had it. */
  remove(token: string): Promise<boolean>;
}

/** The same rules without a database, for tests. */
export function memorySignupStore(): SignupStore & {
  rows: Map<string, { machine: string | null; token: string; confirmedAt: Date | null }>;
} {
  const rows = new Map<
    string,
    { machine: string | null; token: string; confirmedAt: Date | null }
  >();
  return {
    rows,
    async upsert({ email, machine, token }) {
      const row = rows.get(email);
      if (row) {
        if (machine) row.machine = machine;
        return { token: row.token, confirmed: row.confirmedAt !== null };
      }
      rows.set(email, { machine, token, confirmedAt: null });
      return { token, confirmed: false };
    },
    async confirm(token) {
      for (const row of rows.values()) {
        if (row.token === token) {
          row.confirmedAt ??= new Date();
          return true;
        }
      }
      return false;
    },
    async remove(token) {
      for (const [email, row] of rows) {
        if (row.token === token) return rows.delete(email);
      }
      return false;
    },
  };
}
