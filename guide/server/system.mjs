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
//
// Two kinds reach the whole configuration (DESIGN.md §4.2, §4.3):
//   edit     exact replacements in up to four existing files of the flake,
//            each checked by flake.mjs (inside the flake, no secrets, the
//            quoted text found exactly once), with the risk of the touched
//            lines on the proposal.
//   undo     the files of an earlier commit as they were before it, if they
//            have not changed since. That system is usually still in the
//            store, so the build is a cache hit.
// Every other kind is a checked shortcut for one common change.

import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, chmod, cp, mkdir, readdir, readFile, readlink, rm, stat, writeFile, constants } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { validate } from "./catalogue.mjs";
import { applyEdits, diffLines, riskOf, safePath } from "./flake.mjs";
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

/** A copy of a root-owned flake keeps the source modes; Nix store files are 444. Make the copy writable so the edit can be written. */
async function makeWritable(dir) {
  const here = await stat(dir);
  await chmod(dir, here.mode | 0o700);
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await makeWritable(p);
    else {
      const st = await stat(p);
      await chmod(p, st.mode | 0o200);
    }
  }
}

const FORGET_BUILT = "rm -f /var/lib/tlonix/update/built 2>/dev/null || true";

/**
 * The root-run part of an approval for a root-owned flake: check the staged
 * file is the one that was built and the original is unchanged, put it in
 * place, then switch to the built system. Arguments only, no interpolation.
 */
export const STAGED_SWITCH = [
  "set -eu",
  // flake rel staged sum was system [rel staged sum was]...: every file is
  // checked before any is written, then all are put in place, then the switch.
  'flake="$1"; system="$6"; r1="$2"; s1="$3"; h1="$4"; w1="$5"; shift 6',
  'check() {',
  '  case "$1" in ""|..|*/..|*/../*|../*|/*) echo "bad path" >&2; exit 2;; esac',
  '  test "$(sha256sum < "$2" | cut -d" " -f1)" = "$3" || { echo "the staged file changed after it was built" >&2; exit 3; }',
  '  if [ "$4" = absent ]; then test ! -e "$flake/$1" || { echo "$1 appeared meanwhile" >&2; exit 4; }',
  '  else test "$(sha256sum < "$flake/$1" | cut -d" " -f1)" = "$4" || { echo "$1 was changed meanwhile" >&2; exit 4; }; fi',
  '}',
  'put() {',
  '  install -D -m 0644 "$2" "$flake/$1"',
  // A flake in git sees only files git knows; a new file is added, not committed.
  '  if [ -d "$flake/.git" ] && command -v git >/dev/null; then git -C "$flake" add -- "$1" || true; fi',
  '}',
  'each() { fn="$1"; shift; while [ $# -ge 4 ]; do "$fn" "$1" "$2" "$3" "$4"; shift 4; done; }',
  'check "$r1" "$s1" "$h1" "$w1"; each check "$@"',
  'put "$r1" "$s1" "$h1" "$w1"; each put "$@"',
  // The hourly update builds again from what is written now, so what
  // runs and what is described cannot stay apart.
  FORGET_BUILT,
  'nix-env -p /nix/var/nix/profiles/system --set "$system"',
  'exec "$system/bin/switch-to-configuration" switch',
].join("\n");

const isMap = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** `now` with the step from `before` to `after` taken out of it, and all else left as it is. */
function back(now, before, after) {
  if (JSON.stringify(before) === JSON.stringify(after)) return now;
  if (isMap(now) && isMap(before) && isMap(after)) {
    const out = { ...now };
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const v = back(now[k], before[k], after[k]);
      if (v === undefined) delete out[k];
      else out[k] = v;
    }
    return out;
  }
  if ([now, before, after].every(Array.isArray)) return [...now.filter((x) => before.includes(x) || !after.includes(x)), ...before.filter((x) => !after.includes(x) && !now.includes(x))];
  return before;
}
/** The same for the text of a JSON file. Anything else goes back whole. */
export function without(now, before, after) {
  try {
    return JSON.stringify(back(JSON.parse(now), JSON.parse(before), JSON.parse(after)), null, 2) + "\n";
  } catch {
    return before;
  }
}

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
    const { before, after, link, stage, path, files, ...rest } = p;
    return { ...rest, files: (files || []).map((f) => f.rel) };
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
    const out = await exec("nix", ["eval", "--json", ref, "--apply", 'p: let m = p.meta or { }; l = if m ? license then (if builtins.isList m.license then m.license else [ m.license ]) else [ ]; in { name = p.pname or p.name or ""; version = p.version or ""; description = m.description or ""; free = !(m.unfree or false); homepage = m.homepage or ""; license = map (x: x.spdxId or x.shortName or x.fullName or "") l; }'], { timeout: 90000 });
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

  /** What Virgil has installed on this computer, by package name. */
  async installed() {
    const sys = await this.systemSettings().catch(() => null);
    const current = sys ? sys.data : await this.state.readSettings().catch(() => ({}));
    return current.packages || [];
  }

  /** A proposal: a sentence, the exact new content of one file, and nothing applied yet. */
  async propose({ kind, value }, source = "window") {
    if (!this.flakeDir || !this.host) throw new Error("no flake is configured for system changes");
    let edit;
    if (kind === "install") edit = await this.proposeInstall(value);
    else if (kind === "remove") edit = await this.proposeRemove(value);
    else if (kind === "timezone") edit = await this.proposeZone(value);
    else if (kind === "localModel") edit = await this.proposeLocalModel();
    else if (kind === "language") edit = await this.proposeLanguage(value);
    else if (kind === "setup") edit = await this.proposeSetup(value);
    else if (kind === "chargeLimit") edit = await this.proposeChargeLimit(value);
    else if (kind === "printing") edit = await this.proposePrinting(value);
    else if (kind === "terminal") edit = await this.proposeTerminal(value);
    else if (kind === "edit") edit = await this.proposeEdit(value);
    else if (kind === "undo") edit = await this.proposeUndo(value);
    else throw new Error(`unknown system change ${kind}`);
    const files = edit.files || [{ path: edit.path, before: edit.before, after: edit.after }];
    for (const f of files) f.rel = relative(this.flakeDir, f.path);
    const p = { id: randomUUID(), kind, source, status: "proposed", risk: riskOf(edit.lines || ""), ...edit, files, file: files.map((f) => f.rel).join(", ") };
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
    // An app from the catalogue is said in the catalogue's words, which were written for people.
    const known = CURATED_APPS.find((a) => a.attr === attr);
    const packages = [...current.packages, attr].sort();
    const next = { ...current, packages };
    // A closed program is allowed by name, in the same yes that installs it,
    // and no other with it (distro/modules/builders.nix). Some are made of
    // several closed packages, and then the catalogue names them all.
    const closed = !info.free && sys ? known?.closed || [info.name || attr] : [];
    if (closed.length) next.unfree = [...new Set([...(current.unfree || []), ...closed])].sort();
    // Said before the yes, because the yes covers it.
    const notFree = info.free ? "" : ` It is not free software: ${known?.maker ? `the licence of ${known.maker}` : "its maker's licence"} applies, and your yes allows this one only.`;
    const sentence = known
      ? `Install ${known.name}: ${known.summary.replace(/\.$/, "")}.${notFree}`
      : `Install ${info.name || attr}${info.version ? ` ${info.version}` : ""}${info.description ? `: ${info.description.replace(/\.$/, "")}` : ""}.${notFree}`;
    const lines = [`  "packages": [`, ...packages.map((x) => `${x === attr ? "+" : " "}   "${x}",`), `  ]`, ...(closed.length ? [`  "unfree": [`, ...next.unfree.map((x) => `${(current.unfree || []).includes(x) ? " " : "+"}   "${x}",`), `  ]`] : [])].join("\n");
    if (sys) return { value: attr, sentence, lines, commitMessage: `Install ${attr}`, path: sys.file, before: sys.text, after: JSON.stringify(next, null, 2) + "\n" };
    const path = this.state.settingsFile;
    return { value: attr, sentence, lines, commitMessage: `Install ${attr}`, path, before: await readOr(path, null), after: this.state.serialise(next) };
  }

  /** Only what was installed through Virgil: the rest belongs to the system or to its owner's own files. */
  async proposeRemove(value) {
    const sys = await this.systemSettings();
    const current = sys ? sys.data : await this.state.readSettings();
    const said = String(value ?? "").trim();
    const named = CURATED_APPS.find((a) => a.name.toLowerCase() === said.toLowerCase())?.attr ?? resolveAppAttr(said);
    const has = current.packages.filter((x) => x === named || x.split(".").at(-1).toLowerCase() === String(named).toLowerCase());
    if (has.length !== 1) throw new Error(has.length ? `"${said}" could be ${has.join(" or ")}; say which` : `"${said}" was not installed through Virgil. Installed through him: ${current.packages.join(", ") || "nothing"}`);
    const [attr] = has;
    const known = CURATED_APPS.find((a) => a.attr === attr);
    const packages = current.packages.filter((x) => x !== attr);
    const next = { ...current, packages };
    // The licence that was accepted for it goes with it, unless another one needs it.
    const lets = known?.closed || [attr, (await this.describePackage(attr).catch(() => null))?.name];
    const needed = new Set(packages.flatMap((x) => CURATED_APPS.find((a) => a.attr === x)?.closed || [x]));
    const gone = (current.unfree || []).filter((x) => lets.includes(x) && !needed.has(x));
    if (gone.length) next.unfree = current.unfree.filter((x) => !gone.includes(x));
    const edit = {
      value: attr,
      sentence: `Remove ${known?.name || attr}. The files you made with it stay, and so do its own settings.`,
      lines: [`-   "packages": "${attr}"`, ...gone.map((x) => `-   "unfree": "${x}"`)].join("\n"),
      commitMessage: `Remove ${attr}`,
    };
    if (sys) return { ...edit, path: sys.file, before: sys.text, after: JSON.stringify(next, null, 2) + "\n" };
    const path = this.state.settingsFile;
    return { ...edit, path, before: await readOr(path, null), after: this.state.serialise(next) };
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

  /** What suits this computer (setup.mjs), as one change: one build, one password. */
  async proposeSetup({ light, localModel, chargeLimit } = {}) {
    const sys = await this.systemSettings();
    if (!sys) throw new Error("this is set in the NixOS configuration; add tlonix.guide.systemSettings so Virgil can change it");
    const add = {};
    const said = [];
    if (light === true && !sys.data.light) {
      add.light = true;
      said.push("use the lighter desktop");
    }
    if (localModel === true && !sys.data.ai?.local) {
      if (!this.localModel) throw new Error("no local model is named in this configuration (tlonix.ai.local.model)");
      add.ai = { ...(sys.data.ai || {}), local: true };
      said.push(`run a small AI model here (${this.localModel}, downloaded once, about a gigabyte)`);
    }
    if (chargeLimit !== undefined && sys.data.chargeLimit === undefined) {
      add.chargeLimit = validate(this.state.setting("chargeLimit"), chargeLimit);
      said.push(`stop charging the battery at ${add.chargeLimit}%`);
    }
    if (!said.length) throw new Error("that is already the setup");
    const all = said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0];
    return {
      value: Object.keys(add).join(", "),
      sentence: `Set up this computer: ${all}.`,
      lines: Object.entries(add).map(([k, v]) => `+  "${k}": ${JSON.stringify(v)}`).join("\n"),
      commitMessage: "Set up for this computer",
      path: sys.file,
      before: sys.text,
      after: JSON.stringify({ ...sys.data, ...add }, null, 2) + "\n",
    };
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

  /** Finding a printer speaks on the network around the computer, so it waits for a yes. */
  async proposePrinting(value = "on") {
    const on = !/^(off|false|no)$/i.test(String(value ?? ""));
    if (!(await this.systemSettings())) throw new Error(`Printing is off on this computer. Its configuration switches it on: tlonix.printing.enable = true;`);
    return this.settingsEdit("printing", on, {
      sentence: on
        ? "Let this computer find the printers on your network. To find them it asks the network around it which printers are there; nothing goes further than that. Afterwards they show up wherever you press Print."
        : "Stop finding printers. Printing is off afterwards.",
      commitMessage: on ? "Find printers" : "Printing off",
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

  /**
   * Any edit of the configuration: { summary, files: [{ file, edits: [{ old_text, new_text }] }] }
   * (or one file: { summary, file, edits }). Existing files only: a new
   * module is added by editing a file that exists.
   */
  async proposeEdit(value) {
    const v = value && typeof value === "object" ? value : {};
    const summary = String(v.summary || "").replace(/\s+/g, " ").trim();
    if (summary.length < 8 || summary.length > 200) throw new Error("say in one sentence (8 to 200 characters) what the change does, for the person");
    const list = Array.isArray(v.files) ? v.files : [{ file: v.file, edits: v.edits }];
    if (!list.length || list.length > 4) throw new Error("an edit changes one to four files");
    const files = [];
    const seen = new Set();
    for (const f of list) {
      const rel = safePath(this.flakeDir, f?.file);
      if (seen.has(rel)) throw new Error(`${rel} is named twice; put all its replacements in one entry`);
      seen.add(rel);
      const path = join(this.flakeDir, rel);
      const before = await readOr(path, null);
      if (before === null) throw new Error(`there is no file ${rel}; edit an existing file (for a new module, add it to one that exists)`);
      files.push({ path, before, after: applyEdits(before, f.edits) });
    }
    const lines = files.map((f) => `${relative(this.flakeDir, f.path)}\n${diffLines(f.before, f.after)}`).join("\n\n");
    return { value: files.map((f) => relative(this.flakeDir, f.path)).join(", "), sentence: summary, lines, commitMessage: summary.replace(/\.$/, ""), files };
  }

  /** The files of an earlier commit as they were before it, if nothing changed them since. */
  async proposeUndo(commit) {
    const c = String(commit || "").trim();
    if (!/^[0-9a-f]{4,40}$/.test(c)) throw new Error("name the commit to undo (list_changes shows them)");
    const git = (args) => exec("git", ["-C", this.flakeDir, ...args]);
    const parents = (await git(["rev-list", "--parents", "-n", "1", c]).catch(() => "")).trim().split(" ");
    if (parents.length !== 2) throw new Error(parents.length > 2 ? "that is a merge; undo its changes one by one" : `there is no commit ${c} with a parent in the configuration`);
    const subject = (await git(["show", "-s", "--format=%s", c])).trim();
    const changed = (await git(["diff-tree", "--no-commit-id", "--name-only", "-r", c])).split("\n").filter(Boolean);
    if (!changed.length || changed.length > 4) throw new Error(changed.length ? "that commit changed more than four files; undo it by hand" : "that commit changed no files");
    const files = [];
    for (const rel of changed) {
      safePath(this.flakeDir, rel);
      const path = join(this.flakeDir, rel);
      const now = await readOr(path, null);
      const at = await git(["show", `${c}:${rel}`]).catch(() => null);
      const was = await git(["show", `${c}^:${rel}`]).catch(() => null);
      if (now !== at) throw new Error(`${rel} changed after that commit; undo the later change first`);
      if (was === null || at === null) throw new Error(`that commit ${at === null ? "removed" : "created"} ${rel}; undo it by hand`);
      files.push({ path, before: now, after: was });
    }
    const lines = files.map((f) => `${relative(this.flakeDir, f.path)}\n${diffLines(f.before, f.after)}`).join("\n\n");
    return { value: c, sentence: `Undo "${subject}" (${c}): the configuration goes back to how it was before it.`, lines, commitMessage: `Undo: ${subject}`, files };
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
    // Before anything is written: nothing else is building on these files,
    // and they are still what the proposal was made from.
    const refuse = (why) => {
      p.status = "failed";
      p.progress = `Nothing changed: ${why}`;
      this.emit(p);
      return this.view(p);
    };
    for (const other of this.proposals.values()) {
      if (other !== p && ["building", "built", "switching"].includes(other.status) && other.files.some((f) => p.files.some((g) => g.rel === f.rel))) {
        return refuse(`${other.file} is already part of another change; approve or cancel that first.`);
      }
    }
    for (const f of p.files) {
      if ((await readOr(f.path, null)) !== f.before) return refuse(`${f.rel} changed since this was proposed; ask again.`);
    }
    if (p.inPlace) {
      const dirty = await exec("git", ["-C", this.flakeDir, "status", "--porcelain"]).catch(() => "");
      p.otherChanges = dirty.split("\n").filter(Boolean).filter((l) => !p.files.some((f) => l.endsWith(f.rel))).length;
      for (const f of p.files) {
        await mkdir(dirname(f.path), { recursive: true });
        await writeFile(f.path, f.after);
        // A flake in git sees only files git knows.
        if (f.before === null) await exec("git", ["-C", this.flakeDir, "add", "--", f.rel]).catch(() => {});
      }
    } else {
      // A copy of the root-owned flake with the edit: built, never written back by us.
      p.stage = join(this.workDir, `stage-${id.slice(0, 8)}`);
      await rm(p.stage, { recursive: true, force: true });
      await cp(this.flakeDir, p.stage, { recursive: true, filter: (src) => !/\/(result|\.git)$/.test(src) });
      await makeWritable(p.stage);
      // The copy is what gets built. Without the lock, Nix would resolve the
      // inputs again, and a machine with no network cannot do that.
      const lock = join(this.flakeDir, "flake.lock");
      if (await readOr(lock, null)) await cp(lock, join(p.stage, "flake.lock"));
      for (const f of p.files) {
        await mkdir(dirname(join(p.stage, f.rel)), { recursive: true });
        await writeFile(join(p.stage, f.rel), f.after);
      }
      flake = p.stage;
    }
    p.status = "building";
    p.progress = "Evaluating the configuration…";
    this.emit(p);
    const out = join(this.workDir, `result-${id.slice(0, 8)}`);
    p.link = out;
    try {
      await this.compile(p, flake);
      // Stopped in the moment between the build and this.
      if (p.cancelled) throw Object.assign(new Error("stopped"), { stopped: true });
      p.status = "built";
      p.progress = "Built. Nothing has changed yet.";
    } catch (e) {
      await this.putBack(p);
      if (p.buildLog) await writeFile(join(this.workDir, `build-${id.slice(0, 8)}.log`), p.buildLog).catch(() => {});
      if (e.stopped || p.cancelled) {
        p.status = "cancelled";
        p.progress = "Stopped. Nothing changed.";
        if (p.link) await rm(p.link, { force: true });
        this.proposals.delete(p.id);
      } else {
        p.status = "failed";
        p.progress = `The build failed, so nothing changed. ${e.message}`.slice(0, 1200);
      }
    }
    this.emit(p);
    return this.view(p);
  }

  /**
   * Build the system the files in `flake` describe, and remember which
   * inputs (flake.lock) it was built on: the hourly update may move them
   * while a built change waits for its yes.
   */
  async compile(p, flake) {
    p.lock = await this.lockSum();
    // Kept with the build log: a failed offline build is otherwise only "Cannot build".
    const names = await readdir(flake).catch(() => []);
    const lockHere = await readOr(join(flake, "flake.lock"), "");
    const head = `flake ${flake}\nfiles ${names.sort().join(" ")}\nlock ${lockHere ? sha256(lockHere) : "MISSING"}\n`;
    await new Promise((resolve, reject) => {
      // The out-link is a GC root: the approved path cannot be collected before the switch.
      const ref = `${flake}#nixosConfigurations.${this.host}.config.system.build.toplevel`;
      const child = spawn("nix", ["build", "--print-out-paths", "--out-link", p.link, ref, "--log-format", "bar-with-logs"], { cwd: this.workDir });
      p.child = child;
      let tail = "";
      let logText = "";
      const onData = (b) => {
        const chunk = b.toString();
        logText += chunk;
        tail = (tail + chunk).slice(-4000);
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
      child.on("close", (code) => {
        p.child = null;
        p.buildLog = head + logText;
        if (p.cancelled) {
          reject(Object.assign(new Error("stopped"), { stopped: true }));
          return;
        }
        if (code === 0) {
          resolve();
          return;
        }
        // Which inputs this copy actually resolved. Only on failure: metadata evaluates the flake.
        const fail = () => {
          // The last lines are only "Cannot build …". The reason is earlier.
          const why = logText
            .split("\n")
            .map((l) => l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim())
            .filter((l) => /error|failed|unable|No space|cannot/i.test(l))
            .slice(-12)
            .join("\n");
          reject(new Error(why || `build failed (${code})`));
        };
        exec("nix", ["flake", "metadata", "--json", flake], { timeout: 120000 })
          .then((meta) => {
            p.buildLog = `${head}${meta}\n${logText}`;
          })
          .catch((e) => {
            p.buildLog = `${head}${String(e.message || e)}\n${logText}`;
          })
          .finally(fail);
      });
    });
    p.storePath = await readlink(p.link);
    const diff = await exec("nix", ["store", "diff-closures", "/run/current-system", p.storePath]).catch(() => "");
    p.closure = diff
      .split("\n")
      .map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").trim())
      .filter(Boolean)
      .slice(0, 12);
  }

  /** The settings file as it is without the changes that still wait for a yes. */
  approved(text) {
    for (const p of [...this.proposals.values()].reverse()) {
      if (!p.inPlace || !["building", "built", "switching"].includes(p.status)) continue;
      for (const f of p.files) if (f.path === this.state.settingsFile && f.before !== null) text = text === f.after ? f.before : without(text, f.before, f.after);
    }
    return text;
  }

  lockSum() {
    return readOr(join(this.flakeDir, "flake.lock"), "").then(sha256);
  }

  /** Undo the edit (in place) or drop the copy (staged). */
  async putBack(p) {
    if (p.inPlace) {
      for (const f of p.files) {
        if (f.before === null) {
          await exec("git", ["-C", this.flakeDir, "rm", "-q", "--cached", "--force", "--", f.rel]).catch(() => {});
          await rm(f.path, { force: true });
        } else {
          // Kept meanwhile by other changes: only this one is taken out.
          const now = await readOr(f.path, null);
          await writeFile(f.path, now === null || now === f.after ? f.before : without(now, f.before, f.after));
        }
      }
    }
    if (p.stage) await rm(p.stage, { recursive: true, force: true });
  }

  /** Switch to exactly the built system, through the system's own approval dialog. */
  async approve(id) {
    const p = this.get(id);
    if (p.status !== "built" || !p.storePath?.startsWith("/nix/store/")) throw new Error("build it first");
    // The update came in while this waited: switching to what was built
    // would put the older system back (seen 2026-12-23). Built again first.
    if (p.lock !== (await this.lockSum())) {
      p.status = "building";
      p.progress = "This computer was updated meanwhile. Building your change on the new one…";
      this.emit(p);
      try {
        if (p.stage) await cp(join(this.flakeDir, "flake.lock"), join(p.stage, "flake.lock"));
        await this.compile(p, p.stage || this.flakeDir);
      } catch (e) {
        await this.putBack(p);
        p.status = "failed";
        p.progress = `The build failed, so nothing changed. ${e.message}`.slice(0, 600);
        await rm(p.link, { force: true });
        this.emit(p);
        return this.view(p);
      }
    }
    p.status = "switching";
    p.progress = "Waiting for your password in the system dialog…";
    this.emit(p);
    const args = p.inPlace
      ? ["/bin/sh", "-c", `set -e; ${FORGET_BUILT}; nix-env -p /nix/var/nix/profiles/system --set "$1"; exec "$1/bin/switch-to-configuration" switch`, "switch", p.storePath]
      : (() => {
          const quad = (f) => [f.rel, join(p.stage, f.rel), sha256(f.after), f.before === null ? "absent" : sha256(f.before)];
          const [first, ...rest] = p.files;
          return ["/bin/sh", "-c", STAGED_SWITCH, "switch", this.flakeDir, ...quad(first), p.storePath, ...rest.flatMap(quad)];
        })();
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
      const rels = p.files.map((f) => f.rel);
      await exec("git", ["-C", this.flakeDir, "add", "--", ...rels]);
      await exec("git", ["-C", this.flakeDir, "commit", "--no-verify", "-q", "-m", `${p.commitMessage}\n\nChanged-with: Virgil (Tlonix guide)\nSystem: ${p.storePath}`, "--only", "--", ...rels]).catch((e) => this.log(`commit: ${e.message}`));
    } else {
      await this.state.remember(p.commitMessage, null).catch((e) => this.log(`history: ${e.message}`));
    }
    this.events?.emit("recent", null);
  }

  async cancel(id) {
    const p = this.get(id);
    if (p.status === "switching") throw new Error("the password dialog is the system's; dismiss it there");
    if (p.status === "building") {
      p.cancelled = true;
      p.child?.kill("SIGTERM");
      p.progress = "Stopping…";
      this.emit(p);
      return this.view(p);
    }
    if (p.status === "built" || p.status === "failed") await this.putBack(p);
    if (p.link) await rm(p.link, { force: true });
    p.status = "cancelled";
    p.progress = "Left as it was.";
    this.emit(p);
    this.proposals.delete(id);
    return this.view(p);
  }
}
