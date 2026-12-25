// "Let me try Blender": a program used without installing it, by the desktop's
// own `tlonix try`. It runs in a unit of its own, so it stays open when this
// service starts anew. What it asks for (a large download, a closed program)
// is shown word for word, and only the person's yes starts it again with --yes.

import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { normalise } from "../shared/match.mjs";
import { CURATED_APPS, isValidNixpkgAttr, resolveAppAttr } from "./apps.mjs";
import { onPath } from "./webapps.mjs";

const WISH = /^(?:please |bitte |hey |ok |virgil,? )*(?:(?:let me|i want to|i would like to|i d like to|can i|could i|may i) (?:try|test)(?: out)?|try out|lass mich|ich (?:mochte|will|wurde gern)|kann ich|je (?:veux|voudrais) (?:essayer|tester)|laisse moi (?:essayer|tester)|(?:quiero|dejame|puedo) probar|(?:quero|deixa eu|posso) (?:experimentar|testar)|try(?= .+ (?:without installing|first))) (.+)$/;
const REST = /(?: (?:out|once|first|please|bitte|mal|einmal|without installing(?: it)?|ohne (?:es )?zu installieren|sans l installer|sin instalar(?:lo)?|sem instalar|ausprobieren|testen|probieren|aus))+$/;
/** The catalogued program somebody wants to try, by its package; or null (a World, "try again", …). */
export function tryWish(text) {
  const t = normalise(text).replace(/['’]/g, " ").replace(/[.!?\s]+$/, "");
  const m = WISH.exec(t);
  if (!m) return null;
  // "Ich möchte Blender" is a wish to have it, not to try it.
  if (/^(?:.* )?(?:lass mich|ich (?:mochte|will|wurde gern)|kann ich) /.test(t) && !/(?:ausprobieren|testen|probieren)$/.test(t)) return null;
  const name = m[1].replace(REST, "");
  const app = CURATED_APPS.find((a) => [a.name, a.attr, ...(a.aliases || [])].some((n) => normalise(n) === name));
  return app ? { attr: app.attr, name: app.name } : null;
}

/** What `tlonix try` has said so far, read from its lines. */
export function readTry(text) {
  const lines = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const end = lines.findIndex((l) => l === "It ends when you close it.");
  const open = end >= 0;
  const own = open ? lines.slice(0, end) : lines; // after that the program itself speaks
  const no = own.find((l) => l.startsWith("tlonix: "))?.slice(8);
  const needs = /^nothing was started: that is (.+)\. Pass --yes/.exec(no ?? "")?.[1];
  const alone = /^say what (\S+) should do: tlonix try/.exec(no ?? "")?.[1];
  return {
    open,
    about: /^[\w.+-]+: (.+)$/.exec(own[0] ?? "")?.[1] && !own[0].startsWith("tlonix: ") ? own[0].replace(/^[\w.+-]+: /, "") : "",
    size: own.map((l) => /^To download: (.+)\.$/.exec(l)?.[1]).find(Boolean) ?? "",
    notes: own.filter((l) => /^(It is a closed program|It is not ready made)/.test(l)),
    needs,
    alone,
    error: no && !needs && !alone ? no : "",
    keep: [...lines].reverse().map((l) => /^Gone again\. To keep it: tlonix virgil install (\S+)$/.exec(l)?.[1]).find(Boolean),
  };
}

const LIVE = ["looking", "loading", "open"];

export class Trying {
  constructor({ changed = () => {}, log = () => {}, start = spawn, env = process.env, dir, has = () => onPath("tlonix", env), every = 400 } = {}) {
    Object.assign(this, { changed, log, start, has, every });
    this.dir = dir ?? join(env.XDG_CACHE_HOME || join(env.HOME || homedir(), ".cache"), "tlonix-guide");
    this.all = new Map();
  }

  view({ id, name, attr, status, about, size, notes, line }) {
    return { id, name, attr, status, about, size, notes, line };
  }
  list() {
    return [...this.all.values()].map((t) => this.view(t));
  }
  tell(t, more) {
    if (Object.entries(more).every(([k, v]) => JSON.stringify(t[k]) === JSON.stringify(v))) return;
    this.changed(this.view(Object.assign(t, more)));
  }

  /** Starts it. Answers at once, with a line to say; the card tells the rest. */
  async begin(wanted, called) {
    const attr = resolveAppAttr(String(wanted));
    if (!isValidNixpkgAttr(attr)) throw new Error(`"${wanted}" is not the name of a program`);
    if (!(await this.has())) throw new Error("trying a program needs the tlonix command, and it is not here");
    const name = called ?? CURATED_APPS.find((a) => a.attr === attr)?.name ?? attr.split(".").at(-1);
    const there = [...this.all.values()].find((t) => t.attr === attr);
    if (there && (LIVE.includes(there.status) || there.status === "asks")) return { id: there.id, name, line: there.status === "open" ? `${name} is open already.` : there.status === "asks" ? `${name} waits for your yes.` : `${name} is on its way.` };
    if (there) this.close(there.id);
    const t = { id: randomBytes(6).toString("hex"), name, attr, status: "looking", about: "", size: "", notes: [], line: "" };
    this.all.set(t.id, t);
    this.changed(this.view(t));
    this.run(t, false);
    return { id: t.id, name, line: `I am getting ${name} for you to try. It opens when it is here, and nothing is installed.` };
  }

  run(t, yes) {
    const unit = `tlonix-try-${t.id}${yes ? "-yes" : ""}`;
    const file = join(this.dir, `${unit}.log`);
    t.unit = unit;
    const read = async () => {
      const said = readTry(await readFile(file, "utf8").catch(() => ""));
      if (t.unit !== unit || !this.all.has(t.id)) return said;
      const { about, size, notes } = said;
      if (LIVE.includes(t.status)) this.tell(t, { about, size, notes, status: said.open ? "open" : size ? "loading" : "looking" });
      return said;
    };
    const go = async () => {
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      const p = this.start("systemd-run", ["--user", "--collect", "--quiet", "--wait", "--slice=app.slice", `--unit=${unit}`, "-p", `StandardError=truncate:${file}`, "-p", "StandardOutput=null", "--", "tlonix", "try", t.attr, ...(yes ? ["--yes"] : [])], { stdio: "ignore" });
      const over = new Promise((done, no) => (p.once("error", no), p.once("exit", done)));
      let on = true;
      const watch = (async () => {
        // Once it is open there is nothing more to read until it ends.
        while (on && !(await read()).open) await new Promise((r) => setTimeout(r, this.every));
      })();
      try {
        await over;
      } finally {
        on = false;
        await watch;
      }
      const said = await read();
      if (t.unit !== unit || !this.all.has(t.id)) return;
      if (said.needs) return this.tell(t, { status: "asks", line: said.needs });
      if (said.open) return this.tell(t, { status: "over", attr: said.keep ?? t.attr });
      if (said.alone) return this.tell(t, { status: "failed", line: `${t.name} has no window. In a terminal: tlonix try ${t.attr}` });
      this.tell(t, { status: "failed", line: said.error || "It did not open." });
    };
    go()
      .catch((e) => (this.log(`trying: ${e.message}`), this.all.has(t.id) && this.tell(t, { status: "failed", line: "It could not be started." })))
      .finally(() => rm(file, { force: true }).catch(() => {}));
  }

  /** The person's answer to what it asked. */
  answer(id, yes) {
    const t = this.all.get(id);
    if (t?.status !== "asks") throw new Error("that was answered already");
    if (!yes) return this.close(id);
    this.tell(t, { status: "looking", line: "" });
    this.run(t, true);
  }

  /** The card goes. What is still being fetched stops; an open window is the person's own to close. */
  close(id) {
    const t = this.all.get(id);
    if (!t) return;
    this.all.delete(id);
    if (["looking", "loading"].includes(t.status)) this.start("systemctl", ["--user", "stop", t.unit], { stdio: "ignore" }).once("error", (e) => this.log(`trying: ${e.message}`));
    this.changed({ ...this.view(t), gone: true });
  }
}
