/**
 * Wishes: what a person may ask of their own computer from the website.
 *
 * This list is all of it, here and on the computer (tlonix_agents/remote.py,
 * which decides). Whoever got into the website could do these things and
 * nothing more, so each is one that harms nobody: no command, no file, no
 * screen, no text for Virgil. An app is only proposed; the yes is given at
 * the computer. A computer that never said it listens is asked nothing.
 */
const NOTHING = /^$/;
export const WISHES = {
  /** Put an app forward: Virgil builds it there, and asks. */
  app: /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/,
  world: /^[a-z][a-z0-9-]{0,31}$/,
  music: /^(toggle|next|previous)$/,
  volume: /^(100|[1-9]?[0-9])$/,
  lock: NOTHING,
  /** It says where it is: a sound, and a line on its screen. */
  find: NOTHING,
} as const;
export type WishKind = keyof typeof WISHES;
export const WISH_KINDS = Object.keys(WISHES) as WishKind[];

/** What the computer says came of it. "asking": it waits for a yes there. */
export const WISH_ANSWERS = ["done", "asking", "refused", "failed"] as const;
export type WishAnswer = (typeof WISH_ANSWERS)[number];

export interface Wish {
  id: string;
  what: WishKind;
  value: string;
}

/** A computer is listening if it was heard within this time. */
export const LISTENING_MS = 70_000;
/** A wish nobody fetched in this time is dropped: nothing happens hours later, when somebody opens the lid. */
export const WISH_MS = 60_000;
/** How long a computer's question is held open, waiting for a wish. */
export const HOLD_MS = 25_000;
export const MAX_WAITING_WISHES = 5;

export function normaliseWish(what: unknown, value: unknown): Omit<Wish, "id"> | null {
  if (typeof what !== "string" || !Object.hasOwn(WISHES, what)) return null;
  const text = value === undefined ? "" : value;
  if (typeof text !== "string" || !WISHES[what as WishKind].test(text)) return null;
  return { what: what as WishKind, value: text };
}

export interface Listening {
  allows: WishKind[];
  answers: Array<{ id: string; answer: WishAnswer }>;
}

/** What a listening computer sends: what it allows, and what came of the last wishes. Anything else is refused whole. */
export function normaliseListening(body: unknown): Listening | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { allows, answers = [], ...more } = body as Record<string, unknown>;
  if (Object.keys(more).length || !Array.isArray(allows) || !Array.isArray(answers)) return null;
  if (allows.length > WISH_KINDS.length || answers.length > MAX_WAITING_WISHES) return null;
  if (!allows.every((a) => WISH_KINDS.includes(a))) return null;
  for (const a of answers) {
    if (typeof a !== "object" || a === null || typeof a.id !== "string" || a.id.length > 40)
      return null;
    if (!WISH_ANSWERS.includes(a.answer)) return null;
  }
  return {
    allows: [...new Set(allows)],
    answers: answers.map(({ id, answer }) => ({ id, answer })),
  };
}

/** Stored `allows`, read back by the same rules. */
export const readAllows = (value: unknown): WishKind[] =>
  Array.isArray(value) ? WISH_KINDS.filter((kind) => value.includes(kind)) : [];

/**
 * Wakes the held question of a computer the moment its owner asks something.
 * Within one server process; with several, or after a restart, the computer
 * is answered at the next look into the database (`wait` ends by itself).
 */
const sleepers: Map<string, Set<() => void>> = ((
  globalThis as { tlonixSleepers?: Map<string, Set<() => void>> }
).tlonixSleepers ??= new Map());

export function wake(id: string): void {
  for (const up of [...(sleepers.get(id) ?? [])]) up();
}

export function wait(id: string, ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const mine = sleepers.get(id) ?? new Set();
    sleepers.set(id, mine);
    const up = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", up);
      mine.delete(up);
      if (!mine.size && sleepers.get(id) === mine) sleepers.delete(id);
      resolve();
    };
    const timer = setTimeout(up, ms);
    signal?.addEventListener("abort", up);
    mine.add(up);
  });
}
