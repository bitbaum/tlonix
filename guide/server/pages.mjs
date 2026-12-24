// The pages of KDE's System Settings that are on this computer, so that
// searching in Virgil finds also what he has no control of his own for. A page
// is opened by a name from this list, never by words from a person or a model.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { openPage } from "./screens.mjs";

const DIRS = ["/run/current-system/sw/share/applications", "/usr/share/applications"];

/** The plain (untranslated) lines of a .desktop file's first group. */
export function readEntry(text) {
  const out = {};
  for (const line of text.split("\n").slice(1)) {
    if (line.startsWith("[")) break;
    const m = /^([A-Za-z-]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

export async function systemPages({ dirs = DIRS } = {}) {
  const found = new Map();
  for (const dir of dirs)
    for (const file of await readdir(dir).catch(() => [])) {
      const id = /^(kcm_[\w-]+)\.desktop$/.exec(file)?.[1];
      if (!id || found.has(id)) continue;
      const e = readEntry(await readFile(join(dir, file), "utf8").catch(() => ""));
      if (!e.Name || e.Hidden === "true") continue;
      found.set(id, { id, name: e.Name, about: e.Comment || "", words: (e["X-KDE-Keywords"] || e.Keywords || "").toLowerCase().split(/[;,]/).map((w) => w.trim()).filter(Boolean) });
    }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function openSystemPage(id, { dirs = DIRS, open = openPage } = {}) {
  const page = (await systemPages({ dirs })).find((p) => p.id === id);
  if (!page) throw new Error("System Settings has no such page on this computer");
  await open(page.id);
  return page;
}
