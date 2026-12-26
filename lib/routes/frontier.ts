import {
  createFrontier,
  defaultSearch,
  frontierLive,
  type Frontier,
  type FrontierPaper,
} from "@/lib/frontier";
import { createPaperReader, defaultGet, type PaperText } from "@/lib/frontier-paper";
import { json } from "@/lib/http";
import seed from "@/site/data/frontier.json";

/**
 * GET /api/frontier — the Frontier page's list: new papers on what Tlonix
 * follows, newest first (lib/frontier.ts).
 *
 * Always 200 with a list: the one this server last fetched, or the one the
 * release was built with. `live` says which kind of server answers, so a
 * deploy can be checked: a live one's `updatedAt` moves within minutes of the
 * first request and then every six hours. Nothing about the visitor is read.
 */
export interface FrontierDeps {
  current: () => Frontier;
  live: boolean;
}

let shared: ReturnType<typeof createFrontier> | null = null;
let reader: ReturnType<typeof createPaperReader> | null = null;

function frontier(env: Record<string, string | undefined>) {
  shared ??= createFrontier({
    now: () => new Date(),
    search: defaultSearch(env),
    seed: () => seed as Frontier,
    live: frontierLive(env),
  });
  return shared;
}

export function defaultFrontierDeps(
  env: Record<string, string | undefined> = process.env,
): FrontierDeps {
  return { current: frontier(env).current, live: frontierLive(env) };
}

/**
 * One paper of the list and its words, for the guide (POST /api/ask with
 * `paper`): null when the list does not hold that id, so nobody can make this
 * server read a page it did not choose itself.
 */
export function paperOnFrontier(
  id: string,
  env: Record<string, string | undefined> = process.env,
): { paper: FrontierPaper; read: () => Promise<PaperText> } | null {
  const paper = frontier(env)
    .current()
    .papers.find((p) => p.id === id);
  if (!paper) return null;
  reader ??= createPaperReader({ get: defaultGet(env), now: Date.now, waitMs: 6_000 });
  const held = reader;
  return { paper, read: () => held.read(paper) };
}

export function handleFrontier(deps: FrontierDeps): Response {
  // Five minutes: the list changes a few times a day, and the page asks once per visit.
  return json({ ...deps.current(), live: deps.live }, 200, {
    "Cache-Control": "public, max-age=300",
  });
}
