// This computer on the person's Loki account: whether it is, putting it there
// and taking it off, all in Virgil's window. Loki's agent (distro/modules/loki.nix)
// does the work that Loki sends here; `tlonix-loki` holds the one way to join.
// Virgil runs it, shows the code it gives and opens the page where the person
// types it. He never sees the key it collects.
//
// Whether the computer is connected is always looked up, never remembered.

import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { onPath } from "./webapps.mjs";

const UNIT = "loki-agent.service";
const LOKI = "https://loki.orangecat.ch";
const execute = promisify(execFile);
const plain = async (cmd, args) => (await execute(cmd, args, { timeout: 10_000 })).stdout;

export class LokiHere {
  /** open(url): Loki's page, in its own window. changed(view): asked, joined or left. */
  constructor({ open, changed = () => {}, log = () => {}, run = plain, start = spawn, find = onPath, home = homedir(), fetch: f = (...a) => fetch(...a), patience = 20_000 }) {
    Object.assign(this, { open, changed, log, run, start, find, home, fetch: f, patience });
    this.asking = null; // { code, page, stop } while a code waits for the person
    this.trouble = "";
  }

  /** { agent, key, running, known, name, code?, page?, trouble? }. known: true, false, or null when Loki does not answer. */
  async view() {
    const key = (await readFile(join(this.home, ".config/loki/fleet-runner-token"), "utf8").catch(() => "")).trim();
    const unit = Object.fromEntries(
      (await this.run("systemctl", ["--user", "show", UNIT, "-p", "LoadState", "-p", "ActiveState", "-p", "Environment"]).catch(() => "")).split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    );
    const url = /(?:^|\s)"?LOKI_WEB_URL=(https?:\/\/[^\s"]+)/.exec(unit.Environment ?? "")?.[1] ?? LOKI;
    let [known, name] = [null, ""];
    if (key) {
      try {
        const r = await this.fetch(`${url}/api/agent/register`, { headers: { authorization: `Bearer ${key}` }, redirect: "error", signal: AbortSignal.timeout(8000) });
        if (r.ok) [known, name] = [true, String((await r.json())?.user?.name ?? "").slice(0, 80)];
        else if (r.status === 401) known = false;
      } catch {
        // No network, or Loki is away: not known, which is said as it is.
      }
    }
    const { asking } = this;
    return { agent: unit.LoadState === "loaded", key: Boolean(key), running: unit.ActiveState === "active", known, name, ...(asking?.code ? { code: asking.code, page: asking.page } : {}), ...(this.trouble ? { trouble: this.trouble } : {}) };
  }

  /** Shows a code and waits, in the background, for the person's yes in Loki. */
  async connect() {
    const v = await this.view();
    if (v.code || (v.key && v.known !== false && v.running)) return { ...v, said: inWords(v) };
    if (v.key && v.known && v.agent) {
      // On the account already; its part here had only stopped.
      await this.run("systemctl", ["--user", "restart", UNIT]);
      const now = await this.view();
      return { ...now, said: inWords(now) };
    }
    const cli = await this.find("tlonix-loki");
    if (!v.agent || !cli) return { ...v, missing: true, said: "The part of Tlonix that lets Loki work on this computer is not here yet." };
    this.asking?.stop();
    this.trouble = "";
    const p = this.start(cli, ["sign-in"], { stdio: ["ignore", "pipe", "pipe"] });
    const mine = (this.asking = { stop: () => ((mine.over = true), p.kill()) });
    let text = "";
    const code = new Promise((resolve) => {
      const heard = (d) => {
        text = (text + d).slice(-4000);
        const m = /Code: (\S+)[\s\S]*?(https?:\/\/\S+)\s/.exec(text);
        if (m && !mine.code) resolve(Object.assign(mine, { code: m[1], page: m[2] }));
      };
      p.stdout.on("data", heard);
      p.stderr.on("data", heard);
      const ended = (worked) => {
        if (this.asking === mine) this.asking = null;
        if (!worked && !mine.over) this.trouble = "This computer was not connected: the code was not used in time, or Loki did not answer. Try again.";
        this.log(`joining Loki: ${worked ? "joined" : mine.over ? "stopped" : "not joined"}`);
        resolve(null);
        void this.tell();
      };
      p.once("error", () => ended(false));
      p.once("close", (c) => ended(c === 0));
    });
    const timer = setTimeout(() => mine.code || p.kill(), this.patience);
    const got = await code;
    clearTimeout(timer);
    if (got) {
      await this.open(got.page).catch((e) => this.log(`Loki's page: ${e.message}`));
      await this.tell();
    }
    const now = await this.view();
    return { ...now, said: inWords(now) };
  }

  stop() {
    this.asking?.stop();
    this.trouble = "";
  }

  /** Takes this computer off the account: the agent stops and the key is gone. */
  async disconnect() {
    this.stop();
    const cli = await this.find("tlonix-loki");
    if (!cli) throw new Error("the part that takes this computer off comes with the next start of the computer");
    await this.run(cli, ["sign-out"]);
    await this.tell();
    const v = await this.view();
    return { ...v, said: inWords(v) };
  }

  async tell() {
    this.changed(await this.view());
  }
}

/** The state in one or two sentences, the same in the chat and in Settings. */
export function inWords(v) {
  const as = v.name ? ` (${v.name})` : "";
  if (v.code) return `Loki is open and asks whether to add this computer. It shows this code: ${v.code}. Say yes there (if it asks for the code, type it). I notice by myself when it is done.`;
  if (v.trouble) return v.trouble;
  if (!v.key) return "This computer is not on your Loki account.";
  if (v.known === false) return "This computer was on your Loki account, but Loki no longer accepts it. Connect it again.";
  if (!v.running) return `This computer is on your Loki account${as}, but the part that does the work is not running.`;
  if (v.known === null) return "This computer is set up for your Loki account and running. Loki does not answer just now, so I cannot say more.";
  return `This computer is on your Loki account${as} and ready for work. There is nothing more to do.`;
}

/** "Connect this computer to my Loki", said plainly enough to act on without a model: "connect", "ask" or null. */
export function lokiWish(text) {
  const t = String(text).toLowerCase().trim().replace(/[.!?\s]+$/, "").replace(/^(?:hey |hi |ok )?(?:virgil[,:]? )?(?:(?:can|could|would) you )?(?:please )?/, "").replace(/ please$/, "");
  const it = "(?:this|my|the) (?:computer|laptop|pc|machine)";
  const there = "(?:to|with|on) (?:my |the )?loki(?: account)?";
  if (new RegExp(`^(?:connect|link|add|join) ${it} ${there}$`).test(t)) return "connect";
  if (new RegExp(`^is ${it} (?:already )?(?:connected |linked )?${there}(?: already)?$`).test(t)) return "ask";
  return null;
}
