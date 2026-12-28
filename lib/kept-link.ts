import { readPairingHash } from "@bitbaum/accountkit/pairing";
import { MAX_COMPUTER_NAME } from "@/lib/computer-name";

/**
 * A phone scans the picture on a computer and is not signed in: the code would
 * be lost on the way through signing in. It is kept in this browser until the
 * page has it, for ten minutes at most, which is as long as a code is good.
 */
const KEY = "tlonix-link";
const GOOD_FOR = 10 * 60_000;

export interface FilledIn {
  code: string;
  name: string;
  /** Loki's part is on that computer, so its switch can be offered. */
  loki: boolean;
}

export function readFilledIn(at: Location | URL): FilledIn | null {
  const given = readPairingHash(at.hash, MAX_COMPUTER_NAME);
  if (!given) return null;
  const asked = new URLSearchParams(at.search);
  const page = new URLSearchParams((asked.get("next") ?? "").split("?")[1] ?? "");
  return { ...given, loki: asked.get("loki") === "1" || page.get("loki") === "1" };
}

export function keepFilledIn(given: FilledIn, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...given, until: now + GOOD_FOR }));
  } catch {
    // Not kept: the code can still be typed.
  }
}

/** What was kept, once. */
export function takeFilledIn(now = Date.now()): FilledIn | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    localStorage.removeItem(KEY);
    const kept = JSON.parse(raw) as {
      code?: string;
      name?: string;
      loki?: unknown;
      until?: number;
    };
    if (!((kept.until ?? 0) > now)) return null;
    const given = readPairingHash(
      `#${kept.code}:${encodeURIComponent(kept.name ?? "")}`,
      MAX_COMPUTER_NAME,
    );
    return given && { ...given, loki: kept.loki === true };
  } catch {
    return null;
  }
}
