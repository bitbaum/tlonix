import results from "./exam.json";
import { passed, type ExamMark, type ExamResults } from "./exam";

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
  /** US dollars for a million tokens, read and written: what the next question costs (costOf). */
  asked: number;
  answered: number;
  /** The guide's own exam (exam.ts), when this model sat it. */
  exam?: ExamMark;
  /** The cheapest of those that are good enough: what is chosen for somebody who does not choose. */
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

/** Every model of the list that is worth asking, the strongest first. */
function enoughFrom(list: readonly Listed[], exam: ExamResults): StrongModel[] {
  const all: StrongModel[] = [];
  for (const m of list) {
    const score = m.benchmarks?.artificial_analysis?.intelligence_index;
    if (typeof m.id !== "string" || typeof m.name !== "string" || typeof score !== "number")
      continue;
    // ":batch" answers within a day, "~" is another name for one that is listed anyway.
    if (m.id.includes(":") || m.id.startsWith("~") || m.expiration_date) continue;
    const out = m.architecture?.output_modalities;
    if (!Array.isArray(out) || out.length !== 1 || out[0] !== "text") continue;
    const asked = Number(m.pricing?.prompt) * 1e6;
    const answered = Number(m.pricing?.completion) * 1e6;
    const per100 = (100 * (ASKED * asked + ANSWERED * answered)) / 1e6;
    const mark = exam.marks[m.id];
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
      asked,
      answered,
      ...(mark ? { exam: mark } : {}),
      value: false,
    });
  }
  const top = Math.max(0, ...all.map((m) => m.score));
  return all
    .filter((m) => m.score >= top / 2)
    .sort((a, b) => b.score - a.score || a.per100 - b.per100);
}

/** The best of every company, and the one that is the best value. */
export function strongFrom(list: readonly Listed[], exam: ExamResults = results): StrongModel[] {
  const enough = enoughFrom(list, exam);
  const top = enough[0]?.score ?? 0;
  const cheapest = [...enough].sort((a, b) => a.per100 - b.per100 || b.score - a.score);
  // Our own exam decides; before the first one, or when nobody passed, the public measure does.
  const value = cheapest.find((m) => passed(m.exam)) ?? cheapest.find((m) => m.score >= top * 0.6);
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
    .filter((m, i) => i < 14 || m === value)
    .map((m) => ({ ...m, value: m === value }));
}

/**
 * Which model answers for a person who connected OpenRouter: `auto` is the
 * cheapest that is good enough, `strongest` the best there is. Null when the
 * list was never reached.
 */
export function pickOf(
  models: readonly StrongModel[],
  choice: "auto" | "strongest",
): string | null {
  const one = choice === "strongest" ? models[0] : (models.find((m) => m.value) ?? null);
  return one?.id ?? null;
}

async function read(get: typeof fetch): Promise<Listed[]> {
  const res = await get(LIST, { signal: AbortSignal.timeout(8_000) });
  const body = res.ok ? ((await res.json()) as { data?: unknown }) : null;
  return Array.isArray(body?.data) ? (body.data as Listed[]) : [];
}

/** All of them, for the exam (scripts/exam.run.ts). */
export const listedModels = async (get: typeof fetch = fetch): Promise<StrongModel[]> =>
  enoughFrom(await read(get), results);

let held: { at: number; models: StrongModel[] } | null = null;

/** Empty only when the list was never reached: an old list is better than none. */
export async function strongModels(
  get: typeof fetch = fetch,
  now = Date.now(),
): Promise<StrongModel[]> {
  if (held && now - held.at < FRESH_MS) return held.models;
  try {
    const models = strongFrom(await read(get));
    if (models.length > 0) held = { at: now, models };
  } catch {
    // not reached: what we have stays
  }
  return held?.models ?? [];
}
