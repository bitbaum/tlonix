// The pages of KDE's System Settings that are on this computer, so that
// searching in Virgil finds also what he has no control of his own for. Read
// where System Settings reads them: each page is a plugin that says its name,
// the words it is found by, in every language, and what it is for. A page is
// opened by a name from this list, never by words from a person or a model.
import { open, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { openPage } from "./screens.mjs";

const DIRS = ["/run/current-system/sw/lib/qt-6/plugins/plasma/kcms", "/usr/lib/qt6/plugins/plasma/kcms", "/usr/lib/x86_64-linux-gnu/qt6/plugins/plasma/kcms"];
const INSIDE = ["", "systemsettings", "systemsettings_qwidgets"];
// Qt puts what a plugin says about itself at the start of its file: this mark, four bytes, then CBOR.
const MARK = Buffer.from("qt-project!\0");
const HEAD = 256 * 1024;

/** Enough CBOR (RFC 8949) for that: numbers, words, lists and maps. */
export function readCbor(b) {
  let at = 0;
  const count = (small) => {
    const bytes = { 24: 1, 25: 2, 26: 4, 27: 8 }[small];
    if (!bytes) return small;
    at += bytes;
    return bytes === 8 ? Number(b.readBigUInt64BE(at - 8)) : b.readUIntBE(at - bytes, bytes);
  };
  const item = () => {
    const head = b.readUInt8(at++);
    const kind = head >> 5;
    const small = head & 31;
    const n = count(small);
    const more = (i) => (small === 31 ? b[at] !== 0xff || (at++, false) : i < n);
    if (kind === 0) return n;
    if (kind === 1) return -1 - n;
    if (kind === 2 || kind === 3) {
      if (small !== 31) return b.toString("utf8", at, (at += n));
      let s = "";
      while (more()) s += item();
      return s;
    }
    if (kind === 4) {
      const list = [];
      while (more(list.length)) list.push(item());
      return list;
    }
    if (kind === 5) {
      const map = {};
      for (let i = 0; more(i); i++) {
        const key = item();
        map[key] = item();
      }
      return map;
    }
    if (kind === 6) return item();
    return { 20: false, 21: true }[small] ?? null;
  };
  return item();
}

async function saysOf(file, buffer) {
  const f = await open(file);
  try {
    const { bytesRead } = await f.read(buffer, 0, buffer.length, 0);
    const at = buffer.subarray(0, bytesRead).indexOf(MARK);
    if (at < 0) return null;
    return Object.values(readCbor(buffer.subarray(at + MARK.length + 4, bytesRead))).find((v) => v?.KPlugin) ?? null;
  } finally {
    await f.close();
  }
}

/** "de_CH.UTF-8" is looked for as de_CH, then as de. */
const tongues = (env) => (env.LANGUAGE || env.LC_ALL || env.LC_MESSAGES || env.LANG || "").split(":").flatMap((l) => {
  const full = l.replace(/[.@].*$/, "");
  return [full, full.split("_")[0]];
}).filter(Boolean);
const list = (v) => [v ?? []].flat().join(",").split(/[;,]/).map((w) => w.trim()).filter(Boolean);

let known = { of: "", pages: [] };

export async function systemPages({ dirs = DIRS, env = process.env } = {}) {
  const langs = tongues(env);
  // A new version of the system has other files, at another real place.
  const of = [...(await Promise.all(dirs.map((d) => realpath(d).catch(() => "")))), ...langs].join("\n");
  if (known.of === of) return known.pages;
  const screen = env.XDG_SESSION_TYPE === "x11" ? "xcb" : "wayland";
  const found = new Map();
  const buffer = Buffer.alloc(HEAD);
  for (const dir of dirs.flatMap((d) => INSIDE.map((i) => join(d, i))))
    for (const file of (await readdir(dir).catch(() => [])).sort()) {
      const id = /^(kcm_[\w-]+)\.so$/.exec(file)?.[1];
      if (!id || found.has(id)) continue;
      const m = await saysOf(join(dir, file), buffer).catch(() => null);
      // As System Settings itself decides: a page without a place is not in it,
      // some are for phones, some for the other way to draw a screen.
      if (!m?.KPlugin.Name || !m["X-KDE-System-Settings-Parent-Category"]) continue;
      const forms = list(m.KPlugin.FormFactors);
      const screens = list(m["X-KDE-OnlyShowOnQtPlatforms"]);
      if ((forms.length && !forms.includes("desktop")) || (screens.length && !screens.includes(screen))) continue;
      const own = (o, key) => langs.map((l) => o[`${key}[${l}]`]).find(Boolean) ?? o[key];
      const name = own(m.KPlugin, "Name");
      const words = [...list(own(m, "X-KDE-Keywords")), ...list(m["X-KDE-Keywords"]), m.KPlugin.Name].map((w) => w.toLowerCase());
      found.set(id, { id, name, about: own(m.KPlugin, "Description") || "", words: [...new Set(words)].filter((w) => w !== name.toLowerCase()) });
    }
  known = { of, pages: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)) };
  return known.pages;
}

export async function openSystemPage(id, { open: show = openPage, ...where } = {}) {
  const page = (await systemPages(where)).find((p) => p.id === id);
  if (!page) throw new Error("System Settings has no such page on this computer");
  await show(page.id);
  return page;
}
