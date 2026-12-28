// What an answer used: tokens as the company counts them, and money as far as
// it is known. The company's own figure comes first (OpenRouter and Claude Code
// send one); else the published prices in @bitbaum/ai-kit; else usd is null,
// and nobody guesses. On a plan (Claude, ChatGPT) nothing is billed for one answer: then
// `plan` is true and usd is what the same work costs at list price.
import { costOf } from "@bitbaum/ai-kit";

export const NOTHING = Object.freeze({ in: 0, cached: 0, out: 0, usd: 0 });
const n = (x) => (Number.isFinite(x) && x > 0 ? x : 0);

export function plus(a, b) {
  if (!a || !b) return a ?? b ?? null;
  const usd = a.usd === null || b.usd === null ? null : a.usd + b.usd;
  return { in: a.in + b.in, cached: a.cached + b.cached, out: a.out + b.out, usd, ...(a.plan || b.plan ? { plan: true } : {}) };
}

/** Anthropic counts apart what it kept from before (cheap) and what it keeps for the next time (dearer). */
export function anthropicUse(u, model) {
  if (!u) return null;
  const [fresh, kept, read, out] = [u.input_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens, u.output_tokens].map(n);
  return { in: fresh + kept + read, cached: read, out, usd: costOf("anthropic", String(model), fresh + kept * 1.25 + read * 0.1, out) };
}

/** On a ChatGPT plan: nothing is billed; what it would cost with a key is said where the price is known. */
export function planUse(u, model) {
  if (!u) return null;
  const [all, out, cached] = [u.input_tokens, u.output_tokens, u.input_tokens_details?.cached_tokens].map(n);
  return { in: all, cached, out, usd: costOf("openai", String(model), all, out), plan: true };
}

/** Everybody who speaks OpenAI's way. `free`: a server on this computer. */
export function openAiUse(u, vendor, model, free = false) {
  if (!u) return null;
  const [all, out, cached] = [u.prompt_tokens, u.completion_tokens, u.prompt_tokens_details?.cached_tokens].map(n);
  const usd = free ? 0 : typeof u.cost === "number" ? u.cost : vendor ? costOf(vendor, String(model), all, out) : null;
  return { in: all, cached, out, usd };
}
