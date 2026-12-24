// Your own API key, kept in your keyring (the Secret Service: KWallet on
// Plasma), never in a file the guide writes. Stored once with:
//
//   secret-tool store --label="Virgil: Anthropic API key" service tlonix-guide provider anthropic
//
// and used with the model you name (tlonix.guide.provider.model). What you
// say then goes to that provider's servers; nothing is sent without a key.
// The model gets the same six catalogue tools; the guide service runs them.

import { execFile } from "node:child_process";
import { anthropicContent } from "./attachments.mjs";
import { TOOLS } from "./tools.mjs";

export function keyringKey(provider = "anthropic") {
  return new Promise((resolve) => {
    execFile("secret-tool", ["lookup", "service", "tlonix-guide", "provider", provider], { timeout: 5000 }, (err, stdout) => resolve(err ? null : String(stdout).trim() || null));
  });
}

export class AnthropicApi {
  constructor({ model, systemPrompt, runTool, key = keyringKey, url = "https://api.anthropic.com", log = () => {}, fetch: f = fetch, recall = () => "" }) {
    this.recall = recall;
    this.model = model;
    this.system = systemPrompt;
    this.runTool = runTool;
    this.key = key;
    this.url = url.replace(/\/$/, "");
    this.log = log;
    this.fetch = f;
    this.history = [];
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
    const messages = [...this.history.slice(-8), { role: "user", content: anthropicContent(this.recall(!this.history.length) + text + beside, attachments) }];
    const tools = TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
    this.ctl = new AbortController();
    try {
      for (let round = 0; round < 4; round++) {
        const r = await this.fetch(`${this.url}/v1/messages`, {
          method: "POST",
          signal: this.ctl.signal,
          headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: this.model, max_tokens: 600, system: this.system, tools, messages }),
        });
        if (!r.ok) throw new Error(`the provider answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
        const res = await r.json();
        const blocks = res.content || [];
        messages.push({ role: "assistant", content: blocks });
        const results = [];
        for (const b of blocks) {
          if (b.type === "text" && b.text) {
            firstToken ??= Date.now() - at;
            said += b.text;
            onEvent({ type: "text", text: b.text });
          } else if (b.type === "tool_use") {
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
              results.push({ type: "tool_result", tool_use_id: b.id, content: [{ type: "image", source: { type: "base64", media_type: image.mimeType, data: image.data } }, { type: "text", text: JSON.stringify(rest) }] });
            } else results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out) });
          }
        }
        if (res.stop_reason !== "tool_use" || !results.length) break;
        messages.push({ role: "user", content: results });
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said || "Done." });
      return { ok: true, model: this.model, text: said, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (this.ctl.signal.aborted) return { ok: false, stopped: true };
      return { ok: false, error: e.message };
    } finally {
      this.ctl = null;
    }
  }
}
