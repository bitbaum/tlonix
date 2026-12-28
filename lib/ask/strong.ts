/**
 * The strong models worth choosing between: the best of every company, by a
 * public measure and with what it costs, read from OpenRouter's public list.
 * No model is named here, so the list is never out of date.
 */
const LIST = "https://openrouter.ai/api/v1/models";
const FRESH_MS = 6 * 3600_000;

/**
 * What a question here takes, in tokens: the rules, five passages and a few
 * turns go in, an answer and some thinking come out.
 */
const ASKED = 3_500;
const ANSWERED = 1_000;

export interface StrongModel {
  id: string;
  name: string;
  company: string;
  /** Artificial Analysis' intelligence index, as OpenRouter publishes it. */
  score: number;
  /** Its weights are published: others than its maker may run it. */
  open: boolean;
  /** US dollars for a hundred questions, about. */
  per100: number;
  /** The cheapest of those that are strong enough: what is chosen for somebody who does not choose. */
  value: boolean;
}

interface Listed {
  id?: unknown;
  name?: unknown;
  is_open_weight?: unknown;
  expiration_date?: unknown;
  architecture?: { output_modalities?: unknown };
  pricing?: { prompt?: unknown; completion?: unknown };
  benchmarks?: { artificial_analysis?: { intelligence_index?: unknown } | null } | null;
}

export function strongFrom(list: readonly Listed[]): StrongModel[] {
  const all: StrongModel[] = [];
  for (const m of list) {
    const score = m.benchmarks?.artificial_analysis?.intelligence_index;
    if (typeof m.id !== "string" || typeof m.name !== "string" || typeof score !== "number")
      continue;
    // ":batch" answers within a day, "~" is another name for one that is listed anyway.
    if (m.id.includes(":") || m.id.startsWith("~") || m.expiration_date) continue;
    const out = m.architecture?.output_modalities;
    if (!Array.isArray(out) || out.length !== 1 || out[0] !== "text") continue;
    const per100 =
      100 * (ASKED * Number(m.pricing?.prompt) + ANSWERED * Number(m.pricing?.completion));
    if (!(per100 > 0)) continue; // no price, or one that depends
    const [company, name] = m.name.includes(": ")
      ? m.name.split(/: (.*)/s)
      : [m.id.split("/")[0], m.name];
    all.push({
      id: m.id,
      name: name ?? m.name,
      company: (company ?? "").replace(/^./, (c) => c.toUpperCase()),
      score,
      open: m.is_open_weight === true,
      per100,
      value: false,
    });
  }
  const top = Math.max(0, ...all.map((m) => m.score));
  const enough = all.filter((m) => m.score >= top / 2);
  const value = enough
    .filter((m) => m.score >= top * 0.6)
    .sort((a, b) => a.per100 - b.per100 || b.score - a.score)[0];
  const best = new Map<string, StrongModel>();
  for (const m of enough) {
    const lab = m.id.split("/")[0] ?? "";
    const held = best.get(lab);
    if (!held || m.score > held.score || (m.score === held.score && m.per100 < held.per100))
      best.set(lab, m);
  }
  const chosen = new Set(best.values());
  if (value) chosen.add(value);
  return [...chosen]
    .sort((a, b) => b.score - a.score || a.per100 - b.per100)
    .slice(0, 14)
    .map((m) => ({ ...m, value: m === value }));
}

let held: { at: number; models: StrongModel[] } | null = null;

/** Empty only when the list was never reached: an old list is better than none. */
export async function strongModels(
  get: typeof fetch = fetch,
  now = Date.now(),
): Promise<StrongModel[]> {
  if (held && now - held.at < FRESH_MS) return held.models;
  try {
    const res = await get(LIST, { signal: AbortSignal.timeout(8_000) });
    const body = res.ok ? ((await res.json()) as { data?: unknown }) : null;
    const models = Array.isArray(body?.data) ? strongFrom(body.data as Listed[]) : [];
    if (models.length > 0) held = { at: now, models };
  } catch {
    // not reached: what we have stays
  }
  return held?.models ?? [];
}
