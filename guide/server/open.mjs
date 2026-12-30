// Opening things for the person: an app that is installed, or a service that
// lives on the web, put among their apps on the way. Started through systemd,
// as Plasma starts apps, so it does not end when Virgil is updated.

import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { normalise } from "../shared/match.mjs";
import { WEB_APPS } from "./apps.mjs";
import { isTerminal, tabInOpenTerminal } from "./terminal.mjs";
import { addedWebApps, addWebApp, applicationsDir, nameWindow, ownWindow, webLaunch } from "./webapps.mjs";

export function launch(cmd, args, start = spawn) {
  return new Promise((resolve, reject) => {
    const p = start("systemd-run", ["--user", "--collect", "--quiet", "--slice=app.slice", "--", cmd, ...args], { stdio: "ignore" });
    p.once("error", reject);
    p.once("exit", (code) => (code === 0 ? resolve() : reject(new Error("it did not start"))));
  });
}

/** The apps installed: [{ name, also, hidden, file }], the person's own first. hidden: not shown in the menu. */
export async function menuApps(env = process.env) {
  const dirs = [applicationsDir(env), ...(env.XDG_DATA_DIRS || `${homedir()}/.nix-profile/share:/run/current-system/sw/share`).split(delimiter).map((d) => join(d, "applications"))];
  const out = [];
  const seen = new Set();
  for (const dir of new Set(dirs)) {
    for (const f of await readdir(dir).catch(() => [])) {
      if (!f.endsWith(".desktop") || seen.has(f)) continue;
      seen.add(f);
      const text = (await readFile(join(dir, f), "utf8").catch(() => "")).split(/^\[(?!Desktop Entry\])/m)[0];
      const field = (k) => new RegExp(`^${k}=(.*)$`, "m").exec(text)?.[1].trim();
      if (field("Type") !== "Application" || field("Hidden") === "true" || !field("Name")) continue;
      out.push({ name: field("Name"), also: field("GenericName") || "", what: field("Comment") || "", kinds: (field("Categories") || "").split(";").filter(Boolean), words: (field("Keywords") || "").split(";").filter(Boolean), hidden: field("NoDisplay") === "true", file: join(dir, f) });
    }
  }
  return out;
}

// The desktop's own names for kinds of program, in words people use.
const KIND_WORDS = {
  Graphics: "pictures photos images",
  AudioVideo: "music sound video film",
  Audio: "music sound",
  Video: "video film",
  Office: "writing documents tables slides",
  Development: "programming code building",
  Network: "internet web mail chat",
  Game: "games play",
  Education: "learning",
  Science: "science",
  System: "system",
  Utility: "tools",
  Settings: "settings",
};

const SMALL_WORDS = new Set("a an the my some something anything for to with of and or app apps program programs edit editing make making open do have i is there".split(" "));

/**
 * What is installed on this computer, read now and never remembered: the
 * programs the menu shows, each with what it is for. `about` narrows it by
 * plain words ("photos", "write", "terminal"): every word must be in the
 * name, what it says of itself, or its kind. Menu entries for web services
 * say so, because they are a window onto a site, not a program.
 */
export async function installedApps({ about = "", apps, limit = 60 } = {}) {
  const list = (apps || (await menuApps())).filter((a) => !a.hidden);
  // "something to edit my photos" asks about photos: the small words say nothing of a program.
  const wanted = normalise(about)
    .split(" ")
    .filter((w) => w && !SMALL_WORDS.has(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w))
    .slice(0, 5);
  const hay = (a) => normalise([a.name, a.also, a.what || "", ...(a.words || []), ...(a.kinds || []), ...(a.kinds || []).map((k) => KIND_WORDS[k] || "")].join(" "));
  const hits = list.filter((a) => {
    const h = hay(a);
    return wanted.every((w) => h.includes(w));
  });
  const seen = new Set();
  const out = [];
  for (const a of hits.sort((x, y) => x.name.localeCompare(y.name))) {
    if (seen.has(a.name)) continue;
    seen.add(a.name);
    out.push({ name: a.name, ...(a.also && a.also !== a.name ? { is: a.also } : {}), ...(a.what ? { what: a.what.slice(0, 120) } : {}), ...(basename(a.file).startsWith("tlonix-web-") ? { web: true } : {}) });
  }
  return { count: out.length, apps: out.slice(0, limit), ...(out.length > limit ? { more: out.length - limit } : {}) };
}

const same = (a, b) => normalise(a) === normalise(b);
const webNamed = (name) => WEB_APPS.find((a) => a.id === name || same(a.name, name) || (a.aliases || []).some((x) => same(x, name)));

/** The installed app or known web service with exactly this name, or null. */
export async function findToOpen(name, apps) {
  const list = apps || (await menuApps());
  // What the menu shows comes first; a program kept out of it (kitty) still opens by its own name.
  const app = list.find((a) => !a.hidden && same(a.name, name)) || list.find((a) => !a.hidden && a.also && same(a.also, name)) || list.find((a) => a.hidden && same(a.name, name));
  const web = webNamed(name);
  // Our own menu entries for web services open through their catalogue entry.
  if (app && !basename(app.file).startsWith("tlonix-web-")) return { kind: "app", name: app.name, file: app.file };
  return web ? { kind: "web", name: web.name, id: web.id } : null;
}

export async function openThing(found, { start = spawn, dir, tab = tabInOpenTerminal } = {}) {
  if (found.kind === "app") {
    if (isTerminal(found.file) && (await tab())) return { opened: found.name, tab: true };
    await launch("kioclient", ["exec", found.file], start);
    return { opened: found.name };
  }
  const had = (await addedWebApps(dir)).includes(found.id);
  if (!had) await addWebApp(found.id, dir);
  const { cmd, args } = ownWindow(found.id) ?? (await webLaunch(found.id));
  await nameWindow(found.id, cmd, dir).catch(() => {});
  await launch(cmd, args, start);
  return { opened: found.name, ...(had ? {} : { added: "It is in the person's apps now, and opens in a window of its own." }) };
}
