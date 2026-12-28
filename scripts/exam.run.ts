/**
 * The guide's exam (lib/ask/exam.ts), sat by real models through the very code
 * that answers a visitor.
 *
 *   pnpm run exam                              the price, model by model; nothing is asked
 *   EXAM_MAX_DOLLARS=2 pnpm run exam           ask, and stop before two dollars are spent
 *   EXAM_MODELS=a/one,b/two                    these instead of the usual candidates
 *
 * Needs OPENROUTER_API_KEY to ask. It spends real money, so it runs by hand
 * only (.github/workflows/exam.yml). The marks go to exam-results.json, whose
 * `at` and `marks` belong in lib/ask/exam.json, and every wrong answer with
 * its reason beside them, because a mark nobody can check is no mark.
 */
import { writeFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { EXAM, faults, passed, type ExamAnswer, type ExamMark } from "@/lib/ask/exam";
import { ground, hasWork, systemPrompt } from "@/lib/ask/prompt";
import { passagesFor, search } from "@/lib/ask/retrieve";
import { listedModels, type StrongModel } from "@/lib/ask/strong";
import { createLimits } from "@/lib/limits";
import { defaultAskDeps, handleAsk } from "@/lib/routes/ask";

const KEY = process.env.OPENROUTER_API_KEY?.trim() ?? "";
const MAX = Number(process.env.EXAM_MAX_DOLLARS ?? "0");
const NAMED = (process.env.EXAM_MODELS ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);
/** A model may be suggested only when a hundred questions cost less than this. */
const CHEAP = 0.3;
const AT_ONCE = 5;

/** What one model's exam costs: what is sent is known, what comes back is estimated on the high side. */
function priceOf(model: StrongModel): number {
  let dollars = 0;
  for (const q of EXAM) {
    const grounding = ground(passagesFor(q.ask, q.route, search));
    const read = (systemPrompt(grounding).length + q.ask.length) / 3.5;
    const written = hasWork(grounding) ? 1_400 : 900;
    dollars += (read * model.asked + written * model.answered) / 1e6;
  }
  return dollars;
}

/** What the key has spent so far, by OpenRouter's own count. */
async function spent(): Promise<number> {
  const res = await fetch("https://openrouter.ai/api/v1/key", {
    headers: { Authorization: `Bearer ${KEY}` },
  });
  if (!res.ok) throw new Error(`OpenRouter does not accept the key: ${res.status}`);
  const { data } = (await res.json()) as { data?: { usage?: number } };
  return data?.usage ?? 0;
}

async function sit(model: string) {
  const deps = { ...defaultAskDeps(), limits: createLimits({}), links: [] };
  const wrong: { ask: string; faults: string[]; answer: string }[] = [];
  let right = 0;
  let silent = 0;
  const waiting = [...EXAM.entries()];
  const one = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [i, q] = next;
      const res = await handleAsk(
        new Request("http://localhost/api/ask", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            "x-forwarded-for": `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({
            question: q.ask,
            ...(q.route ? { route: q.route } : {}),
            byok: { vendor: "openrouter", key: KEY, model },
          }),
        }),
        deps,
      );
      const answer: ExamAnswer = res.ok
        ? ((await res.json()) as ExamAnswer)
        : { mode: "resting", answer: "", citations: {} };
      const found = faults(q, answer);
      if (found[0] === "no answer") silent += 1;
      if (found.length === 0) right += 1;
      else wrong.push({ ask: q.ask, faults: found, answer: answer.answer.slice(0, 1_500) });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
  return { mark: { right, of: EXAM.length } satisfies ExamMark, silent, wrong };
}

it("the exam", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  const listed = await listedModels();
  expect(listed.length).toBeGreaterThan(0);
  const best = listed[0];
  const candidates =
    NAMED.length > 0
      ? listed.filter((m) => NAMED.includes(m.id))
      : listed.filter((m) => m.per100 <= CHEAP).slice(0, 12);
  if (NAMED.length === 0 && best && !candidates.includes(best)) candidates.push(best);
  // The cheapest first: when the money ends, the most models have been asked.
  const priced = candidates
    .map((m) => ({ ...m, price: priceOf(m) }))
    .sort((a, b) => a.price - b.price);
  for (const m of priced)
    console.log(
      `$${m.price.toFixed(3)}  ${m.id}  strength ${m.score}, $${m.per100.toFixed(3)} for 100`,
    );
  console.log(`$${priced.reduce((sum, m) => sum + m.price, 0).toFixed(2)} for all, at most about`);
  if (!(MAX > 0)) return console.log("Nothing was asked: EXAM_MAX_DOLLARS is not set.");

  const marks: Record<string, ExamMark> = {};
  const wrong: Record<string, unknown> = {};
  const before = await spent();
  for (const m of priced) {
    const soFar = (await spent()) - before;
    if (soFar + m.price > MAX) {
      console.log(`left out, the limit of $${MAX} is near: ${m.id}`);
      continue;
    }
    const { mark, silent, wrong: missed } = await sit(m.id);
    wrong[m.id] = missed;
    // Mostly silence is a full queue or an empty purse, not a bad model: no mark.
    if (silent > EXAM.length / 5) {
      console.log(`no mark, ${silent} times no answer: ${m.id}`);
      continue;
    }
    marks[m.id] = mark;
    console.log(`${mark.right} of ${mark.of}${passed(mark) ? ", passed" : ""}: ${m.id}`);
  }
  console.log(`spent $${((await spent()) - before).toFixed(3)}`);
  const at = new Date().toISOString().slice(0, 10);
  writeFileSync("exam-results.json", `${JSON.stringify({ at, marks, wrong }, null, 2)}\n`);
});
