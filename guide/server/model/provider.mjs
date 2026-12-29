// Providers answer a wish using recall/past and Virgil's tool gateway.
// Engines applies the same switch policy to automatic, pinned and picked
// providers. Automatic uses signed-in CLI plans, explicitly configured models
// on the person's own keys, free OpenRouter variants, then local engines.
// A machine pin is tried first when enabled. A picked local model stays local.

import { AnthropicApi } from "./anthropic.mjs";
import { ClaudeCli, claudePlan } from "./claude-cli.mjs";
import { CodexCli } from "./codex-cli.mjs";
import { Cooldowns, Engines } from "./engines.mjs";
import { Ollama } from "./ollama.mjs";
import { LOOPBACK, OpenAiCompat } from "./openai-compat.mjs";

export function makeProvider(kind, opts) {
  const { recall, past, systemPrompt, runTool, log } = opts;
  const shared = { recall, past, systemPrompt, runTool, log };
  const candidates = new Map();
  if (kind !== "none") {
    if (opts.claude?.command && opts.claude.mcp) {
      const claude = new ClaudeCli({ ...shared, ...opts.claude, model: opts.model });
      claude.available = async () => Boolean(await (opts.claude.plan?.() ?? claudePlan(claude.command)));
      candidates.set("claude-cli", claude);
    }
    if (opts.codex) candidates.set("codex-cli", new CodexCli({ recall, ...opts.codex }));
    if (opts.ollama?.model) candidates.set("ollama", new Ollama({ ...shared, ...opts.ollama }));
    // A configured paid endpoint works as an explicit pin. It never joins
    // automatic fallback via a hosted environment key.
    if (opts.openai?.model && (kind === "openai-compat" || LOOPBACK.test(opts.openai.url))) {
      const p = new OpenAiCompat({ ...shared, ...opts.openai });
      p.auth = LOOPBACK.test(p.url) ? "on this computer" : "key";
      p.pinOnly = p.auth === "key";
      candidates.set("openai-compat", p);
    }
    if (kind === "api-key" && opts.model) {
      const p = new AnthropicApi({ ...shared, model: opts.model });
      p.pinOnly = true;
      candidates.set("api-key", p);
    }
  }
  if (!["none", "auto", "claude-cli", "ollama", "openai-compat", "api-key"].includes(kind)) throw new Error(`unknown provider "${kind}"`);
  const first = kind === "auto" || kind === "none" ? null : kind;
  return new Engines({ candidates, first, log, cooldowns: new Cooldowns() });
}
