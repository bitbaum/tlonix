// Which model answers, as the person chose it in the window. "" is automatic:
// what the machine's configuration says (provider.mjs). The vendors a key may
// be for, their addresses and the check of a key are @bitbaum/ai-kit's; the
// key itself is kept in the person's keyring and never written to a file.

import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { BYOK_VENDORS, byokVendor, isByokConfig } from "@bitbaum/ai-kit/byok";
import { probeByokKey } from "@bitbaum/ai-kit/byok-probe";
import { AnthropicApi, keyringKey } from "./anthropic.mjs";
import { ClaudeCli } from "./claude-cli.mjs";
import { OpenAiCompat } from "./openai-compat.mjs";
import { Fixed } from "./provider.mjs";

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
export const keyring = {
  read: (vendor, use) => keyringKey(slot(vendor, use)),
  store: (vendor, key, use) => secretTool(["store", `--label=Virgil: ${byokVendor(vendor).label} key`, "service", "tlonix-guide", "provider", slot(vendor, use)], key),
  clear: (vendor, use) => secretTool(["clear", "service", "tlonix-guide", "provider", slot(vendor, use)]).catch(() => {}),
};

/**
 * The provider the service talks to. `base()` makes the automatic one;
 * `shared` is what every provider needs (systemPrompt, runTool, recall, log).
 */
export class Chosen {
  constructor({ file, base, shared, claude, keys = keyring, probe = probeByokKey }) {
    Object.assign(this, { file, base, shared, claude, keys, probe });
    this.saved = { pick: "", own: null }; // own: { vendor, model }
    this.p = null;
    this.served = null;
  }
  async load() {
    const s = await readFile(this.file, "utf8").then(JSON.parse).catch(() => null);
    const own = s?.own && byokVendor(s.own.vendor) && typeof s.own.model === "string" ? { vendor: s.own.vendor, model: s.own.model } : null;
    const known = typeof s?.pick === "string" && (s.pick === "own" ? own : this.choices().includes(s.pick));
    this.saved = { pick: known ? s.pick : "", own };
    this.make();
    return this;
  }
  choices() {
    return this.claude ? Object.keys(CLAUDE) : [];
  }
  make() {
    this.p?.stop();
    this.p?.close?.();
    const { pick, own } = this.saved;
    if (pick === "own" && own) {
      const opts = { ...this.shared, model: own.model, key: () => this.keys.read(own.vendor) };
      const vendor = byokVendor(own.vendor);
      this.p = new Fixed(`own:${own.vendor}`, own.vendor === "anthropic" ? new AnthropicApi(opts) : new OpenAiCompat({ ...opts, url: vendor.baseUrl }));
    } else if (CLAUDE[pick] && this.claude) this.p = new Fixed("claude-cli", new ClaudeCli({ ...this.shared, ...this.claude, model: CLAUDE[pick] }));
    else this.p = this.base();
  }
  async save(next) {
    this.saved = next;
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(next) + "\n", { mode: 0o600 });
    this.served = null;
    this.make();
  }
  async pick(id) {
    if (id !== "" && !this.choices().includes(id)) throw new Error("that model is not one of the choices");
    await this.save({ ...this.saved, pick: id });
  }
  async check(vendor, key) {
    if (!byokVendor(vendor)) throw new Error("that company is not on the list");
    const r = await this.probe(vendor, String(key || ""));
    return { ok: r.ok, models: r.models, suggested: r.suggested, message: r.message, reachable: r.status !== null };
  }
  async own({ vendor, key, model }) {
    if (!isByokConfig({ vendor, apiKey: key, model })) throw new Error("that does not look like a key");
    await this.keys.store(vendor, key);
    await this.save({ pick: "own", own: { vendor, model } });
  }
  async forgetKey() {
    if (this.saved.own) await this.keys.clear(this.saved.own.vendor);
    await this.save({ pick: "", own: null });
  }
  view() {
    const { pick, own } = this.saved;
    return {
      name: this.name,
      pick: pick === "own" ? "" : pick,
      // The key stays in the keyring; the window only learns there is one.
      own: pick === "own" && own ? { ...own, key: "" } : null,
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
  stop() {
    this.p.stop();
  }
  /** Another conversation: what was said in the last one is not carried over. */
  fresh() {
    this.make();
  }
  async close() {
    await this.p.close?.();
  }
}
