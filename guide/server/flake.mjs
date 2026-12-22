// The flake as the model may see and change it: paths confined to the flake,
// secret files unreadable, secret values redacted, edits as exact
// replacements, and the risk of an edit read from the lines it touches.
// Pure functions over text and paths; the change engine (system.mjs) does
// the writing, the building and the switching.

import { open, readdir, stat } from "node:fs/promises";
import { isAbsolute, join, normalize, relative, sep } from "node:path";

const MAX_READ = 256 << 10;
const MAX_FILES = 400;

/** Files a model never reads or writes, whatever it says. */
const SECRET_PATH = /(^|\/)(secrets?|\.secrets?)(\/|$)|\.age$|\.key$|\.pem$|\.p12$|\.gpg$|(^|\/)\.env(\.|$)|sops|(^|\/)id_(rsa|ed25519|ecdsa)|\.kdbx$|(^|\/)hardware-configuration\.nix\.bak$/i;
const SKIP_DIR = new Set([".git", "result", "node_modules", ".direnv"]);

/** A value after one of these names is replaced by [redacted] before a model sees it. */
const SECRET_VALUE = /^(\s*[\w."-]*(?:password|passwd|hashedPassword|secret|token|apiKey|api_key|privateKey|private_key|psk|initialPassword)[\w"-]*\s*=\s*)("(?:[^"\\]|\\.)*"|''[\s\S]*?''|[^;\n]+)(\s*;)/gim;

export const REDACTED = "[redacted]";

/** A path inside the flake, as given by a model: relative, inside, not secret. Returns the relative path. */
export function safePath(flakeDir, rel) {
  if (typeof rel !== "string" || !rel.trim()) throw new Error("name a file inside the configuration, e.g. configuration.nix");
  const clean = normalize(rel.trim()).replace(/^\.\/+/, "");
  if (isAbsolute(clean) || clean === ".." || clean.startsWith(`..${sep}`)) throw new Error(`${rel} is outside the configuration`);
  const back = relative(flakeDir, join(flakeDir, clean));
  if (back.startsWith("..") || isAbsolute(back)) throw new Error(`${rel} is outside the configuration`);
  if (clean.split(sep).some((p) => SKIP_DIR.has(p))) throw new Error(`${rel} is not part of the configuration`);
  if (SECRET_PATH.test(clean)) throw new Error(`${rel} holds secrets; Virgil does not read or change it`);
  return clean;
}

export function redact(text) {
  // Switches, numbers, paths to a secret file and references are not secrets
  // ("PasswordAuthentication = false", "passwordFile = /run/…", "config.sops…").
  const harmless = /^(?:true|false|null|-?\d+(?:\.\d+)?|"?\.{0,2}\/[^"]*"?|config\.[\w.]+|[\w.]*secrets?[\w.]*\.path)$/;
  return text.replace(SECRET_VALUE, (all, head, v, tail) => (harmless.test(v.trim()) ? all : `${head}"${REDACTED}"${tail}`));
}

/** The configuration's files, for a model to find its way: relative paths and sizes. */
export async function listFiles(flakeDir) {
  const out = [];
  async function walk(dir, depth) {
    if (depth > 5 || out.length >= MAX_FILES) return;
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (SKIP_DIR.has(e.name) || (e.name.startsWith(".") && e.name !== ".sops.yaml")) continue;
      const abs = join(dir, e.name);
      const rel = relative(flakeDir, abs);
      if (SECRET_PATH.test(rel)) continue;
      if (e.isDirectory()) await walk(abs, depth + 1);
      else if (e.isFile() && /\.(nix|json|toml|ya?ml|conf|lock|md|kdl|lua|css|qml|js)$/i.test(e.name)) {
        out.push({ path: rel, bytes: (await stat(abs)).size });
        if (out.length >= MAX_FILES) return;
      }
    }
  }
  await walk(flakeDir, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** One file, redacted, with a line range. */
export async function readConfig(flakeDir, rel, { from = 1, lines = 400 } = {}) {
  const path = safePath(flakeDir, rel);
  const abs = join(flakeDir, path);
  // One handle for the check and the read: the file measured is the file read.
  const fh = await open(abs, "r").catch(() => null);
  if (!fh) throw new Error(`there is no file ${path} in the configuration`);
  let raw;
  try {
    const s = await fh.stat();
    if (!s.isFile()) throw new Error(`there is no file ${path} in the configuration`);
    if (s.size > MAX_READ) throw new Error(`${path} is too large to read (${s.size} bytes)`);
    raw = await fh.readFile("utf8");
  } finally {
    await fh.close();
  }
  const all = redact(raw).split("\n");
  const start = Math.max(1, Math.floor(Number(from) || 1));
  const count = Math.min(800, Math.max(1, Math.floor(Number(lines) || 400)));
  const slice = all.slice(start - 1, start - 1 + count);
  return { path, totalLines: all.length, from: start, text: slice.join("\n"), more: start - 1 + count < all.length };
}

/**
 * Exact replacements, applied in order: each old text must occur exactly
 * once at the time it is applied. An old text that contains a redacted value
 * can never match, so a model cannot rewrite a secret it was not shown.
 */
export function applyEdits(text, edits) {
  if (!Array.isArray(edits) || !edits.length) throw new Error("an edit needs at least one replacement");
  if (edits.length > 24) throw new Error("at most 24 replacements in one change");
  let out = text;
  for (const [i, e] of edits.entries()) {
    const oldText = String(e?.old_text ?? "");
    const newText = String(e?.new_text ?? "");
    if (oldText === "" && text !== "") throw new Error(`replacement ${i + 1}: old_text is empty; quote the lines to change`);
    if (oldText.includes(REDACTED) || newText.includes(REDACTED)) throw new Error(`replacement ${i + 1} touches a redacted secret; secrets are changed by hand`);
    if (oldText === "") {
      out = newText;
      continue;
    }
    const at = out.indexOf(oldText);
    if (at < 0) throw new Error(`replacement ${i + 1}: old_text is not in the file; read it again and quote it exactly`);
    if (out.indexOf(oldText, at + 1) >= 0) throw new Error(`replacement ${i + 1}: old_text occurs more than once; quote more of the surrounding lines`);
    out = out.slice(0, at) + newText + out.slice(at + oldText.length);
  }
  if (out === text) throw new Error("the edit changes nothing");
  if (!out.trim()) throw new Error("the edit would leave the file empty");
  return out;
}

/** The lines that differ, as - and + lines, for the window. Line-based, small files. */
export function diffLines(before, after, context = 1) {
  const a = (before ?? "").split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let ea = a.length - 1;
  let eb = b.length - 1;
  while (ea >= start && eb >= start && a[ea] === b[eb]) {
    ea--;
    eb--;
  }
  const out = [];
  for (let i = Math.max(0, start - context); i < start; i++) out.push(`  ${a[i]}`);
  for (let i = start; i <= ea; i++) out.push(`- ${a[i]}`);
  for (let i = start; i <= eb; i++) out.push(`+ ${b[i]}`);
  for (let i = ea + 1; i <= Math.min(a.length - 1, ea + context); i++) out.push(`  ${a[i]}`);
  return out.slice(0, 120).join("\n");
}

const DATA = [/fileSystems/, /swapDevices/, /boot\.initrd\.luks/, /\bdisko\b/, /\bzfs\b/i, /\bbtrfs\b/i, /\bmkfs\b/, /\bwipefs\b/, /\bdd\s+if=/];
const CAREFUL = [/networking\.firewall/, /services\.openssh/, /\busers\.(users|groups|mutableUsers)/, /\bsecurity\./, /\bboot\./, /\bhardware\./, /\bnix\.settings/, /\bsystem\.stateVersion/, /\bnetworking\.(hostName|interfaces|wireless)/, /\bservices\.(xserver\.displayManager|displayManager)/];

/** The risk of a change, read from the lines it removes or adds. */
export function riskOf(lines) {
  const touched = lines
    .split("\n")
    .filter((l) => l.startsWith("- ") || l.startsWith("+ "))
    .join("\n");
  if (DATA.some((r) => r.test(touched))) return { level: "data", why: "This changes disks or where files are kept. A mistake here can make files unreachable, so look at exactly what changes before you say yes." };
  const hit = CAREFUL.find((r) => r.test(touched));
  if (hit) return { level: "careful", why: "This changes how the computer starts, who can log in, or what can reach it from the network. If it goes wrong, restart and choose the earlier entry in the list that appears." };
  return { level: "ordinary" };
}
