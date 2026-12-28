// This computer on the person's own page at tlonix.com: whether it is, and
// putting it there without a typed command. `tlonix account` holds the one way
// to join and the key; Virgil starts it, and it opens the page with the code
// filled in, or a phone scans the picture of that page. The yes is the
// person's, there, signed in.

import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { onPath } from "./webapps.mjs";

const execute = promisify(execFile);
const plain = async (cmd, args) => (await execute(cmd, args, { timeout: 10_000 })).stdout;

export class TlonixHere {
  /** changed(view): a code waits for the person, or no longer does. */
  constructor({ changed = () => {}, log = () => {}, run = plain, start = spawn, find = onPath, patience = 30_000 } = {}) {
    Object.assign(this, { changed, log, run, start, find, patience });
    this.asking = null; // { code } while the page waits for the person
  }

  /** { linked, name, code?, picture? }, looked up now. */
  async view() {
    const v = JSON.parse(await this.run("tlonix", ["account", "status", "--json"]));
    if (v.linked) this.asking = null;
    return { linked: v.linked === true, name: String(v.name ?? "").slice(0, 80), ...(this.asking?.code ? { code: this.asking.code, picture: this.asking.picture } : {}) };
  }

  async connect() {
    const v = await this.view();
    if (v.linked || v.code) return { ...v, said: inWords(v) };
    const cli = await this.find("tlonix");
    if (!cli) throw new Error("tlonix is not on this computer");
    this.asking?.stop();
    const p = this.start(cli, ["account", "link", "--window"], { stdio: ["ignore", "pipe", "pipe"] });
    const mine = (this.asking = { stop: () => p.kill() });
    let text = "";
    const got = await new Promise((resolve) => {
      const timer = setTimeout(() => p.kill(), this.patience);
      const heard = (d) => {
        text = (text + d).slice(-60_000);
        const code = /filled in:\s+([0-9A-Z]{4}-[0-9A-Z]{4})\s/.exec(text)?.[1];
        // The line after the picture: everything there is to show has come.
        if (!code || mine.code || !text.includes("It is good for")) return;
        clearTimeout(timer);
        mine.code = code;
        mine.picture = /^Picture: (data:image\/svg\+xml;base64,[\w+/=]+)$/m.exec(text)?.[1] ?? "";
        resolve(true);
      };
      const ended = (worked) => {
        clearTimeout(timer);
        if (this.asking === mine) this.asking = null;
        this.log(`joining tlonix.com: ${worked ? "joined" : "not joined"}`);
        resolve(worked);
        void this.tell();
      };
      p.stdout.on("data", heard);
      p.stderr.on("data", heard);
      p.once("error", () => ended(false));
      p.once("close", (c) => ended(c === 0));
    });
    if (!got) throw new Error("tlonix.com gave no code, or there is no browser here; nothing was linked");
    const now = await this.tell();
    const { picture: _, ...told } = now; // (the window shows it; a model has no use for it)
    return { ...told, said: inWords(now) };
  }

  /** What the window shows when it is opened again while the person has not answered. */
  waiting() {
    const { code, picture } = this.asking ?? {};
    return { linked: false, name: "", ...(code ? { code, picture } : {}) };
  }

  stop() {
    this.asking?.stop();
  }

  async tell() {
    const v = await this.view().catch(() => ({ linked: false, name: "" }));
    this.changed(v);
    return v;
  }
}

export function inWords(v) {
  if (v.linked) return `This computer is on your account at tlonix.com${v.name ? `, as "${v.name}"` : ""}. There is nothing more to do.`;
  if (v.code) return `Your browser asks whether this computer is yours. It shows this code: ${v.code}. If it is the same, say yes there, and it is done. Or scan the picture in this window with your phone and say yes on the phone.`;
  return "This computer is not on your account at tlonix.com. It works the same without that.";
}

/** "Link this computer to my account", plainly enough to act on without a model: "connect", "ask" or null. */
export function tlonixWish(text) {
  const t = String(text).toLowerCase().trim().replace(/[.!?\s]+$/, "").replace(/^(?:hey |hi |ok )?(?:virgil[,:]? )?(?:(?:can|could|would) you )?(?:please )?/, "").replace(/ please$/, "").replace("tl\u00f6nix", "tlonix");
  const it = "(?:this|my|the) (?:computer|laptop|pc|machine)";
  const there = "(?:to|with|on) (?:my |the )?(?:tlonix(?:\\.com)?(?: account)?|account)";
  if (new RegExp(`^(?:link ${it}|(?:connect|link|add|join) ${it} ${there})$`).test(t)) return "connect";
  if (new RegExp(`^is ${it} (?:already )?(?:connected |linked )?${there}(?: already)?$`).test(t)) return "ask";
  return null;
}
