// Web apps (apps.json entries with `web`): a menu entry of the person's own,
// in ~/.local/share/applications, that opens the address in a window of its
// own. Nothing is built and nothing is installed system-wide, so adding one
// is instant and removing it is deleting one file. Virgil never opens these
// addresses himself: `tlonix-guide web ID` hands them to a browser window.

import { spawn } from "node:child_process";
import { access, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { webApp } from "./apps.mjs";

const PREFIX = "tlonix-web-";

export function applicationsDir(env = process.env) {
  return join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "applications");
}

const fileOf = (id, dir) => join(dir, `${PREFIX}${id}.desktop`);

/** The desktop entry for one web app. Exec names the command, not a store
 *  path, so the entry keeps working after every update. */
export function desktopEntry(app) {
  const clean = (s) => String(s).replace(/[\r\n]+/g, " ");
  return [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${clean(app.name)}`,
    `Comment=${clean(app.summary)}`,
    `Exec=tlonix-guide web ${app.id}`,
    "Icon=applications-internet",
    "Categories=Network;",
    `StartupWMClass=${PREFIX}${app.id}`,
    "X-Tlonix-Added-By=Virgil",
    "",
  ].join("\n");
}

/** The web apps this person has added, by id. */
export async function addedWebApps(dir = applicationsDir()) {
  const names = await readdir(dir).catch(() => []);
  return names.filter((n) => n.startsWith(PREFIX) && n.endsWith(".desktop")).map((n) => n.slice(PREFIX.length, -".desktop".length));
}

export async function addWebApp(id, dir = applicationsDir()) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  await mkdir(dir, { recursive: true });
  await writeFile(fileOf(id, dir), desktopEntry(app));
  return { added: id, sentence: `${app.name} is in your apps now. It opens in a window of its own.` };
}

export async function removeWebApp(id, dir = applicationsDir()) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  await rm(fileOf(id, dir), { force: true });
  return { removed: id, sentence: `${app.name} is gone from your apps.` };
}

async function onPath(name, env = process.env) {
  for (const dir of (env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    try {
      await access(join(dir, name));
      return join(dir, name);
    } catch {
      /* not here */
    }
  }
  return null;
}

// Browsers that can open a page as an app window of its own (--app).
const APP_BROWSERS = ["chromium", "brave", "google-chrome-stable", "google-chrome", "vivaldi", "microsoft-edge"];

/** How a web app is opened: a Chromium-family browser's app window if one is
 *  installed, else Virgil's own window program in its web-app shape. */
export async function webLaunch(id, env = process.env) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  for (const b of APP_BROWSERS) {
    const path = await onPath(b, env);
    if (path) return { cmd: path, args: [`--app=${app.web}`, `--class=${PREFIX}${id}`] };
  }
  if (env.TLONIX_GUIDE_SHELL) return { cmd: env.TLONIX_GUIDE_SHELL, args: ["--web", app.web, `${PREFIX}${id}`, app.name] };
  return { cmd: "xdg-open", args: [app.web] };
}

export async function openWebApp(id, env = process.env) {
  const { cmd, args } = await webLaunch(id, env);
  spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
}
