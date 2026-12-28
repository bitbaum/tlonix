// Which model answers, as the person chose it in the window. "" is automatic:
// what the machine's configuration says (provider.mjs). "local:<id>" is a model
// fetched to this computer (../think.mjs); if it fails, nothing is asked online
// in its place. The vendors a key may
// be for, their addresses and the check of a key are @bitbaum/ai-kit's; the
// key itself is kept in the person's keyring and never written to a file.

import { execFile, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { BYOK_VENDORS, byokVendor, isByokConfig } from "@bitbaum/ai-kit/byok";
import { probeByokKey } from "@bitbaum/ai-kit/byok-probe";
import { AnthropicApi, keyringKey } from "./anthropic.mjs";
import { ClaudeCli } from "./claude-cli.mjs";
import { Ollama } from "./ollama.mjs";
import { OpenAiCompat } from "./openai-compat.mjs";
import { Falls } from "./falls.mjs";
import { ChatGptPlan } from "./plan.mjs";
import { freeChain } from "@bitbaum/ai-kit";
import { Fixed } from "./provider.mjs";

const PLAN = /^chatgpt:[\w.:-]{1,80}$/; // a model of the person's ChatGPT plan (chatgpt.mjs)
const KEYED = /^key:([a-z]+):(.{1,120})$/; // a model a key of the person's opens, at that company
const MOST = 12; // models kept for one key
const isFree = (id) => /^key:openrouter:.*(:free|openrouter\/free)$/.test(id);
// Free models change from week to week. Those our own products were seen to work with come first.
const PROVEN = freeChain().find((p) => p.id === "openrouter")?.models ?? [];
export const ranked = (list) => list.toSorted((a, b) => (PROVEN.indexOf(a.id) + 1 || 99) - (PROVEN.indexOf(b.id) + 1 || 99));
const CLAUDE = { "claude:haiku": "haiku", "claude:sonnet": "sonnet", "claude:opus": "opus" };
// What a key is for: thinking ("own") or hearing ("speech", ../speech.mjs).
const slot = (vendor, use = "own") => `${use}-${vendor}`;

function secretTool(args, input) {
  return new Promise((resolve, reject) => {
    const p = spawn("secret-tool", args, { stdio: ["pipe", "ignore", "ignore"] });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("the keyring did not take the key"))));
    p.stdin.on("error", () => {});
    p.stdin.end(input ?? "");
  });
}
/** Something else of Virgil's in the keyring, under a name of its own. */
export const secret = (name, label) => ({
  // null: there is none. A keyring that is locked or does not answer throws:
  // that is not the same, and nothing may be written over what is in there.
  read: () =>
    new Promise((resolve, reject) =>
      execFile("secret-tool", ["lookup", "service", "tlonix-guide", "provider", name], { timeout: 5000 }, (err, stdout, stderr) => {
        if (!err) return resolve(String(stdout).trim() || null);
        if (err.code === 1 && !String(stderr).trim()) return resolve(null);
        reject(new Error("the keyring of this computer does not open"));
      }),
    ),
  store: (text) => secretTool(["store", `--label=Virgil: ${label}`, "service", "tlonix-guide", "provider", name], text),
  clear: () => secretTool(["clear", "service", "tlonix-guide", "provider", name]).catch(() => {}),
});
export const keyring = {
  read: (vendor, use) => keyringKey(slot(vendor, use)),
  store: (vendor, key, use) => secretTool(["store", `--label=Virgil: ${byokVendor(vendor).label} key`, "service", "tlonix-guide", "provider", slot(vendor, use)], key),
  clear: (vendor, use) => secretTool(["clear", "service", "tlonix-guide", "provider", slot(vendor, use)]).catch(() => {}),
};

/**
 * The provider the service talks to. `base()` makes the automatic one;
 * `shared` is what every provider needs (systemPrompt, runTool, recall, log);
 * `local` the models on this computer (../think.mjs) and `small` what a small
 * model is told instead (systemPrompt, hint); `given` what automatic means here,
 * for the window: [{ kind, model, pays }], in the order they are asked;
 * `chatgpt` the sign-in with a ChatGPT plan, and `claude.plan()` says which
 * plan Claude Code is on. A plan is paid for already, so it goes before a key.
 */
export class Chosen {
  constructor({ file, base, shared, claude, chatgpt = null, local = null, small = {}, given = [], keys = keyring, probe = probeByokKey }) {
    Object.assign(this, { file, base, shared, claude, chatgpt, local, small, given, keys, probe });
    this.saved = { pick: "", own: null, keys: {}, plan: [] }; // own: the key used last, { vendor, model }; keys: { vendor: [models] }; plan: the models of the ChatGPT plan
    this.claudeOn = ""; // the Claude plan, once it was asked
    this.p = null;
    this.served = null;
  }
  async load() {
    const s = await readFile(this.file, "utf8").then(JSON.parse).catch(() => null);
    const own = s?.own && byokVendor(s.own.vendor) && typeof s.own.model === "string" ? { vendor: s.own.vendor, model: s.own.model } : null;
    const plan = this.chatgpt && Array.isArray(s?.plan) ? s.plan.filter((m) => PLAN.test(`chatgpt:${m?.id}`) && typeof m.name === "string") : [];
    // Until 28 December 2026 there was room for one key; that one is the first of them.
    const all = s?.keys && typeof s.keys === "object" ? s.keys : own ? { [own.vendor]: [own.model] } : {};
    const keys = Object.fromEntries(Object.entries(all).filter(([v, l]) => byokVendor(v) && Array.isArray(l)).map(([v, l]) => [v, l.filter((m) => KEYED.test(`key:${v}:${m}`)).slice(0, 40)]));
    this.saved = { pick: "", own, keys, plan };
    const pick = s?.pick === "own" && own ? `key:${own.vendor}:${own.model}` : s?.pick;
    this.saved = { ...this.saved, pick: this.choices().includes(pick) ? pick : "" };
    this.make();
    return this;
  }
  choices() {
    return [...(this.claude ? Object.keys(CLAUDE) : []), ...(this.saved.plan ?? []).map((m) => `chatgpt:${m.id}`), ...Object.entries(this.saved.keys).flatMap(([v, l]) => l.map((m) => `key:${v}:${m}`)), ...(this.local?.ready ?? []).map((id) => `local:${id}`)];
  }
  /** Signed in with ChatGPT: its models are here, and the first is used, for that is what the press was for. */
  async planIn(models) {
    if (!models.length) throw new Error("this ChatGPT plan offers no model to other programs");
    const keeps = models.some((m) => `chatgpt:${m.id}` === this.saved.pick);
    await this.save({ ...this.saved, plan: models, pick: keeps ? this.saved.pick : `chatgpt:${models[0].id}` });
  }
  /** What the plan has now. A pick it lost falls back to automatic. */
  async planHas(models) {
    if (JSON.stringify(models) === JSON.stringify(this.saved.plan)) return;
    const { pick } = this.saved;
    await this.save({ ...this.saved, plan: models, pick: PLAN.test(pick) && !models.some((m) => `chatgpt:${m.id}` === pick) ? "" : pick });
  }
  /** Asked when the window opens, not at every view: Claude Code takes a moment to say it. */
  async askPlans() {
    this.claudeOn = (await this.claude?.plan?.()) || "";
  }
  /** The plan that could do what a key is paying for now. */
  get instead() {
    if (!this.saved.pick.startsWith("key:") || isFree(this.saved.pick)) return null;
    return this.saved.plan?.length ? `chatgpt:${this.saved.plan[0].id}` : this.claudeOn ? "claude:opus" : null;
  }
  /** The model on this computer that is picked, if one is. */
  get localModel() {
    const { pick } = this.saved;
    return pick.startsWith("local:") ? this.local?.model(pick.slice(6)) : undefined;
  }
  /** The engine rests when nothing it holds is picked or on its way. */
  settle() {
    if (this.local && !this.localModel && !this.local.job) this.local.rest();
  }
  make() {
    this.p?.stop();
    this.p?.close?.();
    this.settle();
    const { pick } = this.saved;
    const [, company, model] = KEYED.exec(pick) ?? [];
    if (company) {
      const vendor = byokVendor(company);
      const ask = (m) => (company === "anthropic" ? new AnthropicApi({ ...this.shared, model: m, key: () => this.keys.read(company) }) : new OpenAiCompat({ ...this.shared, model: m, key: () => this.keys.read(company), url: vendor.baseUrl, vendor: company }));
      const others = isFree(pick) ? this.saved.keys.openrouter.filter((m) => m !== model && isFree(`key:openrouter:${m}`)) : [];
      this.p = new Fixed(`own:${company}`, others.length ? new Falls([model, ...others], ask, { log: this.shared.log }) : ask(model));
    } else if (this.localModel) {
      // `call` starts the engine and asks it on the port it got, whatever the address says.
      const model = new Ollama({ ...this.shared, ...this.small, model: this.localModel.tag, fetch: this.local.call });
      model.close = async () => {}; // a new conversation keeps the model loaded; settle() ends it
      this.p = new Fixed("local", model);
    } else if (PLAN.test(pick) && this.chatgpt) this.p = new Fixed("chatgpt", new ChatGptPlan({ ...this.shared, account: this.chatgpt, model: pick.slice(8) }));
    else if (CLAUDE[pick] && this.claude) this.p = new Fixed("claude-cli", new ClaudeCli({ ...this.shared, ...this.claude, model: CLAUDE[pick] }));
    else this.p = this.base();
  }
  async save(next) {
    this.saved = next;
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(next) + "\n", { mode: 0o600 });
    this.served = null;
    this.make();
    await this.p.pick?.(); // which one automatic means now, before anyone asks its name
  }
  async pick(id) {
    if (!(id === "" || this.choices().includes(id))) throw new Error("that model is not one of the choices");
    const [, vendor, model] = KEYED.exec(id) ?? [];
    await this.save({ ...this.saved, pick: id, ...(vendor ? { own: { vendor, model } } : {}) });
  }
  /** Another model for one answer: nothing is saved, and giveBack() ends it. */
  async lend(id) {
    if (!this.choices().includes(id)) throw new Error("that model is not one of the choices");
    this.lent ??= { saved: this.saved, served: this.served };
    this.saved = { ...this.saved, pick: id };
    this.make();
    await this.p.pick?.();
  }
  giveBack() {
    if (!this.lent) return;
    const { saved, served } = this.lent;
    this.lent = null;
    [this.saved, this.served] = [saved, served];
    this.make();
  }
  /** The key as typed, or, for an empty field, the one in the keyring for that company. */
  async key(vendor, typed) {
    const key = String(typed || "") || (this.saved.keys[vendor] && (await this.keys.read(vendor))) || "";
    if (!key) throw new Error("the key is not in the keyring any more; paste it again");
    return key;
  }
  async check(vendor, typed) {
    if (!byokVendor(vendor)) throw new Error("that company is not on the list");
    const r = await this.probe(vendor, await this.key(vendor, typed));
    return { ok: r.ok, models: r.models, suggested: r.suggested, message: r.message, reachable: r.status !== null };
  }
  async own({ vendor, key: typed, model }) {
    if (!byokVendor(vendor)) throw new Error("that company is not on the list");
    const key = await this.key(vendor, typed);
    if (!isByokConfig({ vendor, apiKey: key, model })) throw new Error("that does not look like a key");
    // Asked again here: what is saved is a key that works and a model it may use.
    // With no answer at all (status null) it is saved as the person wants it.
    const r = await this.probe(vendor, key);
    if (!r.ok && r.status !== null) throw new Error(r.message || "that key was not accepted");
    if (r.ok && r.models?.length && !r.models.includes(model)) throw new Error("this key cannot use that model");
    if (typed) await this.keys.store(vendor, key);
    await this.add(vendor, [model]);
  }
  /** Models one key opens, the first of them used at once. The keys of other companies stay. */
  async add(vendor, models) {
    const had = this.saved.keys[vendor] ?? [];
    const list = [...new Set([...models, ...had])].slice(0, Math.max(MOST, models.length));
    await this.save({ ...this.saved, keys: { ...this.saved.keys, [vendor]: list }, pick: `key:${vendor}:${models[0]}`, own: { vendor, model: models[0] } });
  }
  /** Signed in at OpenRouter: its free models, the proven ones first. */
  async free(key, list) {
    const ids = ranked(list.filter((m) => m.input === 0 && m.output === 0)).map((m) => m.id);
    if (!ids.length) throw new Error("OpenRouter offers no free model just now");
    await this.keys.store("openrouter", key);
    await this.add("openrouter", ids.slice(0, 20));
  }
  /**
   * Free models come and go: what is in the list now stands in the menu, and a
   * pick that is gone falls back to automatic. A key that lies in the keyring
   * without its models (from another start) gets them too; the pick stays.
   */
  async freeNow(list) {
    const had = this.saved.keys.openrouter;
    if (!had && !(await this.keys.read("openrouter"))) return;
    const free = ranked(list.filter((m) => m.input === 0 && m.output === 0)).map((m) => m.id).slice(0, 20);
    if (!free.length) return;
    const now = [...free, ...(had ?? []).filter((m) => !isFree(`key:openrouter:${m}`))];
    if (JSON.stringify(now) === JSON.stringify(had)) return;
    const { pick } = this.saved;
    await this.save({ ...this.saved, keys: { ...this.saved.keys, openrouter: now }, pick: isFree(pick) && !now.includes(pick.slice(15)) ? "" : pick });
  }
  /** Whether there is a key at OpenRouter, so that its list is asked for at all. */
  async hasFree() {
    return Boolean(this.saved.keys.openrouter || (await this.keys.read("openrouter").catch(() => null)));
  }
  async forgetKey(vendor = this.saved.own?.vendor) {
    if (!vendor) return;
    await this.keys.clear(vendor);
    const { [vendor]: _, ...keys } = this.saved.keys;
    const [next] = Object.entries(keys);
    await this.save({ ...this.saved, keys, own: this.saved.own?.vendor === vendor ? (next ? { vendor: next[0], model: next[1][0] } : null) : this.saved.own, pick: this.saved.pick.startsWith(`key:${vendor}:`) ? "" : this.saved.pick });
  }
  view() {
    const { pick, own, keys } = this.saved;
    return {
      name: this.name,
      pick,
      kept: own,
      keys: Object.entries(keys).map(([vendor, models]) => ({ vendor, models })),
      given: this.claudeOn ? this.given.toSorted((a, b) => (a.pays ? 2 : a.kind === "claude-cli" ? 1 : 0) - (b.pays ? 2 : b.kind === "claude-cli" ? 1 : 0)) : this.given,
      claudePlan: this.claudeOn,
      chatgpt: this.chatgpt && { ...this.chatgpt.state(), models: this.saved.plan ?? [] },
      instead: this.instead,
      // The key stays in the keyring; the window only learns there is one.
      own: pick.startsWith("key:") && own ? { ...own, key: "" } : null,
      served: this.served,
      choices: this.choices(),
      vendors: BYOK_VENDORS.map(({ id, label, keyUrl, keyHint, modelExample }) => ({ id, label, keyUrl, keyHint, modelExample })),
    };
  }
  get name() {
    return this.p.name;
  }
  warm() {
    this.p.warm();
  }
  async ask(...a) {
    const r = await this.p.ask(...a);
    if (r.model) this.served = r.model;
    return r;
  }
  look(q) {
    return this.p.look(q);
  }
  stop() {
    this.p.stop();
  }
  /** Another conversation: what was said in the last one is not carried over. */
  fresh() {
    this.make();
  }
  async close() {
    await this.p.close?.();
    this.local?.rest();
  }
}
