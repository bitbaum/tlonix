// Any OpenAI-compatible chat endpoint: OpenAI, OpenRouter, DeepSeek, Groq,
// Gemini's OpenAI compatibility layer, or a local llama.cpp / vLLM server.
//
// Reads its key from the desktop keyring first:
//   secret-tool store --label="Virgil: OpenAI-compatible API key" service tlonix-guide provider openai
// or from the environment (TLONIX_GUIDE_OPENAI_KEY, OPENROUTER_API_KEY,
// OPENAI_API_KEY, GROQ_API_KEY, DEEPSEEK_API_KEY, GEMINI_API_KEY). A loopback
// endpoint (127.0.0.1 / localhost) may run with no key at all.
//
// Tools are the same six catalogue tools (model/tools.mjs); the guide service
// executes them and checks every reply (model/honest.mjs).

import { Limits, PAST, TOKENS } from "./limits.mjs";
import { openAiMessage } from "./sse.mjs";
import { keyringKey } from "./anthropic.mjs";
import { openAiContent } from "./attachments.mjs";
import { asText, TOOLS } from "./tools.mjs";

const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/i;

export function detectOpenAiEnv(env = process.env) {
  if (env.TLONIX_GUIDE_OPENAI_URL || env.TLONIX_GUIDE_OPENAI_MODEL) {
    return {
      url: env.TLONIX_GUIDE_OPENAI_URL || "https://api.openai.com/v1",
      model: env.TLONIX_GUIDE_OPENAI_MODEL || env.TLONIX_GUIDE_MODEL || "gpt-4o-mini",
      envKey: env.TLONIX_GUIDE_OPENAI_KEY || env.OPENAI_API_KEY || env.OPENROUTER_API_KEY || null,
    };
  }
  if (env.OPENROUTER_API_KEY) {
    return {
      url: "https://openrouter.ai/api/v1",
      model: env.TLONIX_GUIDE_MODEL || "openai/gpt-4o-mini",
      envKey: env.OPENROUTER_API_KEY,
    };
  }
  if (env.OPENAI_API_KEY) {
    return {
      url: "https://api.openai.com/v1",
      model: env.TLONIX_GUIDE_MODEL || "gpt-4o-mini",
      envKey: env.OPENAI_API_KEY,
    };
  }
  if (env.GROQ_API_KEY) {
    return {
      url: "https://api.groq.com/openai/v1",
      model: env.TLONIX_GUIDE_MODEL || "llama-3.3-70b-versatile",
      envKey: env.GROQ_API_KEY,
    };
  }
  if (env.DEEPSEEK_API_KEY) {
    return {
      url: "https://api.deepseek.com/v1",
      model: env.TLONIX_GUIDE_MODEL || "deepseek-chat",
      envKey: env.DEEPSEEK_API_KEY,
    };
  }
  if (env.GEMINI_API_KEY) {
    return {
      url: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: env.TLONIX_GUIDE_MODEL || "gemini-2.5-flash",
      envKey: env.GEMINI_API_KEY,
    };
  }
  return null;
}

export class OpenAiCompat {
  constructor({
    model,
    url = "https://api.openai.com/v1",
    systemPrompt,
    runTool,
    key = () => keyringKey("openai"),
    envKey = null,
    log = () => {},
    fetch: f = fetch,
    recall = () => "",
    past = () => null,
  }) {
    this.recall = recall;
    this.past = past;
    this.tuned = { max_tokens: TOKENS, temperature: 0.2 };
    this.model = model;
    this.url = url.replace(/\/$/, "");
    this.system = systemPrompt;
    this.runTool = runTool;
    this.key = key;
    this.envKey = envKey;
    this.log = log;
    this.fetch = f;
    this.history = [];
    this.ctl = null;
  }

  async resolveKey() {
    if (this.envKey) return this.envKey;
    return await this.key();
  }

  /** Models that think first take other settings: what one refuses is left out from then on. */
  retune(why) {
    if ("max_tokens" in this.tuned && /max_completion_tokens/.test(why)) {
      const { max_tokens, ...rest } = this.tuned;
      this.tuned = { ...rest, max_completion_tokens: max_tokens };
      return true;
    }
    if ("temperature" in this.tuned && /temperature/i.test(why)) {
      delete this.tuned.temperature;
      return true;
    }
    return false;
  }

  async available() {
    if (!this.model) return false;
    if (LOOPBACK.test(this.url)) return true;
    return Boolean(await this.resolveKey());
  }

  warm() {}

  stop() {
    this.ctl?.abort();
  }

  async ask(text, onEvent, attachments = [], beside = "") {
    const at = Date.now();
    const key = await this.resolveKey();
    if (!this.model || (!key && !LOOPBACK.test(this.url))) {
      return { ok: false, error: "no OpenAI-compatible API key or model configured" };
    }
    let firstToken = null;
    let firstTool = null;
    let said = "";
    let served = this.model;
    const past = this.past(PAST); // the whole conversation, from where it is kept
    const messages = [
      { role: "system", content: this.system },
      ...(past ?? this.history.slice(-8)),
      { role: "user", content: openAiContent((past ? "" : this.recall(!this.history.length)) + text + beside, attachments) },
    ];
    const tools = TOOLS.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }));
    this.ctl = new AbortController();
    try {
      const limits = new Limits();
      for (;;) {
        const more = limits.next();
        const headers = { "content-type": "application/json" };
        if (key) headers.authorization = `Bearer ${key}`;
        const r = await this.fetch(`${this.url}/chat/completions`, {
          method: "POST",
          signal: this.ctl.signal,
          headers,
          body: JSON.stringify({ model: this.model, ...this.tuned, stream: true, tools, ...(more ? {} : { tool_choice: "none" }), messages }),
        });
        if (r.status === 400) {
          const why = await r.text();
          if (this.retune(why)) continue;
          throw new Error(`the provider answered 400: ${why.slice(0, 200)}`);
        }
        if (!r.ok) throw new Error(`the provider answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
        const res = await openAiMessage(r, (t) => {
          firstToken ??= Date.now() - at;
          said += t;
          onEvent({ type: "text", text: t });
        });
        served = res.model || served;
        const msg = res.choices?.[0]?.message;
        if (!msg) throw new Error("the provider returned an empty response");
        messages.push(msg);
        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (!calls.length || !more) {
          if (res.choices[0].finish_reason === "length") said += " …";
          break;
        }
        for (const call of calls) {
          const name = call.function?.name;
          let input = {};
          let cut = null; // half a call is not carried out
          try {
            input = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {
            cut = "the input was cut off or is no JSON; send it again, shorter";
          }
          limits.call(name, input);
          firstTool ??= Date.now() - at;
          onEvent({ type: "tool", name, input });
          let out;
          try {
            if (cut) throw new Error(cut);
            out = await this.runTool(name, input);
          } catch (e) {
            out = { error: e.message };
          }
          messages.push({ role: "tool", tool_call_id: call.id, content: asText(out) });
        }
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said || "Done." });
      return { ok: true, model: served, text: said, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (this.ctl.signal.aborted) return { ok: false, stopped: true };
      return { ok: false, error: e.message };
    } finally {
      this.ctl = null;
    }
  }
}
