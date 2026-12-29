// Thinking on the person's ChatGPT plan (chatgpt.mjs signs in): OpenAI's
// Responses API, in the narrower form it takes for plans. What differs from a
// key (openai-compat.mjs): nothing is stored there, so all that was said goes
// along each time; the tools come in one group; and an answer counts only when
// "response.completed" was read, for a limit can arrive in the middle.

import { openAiContent, openAiLook } from "./attachments.mjs";
import { USAGE } from "./chatgpt.mjs";
import { Limits, LOOK, PAST } from "./limits.mjs";
import { events, failureFields, httpFailure } from "./sse.mjs";
import { asText, TOOLS } from "./tools.mjs";
import { planUse, plus } from "./used.mjs";

const SAID = {
  subscription_sharing_usage_limit_exceeded: `your ChatGPT plan, or the share of it that Virgil may take, is used up for now. You see and change it at ${USAGE}, and other models are under Models`,
  subscription_sharing_user_not_eligible: "this ChatGPT account cannot be used in other programs; its workspace may not allow it. Other models are under Models",
  subscription_sharing_invalid_user: "ChatGPT no longer takes this sign-in: sign out and in again under Models",
};
const LATER = new Set(["subscription_sharing_usage_unavailable", "subscription_sharing_user_unavailable"]);
const fail = (code, message, status) => Object.assign(new Error(SAID[code] ?? `ChatGPT answered ${status || "with an error"}: ${String(message || code || "no reason given").slice(0, 200)}`), { code, status, detail: message, later: status === 503 || LATER.has(code) });

const PARTS = { text: (p) => ({ type: "input_text", text: p.text }), image_url: (p) => ({ type: "input_image", image_url: p.image_url.url }) };
const parts = (content) => (typeof content === "string" ? content : content.map((p) => PARTS[p.type](p)));
const GROUP = {
  type: "namespace",
  name: "virgil",
  description: "What Virgil can do on this computer.",
  tools: TOOLS.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.inputSchema, strict: false })),
};
// Nothing is kept there, so what goes back carries no number of theirs.
const again = ({ id, status, ...item }) => item;

export class ChatGptPlan {
  constructor({ account, model, systemPrompt, runTool, recall = () => "", past = () => null, log = () => {}, fetch: f = (...a) => fetch(...a), pause = 2000 }) {
    Object.assign(this, { account, model, system: systemPrompt, runTool, recall, past, log, fetch: f, pause });
    this.history = [];
    this.ctl = null;
  }
  async available() {
    return (await this.account.view()).signedIn;
  }
  warm() {}
  stop() {
    this.ctl?.abort();
  }

  /** One round: { items, usage, model, cut }. `text` hears each piece. */
  async round(body, signal, text = () => {}) {
    for (let tries = 0; ; tries++) {
      let heard = false;
      try {
        return await this.once(body, signal, (t) => ((heard = true), text(t)));
      } catch (e) {
        // Once more when the token had run out, or when they could not look just then.
        if (tries || heard || signal.aborted || !(e.status === 401 || e.later)) throw e;
        if (e.status === 401) this.account.tokens.clear();
        else await new Promise((r) => setTimeout(r, this.pause));
      }
    }
  }
  async once(body, signal, text) {
    const r = await this.fetch(`${this.account.api}/responses`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${await this.account.token()}` },
      body: JSON.stringify({ model: this.model, store: false, stream: true, include: ["reasoning.encrypted_content"], ...body }),
    });
    if (!r.ok) {
      const why = await r.json().catch(() => ({}));
      throw httpFailure(r, JSON.stringify(why), fail(why.error?.code, why.error?.message ?? why.detail, r.status));
    }
    const items = [];
    for await (const ev of events(r.body)) {
      if (ev.type === "response.output_text.delta") text(ev.delta);
      else if (ev.type === "response.output_item.done") items[ev.output_index ?? items.length] = ev.item;
      else if (ev.type === "error") throw fail(ev.code ?? ev.error?.code, ev.message ?? ev.error?.message);
      else if (ev.type === "response.failed") throw fail(ev.response?.error?.code, ev.response?.error?.message);
      else if (ev.type === "response.completed" || ev.type === "response.incomplete") {
        const { output, usage, model } = ev.response;
        const all = items.filter(Boolean);
        return { items: all.length ? all : (output ?? []), usage, model, cut: ev.type === "response.incomplete" };
      }
    }
    throw new Error("ChatGPT broke off before the end");
  }

  async ask(text, onEvent, attachments = [], beside = "") {
    const at = Date.now();
    let [firstToken, firstTool, said, served, used] = [null, null, "", undefined, null];
    const past = this.past(PAST); // the whole conversation, from where it is kept
    const input = [...(past ?? this.history.slice(-8)), { role: "user", content: openAiContent((past ? "" : this.recall(!this.history.length)) + text + beside, attachments) }].map((m) => ({ role: m.role, content: parts(m.content) }));
    const ctl = (this.ctl = new AbortController());
    try {
      const limits = new Limits();
      for (;;) {
        const more = limits.next();
        const r = await this.round({ instructions: this.system, input, tools: [GROUP], ...(more ? {} : { tool_choice: "none" }) }, ctl.signal, (t) => {
          firstToken ??= Date.now() - at;
          said += t;
          onEvent({ type: "text", text: t });
        });
        served = r.model || served;
        used = plus(used, planUse(r.usage, served));
        input.push(...r.items.map(again));
        const calls = r.items.filter((i) => i.type === "function_call");
        if (r.cut) said += " …";
        if (!calls.length || !more || r.cut) break;
        for (const { name, call_id, arguments: args } of calls) {
          let out;
          let given = {};
          let whole = true; // half a call is not carried out
          try {
            given = args ? JSON.parse(args) : {};
          } catch {
            whole = false;
          }
          limits.call(name, given);
          firstTool ??= Date.now() - at;
          onEvent({ type: "tool", name, input: given });
          try {
            if (!whole) throw new Error("the input was cut off or is no JSON; send it again, shorter");
            out = await this.runTool(name, given);
          } catch (e) {
            out = { error: e.message };
          }
          const seen = out?.image ? [out.image].flat().map((i) => ({ type: "input_image", image_url: `data:${i.mimeType};base64,${i.data}` })) : [];
          input.push({ type: "function_call_output", call_id, output: seen.length ? [{ type: "input_text", text: asText(out, false) }, ...seen] : asText(out) });
        }
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said || "Done." });
      return { ok: true, model: served, text: said, used, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (ctl.signal.aborted) return { ok: false, stopped: true, used };
      return { ok: false, ...failureFields(e), used };
    } finally {
      this.ctl = null;
    }
  }

  /** Fresh eyes: one question about pictures, without the conversation and without tools. */
  async look({ system, text, images }) {
    const signal = this.ctl ? AbortSignal.any([this.ctl.signal, AbortSignal.timeout(LOOK)]) : AbortSignal.timeout(LOOK);
    let said = "";
    const r = await this.round({ instructions: system, input: [{ role: "user", content: parts(openAiLook(text, images)) }] }, signal, (t) => (said += t));
    return { text: said, used: planUse(r.usage, r.model || this.model) };
  }
}
