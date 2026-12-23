// Opening things for the person: an app that is installed, or a service that
// lives on the web, put among their apps on the way. Started through systemd,
// as Plasma starts apps, so it does not end when Virgil is updated.

import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { normalise } from "../shared/match.mjs";
import { WEB_APPS } from "./apps.mjs";
import { addedWebApps, addWebApp, applicationsDir, webLaunch } from "./webapps.mjs";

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
      out.push({ name: field("Name"), also: field("GenericName") || "", hidden: field("NoDisplay") === "true", file: join(dir, f) });
    }
  }
  return out;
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

export async function openThing(found, { start = spawn, dir } = {}) {
  if (found.kind === "app") {
    await launch("kioclient", ["exec", found.file], start);
    return { opened: found.name };
  }
  const had = (await addedWebApps(dir)).includes(found.id);
  if (!had) await addWebApp(found.id, dir);
  const { cmd, args } = await webLaunch(found.id);
  await launch(cmd, args, start);
  return { opened: found.name, ...(had ? {} : { added: "It is in the person's apps now, and opens in a window of its own." }) };
}
