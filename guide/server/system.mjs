// System changes: the change loop with fixed steps the model cannot skip.
//
//   propose  a typed edit (a package name, a time zone), checked against the
//            flake's own nixpkgs or the zone list; never free text into Nix
//   build    `nixos-rebuild build`: nothing changes if it fails
//   approve  the person presses Approve; the switch runs through run0, so the
//            system's own authentication dialog is the approval and this
//            service never holds root. It activates exactly the store path
//            that was built, not whatever the flake says by then.
//   record   only after a successful switch is the edit committed; a failed
//            or refused switch puts the file back as it was
//
// The model can only reach `propose`. Build and approval are the window's.

import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, readlink, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { validate } from "./catalogue.mjs";
import { run } from "./drivers.mjs";

const ZONE_LINE = /^(\s*time\.timeZone\s*=\s*)"([^"]*)"(\s*;.*)$/m;

async function nixFiles(dir, depth = 0, out = []) {
  if (depth > 4) return out;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "result" || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await nixFiles(p, depth + 1, out);
    else if (e.name.endsWith(".nix")) out.push(p);
  }
  return out;
}

function exec(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 120000, maxBuffer: 16 << 20, ...opts }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(new Error(String(stderr || err.message).trim().split("\n").slice(-6).join("\n")), { stderr: String(stderr) }));
      else resolve(String(stdout));
    });
  });
}

export class SystemChanges {
  constructor({ state, flakeDir, host, workDir, events, log = () => {} }) {
    this.state = state;
    this.flakeDir = flakeDir;
    this.host = host;
    this.workDir = workDir;
    this.events = events;
    this.log = log;
    this.proposals = new Map();
  }

  emit(p) {
    this.events?.emit("system", this.view(p));
  }

  view(p) {
    const { restore, write, link, ...rest } = p;
    return rest;
  }

  async describePackage(attr) {
    const ref = `${this.flakeDir}#nixosConfigurations.${this.host}.pkgs.${attr}`;
    const out = await exec("nix", ["eval", "--json", `${ref}`, "--apply", "p: { name = p.pname or p.name or \"\"; version = p.version or \"\"; description = p.meta.description or \"\"; free = !(p.meta.unfree or false); }"], { timeout: 90000 });
    return JSON.parse(out);
  }

  /** A proposal: a sentence, the exact lines, and nothing applied yet. */
  async propose({ kind, value }, source = "window") {
    if (!this.flakeDir || !this.host) throw new Error("no flake is configured for system changes");
    const id = randomUUID();
    if (kind === "install") {
      const s = this.state.setting("installApp");
      const attr = validate(s, value);
      const data = await this.state.readSettings();
      if (data.packages.includes(attr)) throw new Error(`${attr} is already installed through Virgil`);
      let info;
      try {
        info = await this.describePackage(attr);
      } catch {
        throw new Error(`There is no package called "${attr}" in this system's nixpkgs`);
      }
      const next = { ...data, packages: [...data.packages, attr].sort() };
      const rel = relative(this.flakeDir, this.state.settingsFile);
      const p = {
        id,
        kind,
        value: attr,
        source,
        status: "proposed",
        sentence: `Install ${info.name || attr}${info.version ? ` ${info.version}` : ""}${info.description ? `: ${info.description.replace(/\.$/, "")}` : ""}.${info.free ? "" : " It is not free software."}`,
        file: rel,
        lines: [`  "packages": [`, ...next.packages.map((x) => `${x === attr ? "+" : " "}   "${x}",`), `  ]`].join("\n"),
        commitMessage: `Install ${attr}`,
        write: async () => {
          const cur = await this.state.readSettings();
          await this.state.writeSettings({ ...cur, packages: [...new Set([...cur.packages, attr])].sort() });
        },
        restore: async () => {
          const cur = await this.state.readSettings();
          await this.state.writeSettings({ ...cur, packages: cur.packages.filter((x) => x !== attr) });
        },
      };
      this.proposals.set(id, p);
      this.emit(p);
      return this.view(p);
    }
    if (kind === "timezone") {
      const s = this.state.setting("timeZone");
      const opts = await this.state.options("timeZone");
      const zone = validate(s, value, opts);
      const files = [];
      for (const f of await nixFiles(this.flakeDir)) {
        const text = await readFile(f, "utf8");
        if (ZONE_LINE.test(text)) files.push({ f, text });
      }
      if (files.length !== 1) throw new Error(files.length ? "the time zone is set in more than one file; change it by hand" : "the flake does not set time.timeZone; add the line once by hand");
      const [{ f, text }] = files;
      const cur = text.match(ZONE_LINE)[2];
      if (cur === zone) throw new Error(`the time zone is already ${zone}`);
      const next = text.replace(ZONE_LINE, `$1"${zone}"$3`);
      const p = {
        id,
        kind,
        value: zone,
        source,
        status: "proposed",
        sentence: `Set the time zone to ${zone.replace(/_/g, " ")} (now ${cur.replace(/_/g, " ")}).`,
        file: relative(this.flakeDir, f),
        lines: `- time.timeZone = "${cur}";\n+ time.timeZone = "${zone}";`,
        commitMessage: `Time zone ${cur} → ${zone}`,
        commitPath: f,
        write: () => writeFile(f, next),
        restore: () => writeFile(f, text),
      };
      this.proposals.set(id, p);
      this.emit(p);
      return this.view(p);
    }
    throw new Error(`unknown system change ${kind}`);
  }

  get(id) {
    const p = this.proposals.get(id);
    if (!p) throw new Error("that proposal is gone");
    return p;
  }

  /** Test-build the new system. Nothing is switched. */
  async build(id) {
    const p = this.get(id);
    if (p.status !== "proposed") throw new Error(`already ${p.status}`);
    const dirty = (await exec("git", ["-C", this.flakeDir, "status", "--porcelain"])).split("\n").filter(Boolean);
    p.otherChanges = dirty.filter((l) => !l.endsWith(p.file)).length;
    await p.write();
    p.status = "building";
    p.progress = "Evaluating the configuration…";
    this.emit(p);
    await mkdir(this.workDir, { recursive: true });
    const out = join(this.workDir, `result-${id.slice(0, 8)}`);
    p.link = out;
    try {
      await new Promise((resolve, reject) => {
        // The out-link is a GC root: the approved path cannot be collected before the switch.
        const child = spawn("nix", ["build", "--print-out-paths", "--out-link", out, `${this.flakeDir}#nixosConfigurations.${this.host}.config.system.build.toplevel`, "--log-format", "bar-with-logs"], { cwd: this.workDir });
        let tail = "";
        const onData = (b) => {
          tail = (tail + b.toString()).slice(-4000);
          const lines = tail.split(/[\r\n]/).map((l) => l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim()).filter(Boolean);
          const last = lines.at(-1);
          if (last && last !== p.progress) {
            p.progress = last.slice(0, 160);
            this.emit(p);
          }
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(tail.split("\n").filter((l) => /error/i.test(l)).slice(-4).join("\n") || `build failed (${code})`))));
      });
      p.storePath = await readlink(out);
      const diff = await exec("nix", ["store", "diff-closures", "/run/current-system", p.storePath]).catch(() => "");
      p.closure = diff
        .split("\n")
        .map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim())
        .filter(Boolean)
        .slice(0, 12);
      p.status = "built";
      p.progress = "Built. Nothing has changed yet.";
    } catch (e) {
      await p.restore();
      p.status = "failed";
      p.progress = `The build failed, so nothing changed. ${e.message}`.slice(0, 600);
    }
    this.emit(p);
    return this.view(p);
  }

  /** Switch to exactly the built system, through the system's own approval dialog. */
  async approve(id) {
    const p = this.get(id);
    if (p.status !== "built" || !p.storePath?.startsWith("/nix/store/")) throw new Error("build it first");
    p.status = "switching";
    p.progress = "Waiting for your password in the system dialog…";
    this.emit(p);
    const script = 'set -e; nix-env -p /nix/var/nix/profiles/system --set "$1"; exec "$1/bin/switch-to-configuration" switch';
    let warning = "";
    try {
      await exec("run0", ["--description=Tlonix guide: switch to the system you approved", "/bin/sh", "-c", script, "switch", p.storePath], { timeout: 30 * 60 * 1000 }).catch(async (e) => {
        // switch-to-configuration can report a unit that failed to restart
        // after the new system is already running: that is a switch, with a
        // warning, and the file must say what is running.
        const running = await readlink("/run/current-system").catch(() => "");
        if (running !== p.storePath) throw e;
        warning = ` Some services reported a problem: ${e.message}`.slice(0, 300);
      });
      p.status = "switched";
      p.progress = `Done. The new system is running.${warning}`;
      const rel = p.commitPath ? relative(this.flakeDir, p.commitPath) : relative(this.flakeDir, this.state.settingsFile);
      await exec("git", ["-C", this.flakeDir, "add", "--", rel]);
      await exec("git", ["-C", this.flakeDir, "commit", "--no-verify", "-q", "-m", `${p.commitMessage}\n\nChanged-with: Virgil (Tlonix guide)\nSystem: ${p.storePath}`, "--only", "--", rel]).catch((e) => this.log(`commit: ${e.message}`));
      this.events?.emit("recent", null);
    } catch (e) {
      await p.restore();
      p.status = "refused";
      p.progress = /dismissed|cancel|not authorized|authentication/i.test(e.message) ? "Not approved, so nothing changed." : `The switch did not finish: ${e.message}`.slice(0, 500);
    }
    if (p.status !== "switching") await rm(p.link, { force: true });
    this.emit(p);
    return this.view(p);
  }

  async cancel(id) {
    const p = this.get(id);
    if (p.status === "building" || p.status === "switching") throw new Error(`it is ${p.status}`);
    if (p.status === "built" || p.status === "failed") await p.restore();
    if (p.link) await rm(p.link, { force: true });
    p.status = "cancelled";
    p.progress = "Left as it was.";
    this.emit(p);
    this.proposals.delete(id);
    return this.view(p);
  }
}
