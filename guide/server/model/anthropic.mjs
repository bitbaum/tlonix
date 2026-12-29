// Your own API key, kept in your keyring (the Secret Service: KWallet on
// Plasma), never in a file the guide writes. Stored once with:
//
//   secret-tool store --label="Virgil: Anthropic API key" service tlonix-guide provider anthropic
//
// and used with the model you name (tlonix.guide.provider.model). What you
// say then goes to that provider's servers; nothing is sent without a key.
// The model gets the same six catalogue tools; the guide service runs them.

import { Limits, LOOK, PAST, TOKENS } from "./limits.mjs";
import { anthropicMessage, failureFields, httpFailure } from "./sse.mjs";
import { anthropicUse, plus } from "./used.mjs";
import { execFile } from "node:child_process";
import { anthropicContent, anthropicLook } from "./attachments.mjs";
import { TOOLS } from "./tools.mjs";

export function keyringKey(provider = "anthropic") {
  return new Promise((resolve) => {
    execFile("secret-tool", ["lookup", "service", "tlonix-guide", "provider", provider], { timeout: 5000 }, (err, stdout) => resolve(err ? null : String(stdout).trim() || null));
  });
}

export class AnthropicApi {
  constructor({ model, systemPrompt, runTool, key = keyringKey, url = "https://api.anthropic.com", log = () => {}, fetch: f = fetch, recall = () => "", past = () => null }) {
    this.recall = recall;
    this.past = past;
    this.model = model;
    this.system = systemPrompt;
    this.runTool = runTool;
    this.key = key;
    this.url = url.replace(/\/$/, "");
    this.log = log;
    this.fetch = f;
    this.history = [];
    this.search = true;
    this.ctl = null;
  }

  async available() {
    return Boolean(this.model && (await this.key()));
  }

  warm() {}

  stop() {
    this.ctl?.abort();
  }

  async ask(text, onEvent, attachments = [], beside = "") {
    const at = Date.now();
    const key = await this.key();
    if (!key || !this.model) return { ok: false, error: "no API key in the keyring, or no model named" };
    let firstToken = null;
    let firstTool = null;
    let said = "";
    let used = null;
    let served;
    // The whole conversation as it stands, from where it is kept; without one
    // (a question outside any conversation), what was said here lately.
    const past = this.past(PAST);
    const messages = [...(past ?? this.history.slice(-8)), { role: "user", content: anthropicContent((past ? "" : this.recall(!this.history.length)) + text + beside, attachments) }];
    // Anthropic searches the open web itself, for the person's key (a cent a
    // search, at most five in a round); pages are read here either way.
    let search = this.search;
    const ours = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
    const tools = () => (search ? [...ours.filter((t) => t.name !== "search_web"), { type: "web_search_20250305", name: "web_search", max_uses: 5 }] : ours);
    this.ctl = new AbortController();
    try {
      const limits = new Limits();
      for (;;) {
        const more = limits.next();
        const r = await this.fetch(`${this.url}/v1/messages`, {
          method: "POST",
          signal: this.ctl.signal,
          headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: this.model, max_tokens: TOKENS, system: this.system, tools: tools(), ...(more ? {} : { tool_choice: { type: "none" } }), stream: true, messages }),
        });
        // Switched off for this key, or not known to this model: then our own.
        if (r.status === 400 && search) {
          const why = await r.text();
          if (/web.?search/i.test(why)) {
            this.search = search = false;
            this.log("the model's own web search is not available with this key");
            continue;
          }
          throw new Error(`the provider answered 400: ${why.slice(0, 200)}`);
        }
        if (!r.ok) throw httpFailure(r, await r.text());
        const res = await anthropicMessage(r, (t) => {
          firstToken ??= Date.now() - at;
          said += t;
          onEvent({ type: "text", text: t });
        });
        served = res.model || served;
        used = plus(used, anthropicUse(res.usage, served ?? this.model));
        const blocks = res.content || [];
        messages.push({ role: "assistant", content: blocks });
        const results = [];
        for (const b of blocks) {
          if (b.type === "server_tool_use") onEvent({ type: "tool", name: "search_web", input: b.input });
          else if (b.type === "web_search_tool_result") onEvent({ type: "found", urls: (Array.isArray(b.content) ? b.content : []).map((x) => x.url) });
          else if (b.type === "tool_use" && res.stop_reason === "max_tokens" && b === blocks.at(-1)) {
            // Cut off in the middle: half a report, or half an order, is not carried out.
            results.push({ type: "tool_result", tool_use_id: b.id, is_error: true, content: "This was cut off before its end, so nothing was done. Say it again, shorter." });
          } else if (b.type === "tool_use") {
            limits.call(b.name, b.input);
            firstTool ??= Date.now() - at;
            onEvent({ type: "tool", name: b.name, input: b.input });
            let out;
            try {
              out = await this.runTool(b.name, b.input || {});
            } catch (e) {
              out = { error: e.message };
            }
            if (out?.image) {
              const { image, ...rest } = out;
              results.push({ type: "tool_result", tool_use_id: b.id, content: [...[image].flat().map((i) => ({ type: "image", source: { type: "base64", media_type: i.mimeType, data: i.data } })), { type: "text", text: JSON.stringify(rest) }] });
            } else results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out) });
          }
        }
        if (res.stop_reason === "pause_turn" && more) continue;
        if (res.stop_reason === "max_tokens" && !results.length) said += " …";
        if (!["tool_use", "max_tokens"].includes(res.stop_reason) || !results.length || !more) break;
        messages.push({ role: "user", content: results });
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
    const key = await this.key();
    const signal = this.ctl ? AbortSignal.any([this.ctl.signal, AbortSignal.timeout(LOOK)]) : AbortSignal.timeout(LOOK);
    const r = await this.fetch(`${this.url}/v1/messages`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: this.model, max_tokens: 4000, system, messages: [{ role: "user", content: anthropicLook(text, images) }] }),
    });
    if (!r.ok) throw new Error(`the provider answered ${r.status}`);
    const res = await r.json();
    return { text: (res.content || []).map((b) => b.text || "").join(""), used: anthropicUse(res.usage, this.model) };
  }
}
