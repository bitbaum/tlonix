import { createFrontier, defaultSearch, frontierLive, type Frontier } from "@/lib/frontier";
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

export function defaultFrontierDeps(
  env: Record<string, string | undefined> = process.env,
): FrontierDeps {
  const live = frontierLive(env);
  shared ??= createFrontier({
    now: () => new Date(),
    search: defaultSearch(env),
    seed: () => seed as Frontier,
    live,
  });
  return { current: shared.current, live };
}

export function handleFrontier(deps: FrontierDeps): Response {
  // Five minutes: the list changes a few times a day, and the page asks once per visit.
  return json({ ...deps.current(), live: deps.live }, 200, {
    "Cache-Control": "public, max-age=300",
  });
}
