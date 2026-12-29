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

import { connect } from "node:net";
import { Limits, LOOK, PAST, TOKENS } from "./limits.mjs";
import { openAiMessage, failureFields, httpFailure } from "./sse.mjs";
import { keyringKey } from "./anthropic.mjs";
import { openAiContent, openAiLook } from "./attachments.mjs";
import { asText, TOOLS } from "./tools.mjs";
import { openAiUse, plus } from "./used.mjs";

/** A company's refusal in plain words. `status` lets another free model take over (falls.mjs). */
export function refusal(status, why = "") {
  const plain =
    status === 429 ? "this model is overloaded, or its share for today is used up. Choose another one at the top left"
    : status === 402 ? "there is no money left on this key. Put some on it, or choose another model at the top left"
    : status === 401 ? "this key is no longer accepted. Give a new one under Models"
    : status === 404 ? "this model is not offered any more. Choose another one at the top left"
    : null;
  return Object.assign(new Error(plain ?? `the provider answered ${status}: ${String(why).slice(0, 200)}`), { status });
}
const BLIND = "(You cannot see pictures. Go on without them, and tell the person in one sentence that you could not look at what you drew, and that another model under Models can.)";
export const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/i;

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
    freeOnly = false,
    log = () => {},
    fetch: f = fetch,
    recall = () => "",
    past = () => null,
    vendor = null,
  }) {
    this.vendor = vendor ?? (/openrouter\.ai/.test(url) ? "openrouter" : null);
    this.blind = false; // it said that it takes no pictures
    this.recall = recall;
    this.past = past;
    this.tuned = { max_tokens: TOKENS, temperature: 0.2, stream_options: { include_usage: true } };
    this.model = model;
    this.url = url.replace(/\/$/, "");
    this.system = systemPrompt;
    this.runTool = runTool;
    this.key = key;
    this.envKey = envKey;
    this.routing = freeOnly ? { provider: { max_price: { prompt: 0, completion: 0, request: 0, image: 0 } } } : {};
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
    if ("stream_options" in this.tuned && /stream_options|include_usage/.test(why)) {
      delete this.tuned.stream_options;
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
    if (LOOPBACK.test(this.url)) {
      const url = new URL(this.url);
      return new Promise((resolve) => {
        const socket = connect({ host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port) || (url.protocol === "https:" ? 443 : 80) });
        const finish = (ready) => { socket.destroy(); resolve(ready); };
        socket.once("connect", () => finish(true));
        socket.once("error", () => finish(false));
        socket.setTimeout(1000, () => finish(false));
      });
    }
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
    let served;
    let used = null;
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
          body: JSON.stringify({ model: this.model, ...this.tuned, ...this.routing, stream: true, tools, ...(more ? {} : { tool_choice: "none" }), messages: messages.map(({ shown, ...m }) => m) }),
        });
        if (r.status === 400 || r.status === 404 || r.status === 415 || r.status === 422) {
          const why = await r.text();
          if (r.status === 400 && this.retune(why)) continue;
          // A model without eyes: the pictures of his tools are taken out again, and it goes on without.
          if (messages.some((m) => m.shown) && /image|vision|multimodal|modalit|content.{0,40}string/i.test(why)) {
            this.blind = true;
            for (let i = messages.length - 1; i >= 0; i--) if (messages[i].shown) messages.splice(i, 1);
            messages.push({ role: "user", content: BLIND });
            continue;
          }
          throw httpFailure(r, why, refusal(r.status, why));
        }
        if (!r.ok) {
          const detail = await r.text();
          throw httpFailure(r, detail, refusal(r.status, detail));
        }
        const res = await openAiMessage(r, (t) => {
          firstToken ??= Date.now() - at;
          said += t;
          onEvent({ type: "text", text: t });
        });
        served = res.model || served;
        used = plus(used, openAiUse(res.usage, this.vendor, served, LOOPBACK.test(this.url)));
        const msg = res.choices?.[0]?.message;
        if (!msg) throw new Error("the provider returned an empty response");
        messages.push(msg);
        const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
        if (!calls.length || !more) {
          if (res.choices[0].finish_reason === "length") said += " …";
          break;
        }
        const seen = [];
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
          messages.push({ role: "tool", tool_call_id: call.id, content: asText(out, this.blind) });
          if (out?.image && !this.blind) seen.push(...[out.image].flat());
        }
        // A tool's answer holds only words in this way of speaking: its pictures follow as a message.
        if (seen.length) messages.push({ role: "user", shown: true, content: openAiContent("(The pictures from the tool above, in their order.)", seen.map((i) => ({ kind: "image", mimeType: i.mimeType, dataBase64: i.data }))) });
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said || "Done." });
      return { ok: true, model: served, text: said, used, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (this.ctl.signal.aborted) return { ok: false, stopped: true, used };
      return { ok: false, ...failureFields(e), used };
    } finally {
      this.ctl = null;
    }
  }

  /** Fresh eyes: one question about pictures, without the conversation and without tools. */
  async look({ system, text, images }) {
    if (this.blind) return null;
    const key = await this.resolveKey();
    const { stream_options, ...tuned } = this.tuned;
    const signal = this.ctl ? AbortSignal.any([this.ctl.signal, AbortSignal.timeout(LOOK)]) : AbortSignal.timeout(LOOK);
    const r = await this.fetch(`${this.url}/chat/completions`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: this.model, ...tuned, ...this.routing, messages: [{ role: "system", content: system }, { role: "user", content: openAiLook(text, images) }] }),
    });
    if (!r.ok) throw new Error(`the provider answered ${r.status}`);
    const res = await r.json();
    return { text: res.choices?.[0]?.message?.content || "", used: openAiUse(res.usage, this.vendor, res.model || this.model, LOOPBACK.test(this.url)) };
  }
}
