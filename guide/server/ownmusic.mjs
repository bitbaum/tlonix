// The person's own music: the files in their music folder, found by the names
// of folders and files (Artist/Album/03 Title.flac, "Artist - Title.mp3").
// Nothing is written and nothing is kept; the folder is read when asked.

import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, join, relative, sep } from "node:path";
import { alike, NEAR, plain, sound } from "./artists.mjs";

const SOUND = new Set([".mp3", ".flac", ".ogg", ".opus", ".oga", ".m4a", ".aac", ".wav", ".aif", ".aiff", ".wma", ".ape", ".wv", ".alac"]);
const MOST = 50_000;

/** Where music is kept here, as the desktop has it. */
export async function musicDir(env = process.env) {
  const home = env.HOME || homedir();
  const dirs = await readFile(join(env.XDG_CONFIG_HOME || join(home, ".config"), "user-dirs.dirs"), "utf8").catch(() => "");
  const set = /^XDG_MUSIC_DIR="(.+)"$/m.exec(dirs)?.[1].replace(/^\$HOME/, home);
  return set && set.replace(/\/$/, "") !== home ? set : join(home, "Music");
}

async function files(root) {
  const out = [];
  const look = async (dir, deep) => {
    if (deep > 7 || out.length >= MOST) return;
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith(".")) continue;
      if (e.isDirectory()) await look(join(dir, e.name), deep + 1);
      else if (e.isFile() && SOUND.has(extname(e.name).toLowerCase()) && out.length < MOST) out.push(join(dir, e.name));
    }
  };
  await look(root, 0);
  return out;
}

/** What the path says: the title, and everything it may be found by. */
export function readPath(root, path) {
  const parts = relative(root, path).split(sep);
  const file = basename(parts.pop(), extname(path)).replace(/_/g, " ").replace(/^\s*(?:\d{1,2}[-.])?\d{1,3}(?:\s*[-.)]\s*|\s+)(?=\S)/, "");
  const halves = file.split(/\s+[-–—]\s+/).map((s) => s.replace(/^\d{1,3}$/, "").trim()).filter(Boolean);
  const title = halves.at(-1) ?? file;
  const by = parts[0] ?? (halves.length > 1 ? halves[0] : "");
  return { path, title, by, names: [...new Set([...parts, ...halves, file].filter(Boolean))], order: relative(root, path) };
}

/** "Windowlicker by Aphex Twin" → title and artist. */
const split = (text) => /^(.+?) (?:by|von|de|por|from) (.+)$/i.exec(text)?.slice(1) ?? null;

/** The person's files these words mean, in the order of their folders; or []. */
export function matching(tracks, text) {
  const pair = split(text);
  if (pair) {
    const [what, who] = pair.map(plain);
    const both = tracks.filter((t) => plain(t.title) === what && t.names.some((n) => plain(n) === who));
    if (both.length) return both;
  }
  const want = plain(text);
  const named = tracks.filter((t) => t.names.some((n) => plain(n) === want || plain(n).replace(/^the /, "") === want));
  if (named.length) return named;
  const all = want.split(" ");
  if (all.length > 1) {
    const inside = tracks.filter((t) => all.every((w) => ` ${plain(t.order)} `.includes(` ${w} `)));
    if (inside.length) return inside;
  }
  const heard = sound(text);
  if (heard.length < 5) return [];
  let best = NEAR;
  const near = new Map();
  for (const n of new Set(tracks.flatMap((t) => t.names))) {
    const s = alike(heard, sound(n), best);
    if (s >= best) near.set(n, (best = s));
  }
  return tracks.filter((t) => t.names.some((n) => near.get(n) === best));
}

/** The files for these words ("" for all of it), as something the player takes. */
export async function ownMusic(text, { dir } = {}) {
  const root = dir ?? (await musicDir());
  const tracks = (await files(root)).map((p) => readPath(root, p)).sort((a, b) => a.order.localeCompare(b.order, undefined, { numeric: true }));
  const found = /^(?:my|meine|ma|mes|mi|mis|minha|minhas)(?: own)?(?: (?:music|musik|musique|musica|songs?|files|library))?$/.test(plain(text)) ? tracks : matching(tracks, text);
  return found.map((t) => ({ name: t.title, by: t.by, path: t.path }));
}
