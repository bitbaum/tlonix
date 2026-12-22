// System changes: the change loop with fixed steps the model cannot skip.
//
//   propose  a typed edit (a package name, a time zone, the local model),
//            checked against the flake's own nixpkgs or the zone list; never
//            free text into Nix. It is one file's new content, shown exactly.
//   build    the whole system is built with the edit; nothing changes if it
//            fails. A flake the person owns (a git checkout) gets the edit in
//            place; a flake only root may write (/etc/nixos) is copied, and
//            the copy is built, so the guide never needs to write there.
//   approve  the person presses Approve; the switch runs through run0, so the
//            system's own authentication dialog is the approval and this
//            service never holds root. It activates exactly the store path
//            that was built, not whatever the flake says by then. For a
//            root-owned flake the same approved command puts the edited file
//            in place, after checking it is byte for byte the one built and
//            that nobody changed the original meanwhile.
//   record   only after a successful switch is the edit kept (a commit in a
//            git checkout); a failed or refused switch leaves it as it was.
//
// The model can only reach `propose`. Build and approval are the window's.

import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, cp, mkdir, readdir, readFile, readlink, rm, writeFile, constants } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { validate } from "./catalogue.mjs";
import { CURATED_APPS, isValidNixpkgAttr, resolveAppAttr, searchApps } from "./apps.mjs";

export { CURATED_APPS, isValidNixpkgAttr, resolveAppAttr, searchApps };

const ZONE_LINE = /^(\s*time\.timeZone\s*=\s*)"([^"]*)"(\s*;.*)$/m;
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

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

const readOr = (f, fallback) => readFile(f, "utf8").catch((e) => (e.code === "ENOENT" ? fallback : Promise.reject(e)));

/**
 * The root-run part of an approval for a root-owned flake: check the staged
 * file is the one that was built and the original is unchanged, put it in
 * place, then switch to the built system. Arguments only, no interpolation.
 */
export const STAGED_SWITCH = [
  "set -eu",
  'flake="$1"; rel="$2"; staged="$3"; sum="$4"; was="$5"; system="$6"',
  'case "$rel" in ""|..|*/..|*/../*|../*|/*) echo "bad path" >&2; exit 2;; esac',
  'test "$(sha256sum < "$staged" | cut -d" " -f1)" = "$sum" || { echo "the staged file changed after it was built" >&2; exit 3; }',
  'if [ "$was" = absent ]; then test ! -e "$flake/$rel" || { echo "$rel appeared meanwhile" >&2; exit 4; }',
  'else test "$(sha256sum < "$flake/$rel" | cut -d" " -f1)" = "$was" || { echo "$rel was changed meanwhile" >&2; exit 4; }; fi',
  'install -m 0644 "$staged" "$flake/$rel"',
  // A flake in git sees only files git knows; a new file is added, not committed.
  'if [ -d "$flake/.git" ] && command -v git >/dev/null; then git -C "$flake" add -- "$rel" || true; fi',
  'nix-env -p /nix/var/nix/profiles/system --set "$system"',
  'exec "$system/bin/switch-to-configuration" switch',
].join("\n");

export class SystemChanges {
  /**
   * systemFile: the JSON file in the flake that Tlonix's NixOS module reads
   * (`tlonix.guide.systemSettings`), for apps and the local model. Without
   * it (a Home Manager setup), apps go into the person's settings file.
   */
  constructor({ state, flakeDir, host, workDir, systemFile = null, localModel = null, events, log = () => {} }) {
    this.state = state;
    this.flakeDir = flakeDir;
    this.host = host;
    this.workDir = workDir;
    this.systemFile = systemFile;
    this.localModel = localModel;
    this.events = events;
    this.log = log;
    this.proposals = new Map();
  }

  emit(p) {
    this.events?.emit("system", this.view(p));
  }

  view(p) {
    const { before, after, link, stage, ...rest } = p;
    return rest;
  }

  /** Can this user write the flake? Otherwise it is staged and root puts the file in place. */
  async writable() {
    try {
      await access(join(this.flakeDir, "flake.nix"), constants.W_OK);
      await access(this.flakeDir, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  async describePackage(attr) {
    const ref = `${this.flakeDir}#nixosConfigurations.${this.host}.pkgs.${attr}`;
    const out = await exec("nix", ["eval", "--json", ref, "--apply", 'p: { name = p.pname or p.name or ""; version = p.version or ""; description = p.meta.description or ""; free = !(p.meta.unfree or false); }'], { timeout: 90000 });
    return JSON.parse(out);
  }

  /** The system settings file, if this machine's flake reads one. */
  async systemSettings() {
    if (!this.systemFile) return null;
    const flake = await readOr(join(this.flakeDir, "flake.nix"), "");
    if (!flake.includes(this.systemFile)) {
      throw new Error(`This machine's flake.nix does not read ${this.systemFile} yet. Add this line inside the Tlonix block of /etc/nixos/flake.nix once, then ask again:\n  tlonix.guide.systemSettings = ./${this.systemFile};`);
    }
    const file = join(this.flakeDir, this.systemFile);
    const text = await readOr(file, null);
    const data = text ? JSON.parse(text) : {};
    return { file, text, data: { packages: [], ...data } };
  }

  /** A proposal: a sentence, the exact new content of one file, and nothing applied yet. */
  async propose({ kind, value }, source = "window") {
    if (!this.flakeDir || !this.host) throw new Error("no flake is configured for system changes");
    let edit;
    if (kind === "install") edit = await this.proposeInstall(value);
    else if (kind === "timezone") edit = await this.proposeZone(value);
    else if (kind === "localModel") edit = await this.proposeLocalModel();
    else if (kind === "language") edit = await this.proposeLanguage(value);
    else if (kind === "chargeLimit") edit = await this.proposeChargeLimit(value);
    else if (kind === "terminal") edit = await this.proposeTerminal(value);
    else throw new Error(`unknown system change ${kind}`);
    const p = { id: randomUUID(), kind, source, status: "proposed", ...edit, file: relative(this.flakeDir, edit.path) };
    this.proposals.set(p.id, p);
    this.emit(p);
    return this.view(p);
  }

  async proposeInstall(value) {
    const resolved = resolveAppAttr(value);
    const attr = validate(this.state.setting("installApp"), resolved);
    if (!isValidNixpkgAttr(attr)) throw new Error(`"${value}" is not a valid nixpkgs package name`);
    const sys = await this.systemSettings();
    const current = sys ? sys.data : await this.state.readSettings();
    if (current.packages.includes(attr)) throw new Error(`${attr} is already installed through Virgil`);
    let info;
    try {
      info = await this.describePackage(attr);
    } catch {
      throw new Error(`There is no package called "${attr}" in this system's nixpkgs`);
    }
    const packages = [...current.packages, attr].sort();
    const next = { ...current, packages };
    const sentence = `Install ${info.name || attr}${info.version ? ` ${info.version}` : ""}${info.description ? `: ${info.description.replace(/\.$/, "")}` : ""}.${info.free ? "" : " It is not free software."}`;
    const lines = [`  "packages": [`, ...packages.map((x) => `${x === attr ? "+" : " "}   "${x}",`), `  ]`].join("\n");
    if (sys) return { value: attr, sentence, lines, commitMessage: `Install ${attr}`, path: sys.file, before: sys.text, after: JSON.stringify(next, null, 2) + "\n" };
    const path = this.state.settingsFile;
    return { value: attr, sentence, lines, commitMessage: `Install ${attr}`, path, before: await readOr(path, null), after: this.state.serialise(next) };
  }

  async proposeZone(value) {
    const zone = validate(this.state.setting("timeZone"), value, await this.state.options("timeZone"));
    const files = [];
    for (const f of await nixFiles(this.flakeDir)) {
      const text = await readFile(f, "utf8");
      if (ZONE_LINE.test(text)) files.push({ f, text });
    }
    if (files.length !== 1) throw new Error(files.length ? "the time zone is set in more than one file; change it by hand" : "the flake does not set time.timeZone; add the line once by hand");
    const [{ f, text }] = files;
    const cur = text.match(ZONE_LINE)[2];
    if (cur === zone) throw new Error(`the time zone is already ${zone}`);
    return {
      value: zone,
      sentence: `Set the time zone to ${zone.replace(/_/g, " ")} (now ${cur.replace(/_/g, " ")}).`,
      lines: `- time.timeZone = "${cur}";\n+ time.timeZone = "${zone}";`,
      commitMessage: `Time zone ${cur} → ${zone}`,
      path: f,
      before: text,
      after: text.replace(ZONE_LINE, `$1"${zone}"$3`),
    };
  }

  /** One key of the system settings file, which the Tlonix module reads. */
  async settingsEdit(key, value, { sentence, commitMessage }) {
    const sys = await this.systemSettings();
    if (!sys) throw new Error(`this is set in the NixOS configuration; add tlonix.guide.systemSettings so Virgil can change it`);
    if (sys.data[key] === value) throw new Error(`that is already the setting`);
    const next = { ...sys.data, [key]: value };
    const was = sys.data[key];
    return {
      value,
      sentence,
      lines: `${was === undefined ? "" : `-  "${key}": ${JSON.stringify(was)}\n`}+  "${key}": ${JSON.stringify(value)}`,
      commitMessage,
      path: sys.file,
      before: sys.text,
      after: JSON.stringify(next, null, 2) + "\n",
    };
  }

  async proposeLanguage(value) {
    const s = this.state.setting("language");
    const lang = validate(s, value);
    const label = s.options.find((o) => o.value === lang).label;
    return this.settingsEdit("language", lang, {
      sentence: `Make ${label} the system language: menus, messages and the login screen. It takes effect at the next login.`,
      commitMessage: `Language ${lang}`,
    });
  }

  async proposeChargeLimit(value) {
    const limit = validate(this.state.setting("chargeLimit"), value);
    return this.settingsEdit("chargeLimit", limit, {
      sentence:
        limit >= 100
          ? "Let the battery charge to 100% again."
          : `Stop charging the battery at ${limit}%. A battery kept below full lasts more years; you can lift the limit before a long day away from power.`,
      commitMessage: `Charge limit ${limit}%`,
    });
  }

  async proposeTerminal(value) {
    const s = this.state.setting("terminal");
    const term = validate(s, value);
    const label = s.options.find((o) => o.value === term).label;
    return this.settingsEdit("terminal", term, {
      sentence: `Switch the default Tlonix terminal to ${label}: installs its packages, sets the desktop default, and updates the Terminal dock launcher.`,
      commitMessage: `Terminal ${term}`,
    });
  }

  async proposeLocalModel() {
    const sys = await this.systemSettings();
    if (!sys) throw new Error("a local model is turned on in the NixOS configuration: tlonix.ai.local.enable = true;");
    if (!this.localModel) throw new Error("no local model is named in this configuration (tlonix.ai.local.model)");
    if (sys.data.ai?.local) throw new Error("the local model is already on");
    const next = { ...sys.data, ai: { ...(sys.data.ai || {}), local: true } };
    return {
      value: this.localModel,
      sentence: `Turn on a local model: Ollama with ${this.localModel}, downloaded once (a few gigabytes). After that, what you say to Virgil stays on this computer.`,
      lines: `+  "ai": { "local": true }`,
      commitMessage: "Turn on the local model",
      path: sys.file,
      before: sys.text,
      after: JSON.stringify(next, null, 2) + "\n",
    };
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
    await mkdir(this.workDir, { recursive: true });
    p.inPlace = await this.writable();
    let flake = this.flakeDir;
    if (p.inPlace) {
      const dirty = await exec("git", ["-C", this.flakeDir, "status", "--porcelain"]).catch(() => "");
      p.otherChanges = dirty.split("\n").filter(Boolean).filter((l) => !l.endsWith(p.file)).length;
      await mkdir(dirname(p.path), { recursive: true });
      await writeFile(p.path, p.after);
    } else {
      // A copy of the root-owned flake with the one edit: built, never written back by us.
      p.stage = join(this.workDir, `stage-${id.slice(0, 8)}`);
      await rm(p.stage, { recursive: true, force: true });
      await cp(this.flakeDir, p.stage, { recursive: true, filter: (src) => !/\/(result|\.git)$/.test(src) });
      await mkdir(dirname(join(p.stage, p.file)), { recursive: true });
      await writeFile(join(p.stage, p.file), p.after);
      flake = p.stage;
    }
    p.status = "building";
    p.progress = "Evaluating the configuration…";
    this.emit(p);
    const out = join(this.workDir, `result-${id.slice(0, 8)}`);
    p.link = out;
    try {
      await new Promise((resolve, reject) => {
        // The out-link is a GC root: the approved path cannot be collected before the switch.
        const ref = `${flake}#nixosConfigurations.${this.host}.config.system.build.toplevel`;
        const child = spawn("nix", ["build", "--print-out-paths", "--out-link", out, ref, "--log-format", "bar-with-logs"], { cwd: this.workDir });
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
      await this.putBack(p);
      p.status = "failed";
      p.progress = `The build failed, so nothing changed. ${e.message}`.slice(0, 600);
    }
    this.emit(p);
    return this.view(p);
  }

  /** Undo the edit (in place) or drop the copy (staged). */
  async putBack(p) {
    if (p.inPlace) {
      if (p.before === null) await rm(p.path, { force: true });
      else await writeFile(p.path, p.before);
    }
    if (p.stage) await rm(p.stage, { recursive: true, force: true });
  }

  /** Switch to exactly the built system, through the system's own approval dialog. */
  async approve(id) {
    const p = this.get(id);
    if (p.status !== "built" || !p.storePath?.startsWith("/nix/store/")) throw new Error("build it first");
    p.status = "switching";
    p.progress = "Waiting for your password in the system dialog…";
    this.emit(p);
    const args = p.inPlace
      ? ["/bin/sh", "-c", 'set -e; nix-env -p /nix/var/nix/profiles/system --set "$1"; exec "$1/bin/switch-to-configuration" switch', "switch", p.storePath]
      : ["/bin/sh", "-c", STAGED_SWITCH, "switch", this.flakeDir, p.file, join(p.stage, p.file), sha256(p.after), p.before === null ? "absent" : sha256(p.before), p.storePath];
    let warning = "";
    try {
      await exec("run0", ["--description=Tlonix guide: switch to the system you approved", ...args], { timeout: 30 * 60 * 1000 }).catch(async (e) => {
        // switch-to-configuration can report a unit that failed to restart
        // after the new system is already running: that is a switch, with a
        // warning, and the file must say what is running.
        const running = await readlink("/run/current-system").catch(() => "");
        if (running !== p.storePath) throw e;
        warning = ` Some services reported a problem: ${e.message}`.slice(0, 300);
      });
      p.status = "switched";
      p.progress = `Done. The new system is running.${warning}`;
      await this.record(p);
    } catch (e) {
      await this.putBack(p);
      p.status = "refused";
      p.progress = /dismissed|cancel|not authorized|authentication/i.test(e.message) ? "Not approved, so nothing changed." : `The switch did not finish: ${e.message}`.slice(0, 500);
    }
    if (p.stage) await rm(p.stage, { recursive: true, force: true });
    await rm(p.link, { force: true });
    this.emit(p);
    return this.view(p);
  }

  /** What a switched change leaves behind: a commit in a checkout, a line in the history otherwise. */
  async record(p) {
    if (p.inPlace && (await this.state.inGit())) {
      await exec("git", ["-C", this.flakeDir, "add", "--", p.file]);
      await exec("git", ["-C", this.flakeDir, "commit", "--no-verify", "-q", "-m", `${p.commitMessage}\n\nChanged-with: Virgil (Tlonix guide)\nSystem: ${p.storePath}`, "--only", "--", p.file]).catch((e) => this.log(`commit: ${e.message}`));
    } else {
      await this.state.remember(p.commitMessage, null).catch((e) => this.log(`history: ${e.message}`));
    }
    this.events?.emit("recent", null);
  }

  async cancel(id) {
    const p = this.get(id);
    if (p.status === "building" || p.status === "switching") throw new Error(`it is ${p.status}`);
    if (p.status === "built" || p.status === "failed") await this.putBack(p);
    if (p.link) await rm(p.link, { force: true });
    p.status = "cancelled";
    p.progress = "Left as it was.";
    this.emit(p);
    this.proposals.delete(id);
    return this.view(p);
  }
}
