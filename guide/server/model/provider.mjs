// A provider turns words into catalogue tool calls and a short answer. The
// interface is three methods, so any model can stand behind the window:
//
//   warm()                      get ready (start a process, load a model)
//   ask(text, onEvent, attachments?, beside?) -> {ok, text, firstToken, ms, error?, offer?}
//                               text: the person's own words
//                               attachments: chatkit's wire shape (model/attachments.mjs)
//                               beside: what the window adds to them (where.mjs)
//                               onEvent({type:"text", text}) while streaming,
//                               onEvent({type:"tool", name, input}) per tool call
//   stop()                      stop the current answer
//
// opts.recall(blank) gives what the model has not heard and should: blank is
// true when it knows nothing of this conversation (a new session). ok answers
// name the `model` that wrote them.
//
// Tools are executed by the guide service (model/tools.mjs), never by the
// provider itself, and the service checks every reply against what the tools
// did (model/honest.mjs), whichever provider answered.
//
// "auto" picks, at each wish, the first that is there, local first and no
// paid default — and falls back to the next available provider if one fails
// (for example, a weekly quota or rate limit):
//   1. Ollama on this machine (tlonix.ai.local.enable), with its model pulled;
//   2. an OpenAI-compatible server on this machine (llama.cpp, vLLM);
//   3. your own Claude Code, if the configuration names it and it is on a plan:
//      what is paid for already comes before a key that pays for each answer;
//   4. an OpenAI-compatible endpoint online (OpenAI, OpenRouter, DeepSeek, Groq, Gemini);
//   5. your own Anthropic key in the keyring, with the model you named;
//   6. your own Claude Code without a plan;
//   7. none: settings by name only, and one line offering to turn on the
//      local model through the normal build and approval.

import { AnthropicApi } from "./anthropic.mjs";
import { ClaudeCli } from "./claude-cli.mjs";
import { Ollama } from "./ollama.mjs";
import { LOOPBACK, OpenAiCompat } from "./openai-compat.mjs";

// The window shows the offer itself, with its button, under this answer.
export const NOT_PLACED = "I find settings by their names, and could not place that one.";

class NoModel {
  constructor({ offer = true } = {}) {
    this.offer = offer;
  }
  async available() {
    return true;
  }
  warm() {}
  async ask(text, onEvent) {
    const msg = this.offer ? NOT_PLACED : "No model is set up, so I can only find settings by their names.";
    onEvent({ type: "text", text: msg });
    return { ok: true, text: msg, offer: this.offer ? "localModel" : undefined };
  }
  stop() {}
}

const ONCE = /(use_product|write_report|mail|calendar)$/;

class Auto {
  constructor(candidates, fallback, log) {
    this.candidates = candidates; // [[name, provider]], in order
    this.fallback = fallback;
    this.log = log;
    this.chosen = null;
    this.at = 0;
  }
  async pick() {
    if (this.chosen && Date.now() - this.at < 60_000) return this.chosen;
    let next = ["none", this.fallback];
    for (const [name, p] of this.candidates) {
      if (await p.available().catch(() => false)) {
        next = [name, p];
        break;
      }
    }
    if (next[0] !== this.chosen?.[0]) this.log(`model: ${next[0]}`);
    this.chosen = next;
    this.at = Date.now();
    return next;
  }
  get name() {
    return this.chosen?.[0] || "none";
  }
  warm() {
    this.pick()
      .then(([, p]) => p.warm())
      .catch(() => {});
  }
  async ask(...wish) {
    const [firstName, firstP] = await this.pick();
    // What was done in somebody's name is not done again by the next model.
    let done = false;
    const [text, onEvent, ...rest] = wish;
    const first = await firstP.ask(text, (ev) => ((done ||= ev.type === "tool" && ONCE.test(ev.name)), onEvent?.(ev)), ...rest);
    if (first.ok || first.stopped || done || firstName === "none") return { ...first, provider: firstName };
    // Automatic failover across remaining available providers (e.g. quota / 429).
    for (const [name, p] of this.candidates) {
      if (name === firstName) continue;
      if (!(await p.available().catch(() => false))) continue;
      this.log(`model failover: ${firstName} -> ${name} (${first.error || "failed"})`);
      const next = await p.ask(...wish);
      if (next.ok || next.stopped) {
        this.chosen = [name, p];
        this.at = Date.now();
        return { ...next, provider: name };
      }
    }
    return { ...first, provider: firstName };
  }
  /** Fresh eyes (maker.mjs): null when the model that answers has none. */
  async look(q) {
    return (await this.chosen?.[1].look?.(q)) ?? null;
  }
  stop() {
    this.chosen?.[1].stop();
  }
  async close() {
    for (const [, p] of this.candidates) await p.close?.();
  }
}

export class Fixed {
  constructor(name, p) {
    this.name = name;
    this.p = p;
  }
  warm() {
    this.p.warm();
  }
  async ask(...wish) {
    return { ...(await this.p.ask(...wish)), provider: this.name };
  }
  async look(q) {
    return (await this.p.look?.(q)) ?? null;
  }
  stop() {
    this.p.stop();
  }
  async close() {
    await this.p.close?.();
  }
}

/**
 * opts: { systemPrompt, runTool, model, ollama: {url, model} | null,
 *         openai: {url, model, envKey?} | null, claude: {command, mcp, workDir} | null,
 *         canOfferLocal, log }
 */
export function makeProvider(kind, opts) {
  const log = opts.log || (() => {});
  const ollama = opts.ollama?.model ? new Ollama({ recall: opts.recall, past: opts.past, systemPrompt: opts.systemPrompt, runTool: opts.runTool, log, ...opts.ollama }) : null;
  const openai = opts.openai?.model ? new OpenAiCompat({ recall: opts.recall, past: opts.past, systemPrompt: opts.systemPrompt, runTool: opts.runTool, log, ...opts.openai }) : null;
  const api = opts.model ? new AnthropicApi({ recall: opts.recall, past: opts.past, model: opts.model, systemPrompt: opts.systemPrompt, runTool: opts.runTool, log }) : null;
  const cli = opts.claude?.command ? new ClaudeCli({ recall: opts.recall, ...opts.claude, model: opts.model, systemPrompt: opts.systemPrompt, log }) : null;
  const none = new NoModel({ offer: Boolean(opts.canOfferLocal) });
  switch (kind) {
    case "auto": {
      const order = [];
      const claude = (available) => ["claude-cli", { available, warm: () => cli.warm(), ask: (...wish) => cli.ask(...wish), look: (q) => cli.look(q), stop: () => cli.stop() }];
      const near = openai && LOOPBACK.test(openai.url);
      if (ollama) order.push(["ollama", ollama]);
      if (near) order.push(["openai-compat", openai]);
      if (cli) order.push(claude(async () => Boolean(await opts.claude.plan?.())));
      if (openai && !near) order.push(["openai-compat", openai]);
      if (api) order.push(["api-key", api]);
      if (cli) order.push(claude(async () => true));
      return new Auto(order, none, log);
    }
    case "ollama":
      if (!ollama) throw new Error("the ollama provider needs a model (TLONIX_GUIDE_OLLAMA_MODEL)");
      return new Fixed("ollama", ollama);
    case "openai-compat":
      if (!openai) throw new Error("the openai-compat provider needs a model (TLONIX_GUIDE_OPENAI_MODEL)");
      return new Fixed("openai-compat", openai);
    case "api-key":
      if (!api) throw new Error("the api-key provider needs a model (TLONIX_GUIDE_MODEL)");
      return new Fixed("api-key", api);
    case "claude-cli":
      return new Fixed("claude-cli", cli || new ClaudeCli({ recall: opts.recall, command: "claude", systemPrompt: opts.systemPrompt, log }));
    case "none":
      return new Fixed("none", none);
    default:
      throw new Error(`unknown provider "${kind}" (auto, ollama, openai-compat, api-key, claude-cli or none)`);
  }
}
