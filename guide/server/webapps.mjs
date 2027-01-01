// Web apps (apps.json entries with `web`): a menu entry of the person's own,
// in ~/.local/share/applications, that opens the address in a window of its
// own. Nothing is built and nothing is installed system-wide, so adding one
// is instant and removing it is deleting one file. Virgil never opens these
// addresses himself: `tlonix-guide web ID` hands them to a browser window.

import { spawn } from "node:child_process";
import { access, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WEB_APPS, webApp } from "./apps.mjs";
import { call, signal } from "./dbus.mjs";
import { isOurs } from "./ourapps.mjs";

const PREFIX = "tlonix-web-";

export function applicationsDir(env = process.env) {
  return join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "applications");
}

const fileOf = (id, dir) => join(dir, `${PREFIX}${id}.desktop`);

// An app's own icon, where the guide carries one (icons/<id>), is copied to
// the person's icon folder: the menu entry names it, never a store path.
const ICONS = fileURLToPath(new URL("../icons/", import.meta.url));
const iconPlaces = (id, dir) => [
  { from: join(ICONS, `${id}.svg`), to: join(dir, "../icons/hicolor/scalable/apps", `${PREFIX}${id}.svg`) },
  { from: join(ICONS, `${id}.png`), to: join(dir, "../icons/hicolor/128x128/apps", `${PREFIX}${id}.png`) },
];
/** Puts it there and names it; `tell` hears of one that was not there before. */
async function putIcon(id, dir, tell) {
  for (const { from, to } of iconPlaces(id, dir)) {
    const icon = await readFile(from).catch(() => null);
    if (!icon) continue;
    if (!(await readFile(to).catch(() => null))?.equals(icon)) {
      await mkdir(dirname(to), { recursive: true });
      // Never copied over the one before: what the guide carries is read-only on
      // a Tlonix machine, a copy of it is too, and the second one failed unseen.
      await rm(to, { force: true });
      await writeFile(to, icon);
      await tell();
    }
    return `${PREFIX}${id}`;
  }
  return undefined;
}

// The desktop reads which icon folders there are when it starts. In one made
// later it finds nothing, and the app is an empty page in the menu and in the
// taskbar until the next login. So it is told to read them again, as Plasma's
// own settings tell it of another set of icons.
async function lookAgain() {
  try {
    signal("/KIconLoader", "org.kde.KIconLoader", "iconChanged", "i", [0]);
    // `tlonix-guide web` ends right after this: once the bus has answered, the word is out.
    await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetId", "", [], undefined, 2000);
  } catch {
    /* no desktop to tell: it reads them when it starts */
  }
}
// (Only the person's own folder is one the desktop looks into.)
const teller = (dir) => (dir === applicationsDir() ? lookAgain : async () => {});

/** The desktop entry for one web app. Exec names the command, not a store
 *  path, so the entry keeps working after every update. */
export function desktopEntry(app, icon = "applications-internet") {
  const clean = (s) => String(s).replace(/[\r\n]+/g, " ");
  return [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${clean(app.name)}`,
    `Comment=${clean(app.summary)}`,
    `Exec=tlonix-guide web ${app.id}`,
    `Icon=${icon}`,
    "Categories=Network;",
    `StartupWMClass=${PREFIX}${app.id}`,
    "X-Tlonix-Added-By=Virgil",
    ...(app.id === "loki" ? [
      "Actions=Compute;",
      "",
      "[Desktop Action Compute]",
      "Name=Compute",
      "Exec=tlonix-guide web loki compute",
    ] : []),
    "",
  ].join("\n");
}

// A Chromium browser does not take the window's name from --class on Wayland. It
// calls it "<its own>-<site>_<path>-<profile>", and the desktop looks for an entry
// of that name to find the icon. So there is one, kept out of the menu.
// (Brave's was read from the browser itself; the others are Chromium's rule.)
const NAMES = { brave: "brave", chromium: "chrome", "google-chrome-stable": "chrome", "google-chrome": "chrome", vivaldi: "vivaldi", "microsoft-edge": "msedge" };
export function windowName(browser, url) {
  const u = new URL(url);
  return `${NAMES[browser]}-${`${u.hostname}_${u.pathname}`.replace(/[^A-Za-z0-9._-]/g, "_")}-Default`;
}
/** Before a web app opens in a browser: its window gets its own name and icon. */
export async function nameWindow(id, cmd, dir = applicationsDir(), at, tell = teller(dir)) {
  const browser = basename(cmd);
  const app = webApp(id);
  if (!app || !NAMES[browser]) return;
  await mkdir(dir, { recursive: true });
  const entry = desktopEntry(app, await putIcon(id, dir, tell)).replace(/^StartupWMClass=.*$/m, "NoDisplay=true");
  await writeFile(join(dir, `${windowName(browser, at ?? app.web)}.desktop`), entry);
}

/** The web apps this person has added, by id. */
export async function addedWebApps(dir = applicationsDir()) {
  const names = await readdir(dir).catch(() => []);
  return names.filter((n) => n.startsWith(PREFIX) && n.endsWith(".desktop")).map((n) => n.slice(PREFIX.length, -".desktop".length));
}

export async function addWebApp(id, dir = applicationsDir(), tell = teller(dir)) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  await mkdir(dir, { recursive: true });
  let fresh = false;
  await writeFile(fileOf(id, dir), desktopEntry(app, await putIcon(id, dir, async () => { fresh = true; })));
  if (fresh) await tell();
  return { added: id, sentence: `${app.name} is in your apps now. It opens in a window of its own.` };
}

export async function removeWebApp(id, dir = applicationsDir()) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  await rm(fileOf(id, dir), { force: true });
  // Its windows' names too, for every page it was opened at.
  const its = new RegExp(`^(?:${[...new Set(Object.values(NAMES))].join("|")})-${new URL(app.web).hostname.replaceAll(".", "\\.")}_.*\\.desktop$`);
  for (const f of await readdir(dir).catch(() => [])) if (its.test(f)) await rm(join(dir, f), { force: true });
  for (const { to } of iconPlaces(id, dir)) await rm(to, { force: true });
  return { removed: id, sentence: `${app.name} is gone from your apps.` };
}

/** The apps every Tlonix comes with: ours. Each is put in the menu once, and
 *  `file` remembers which, so one that was removed stays removed and one that
 *  joins the list later still arrives. Returns the ids added now. */
export async function addStandardApps(file, dir = applicationsDir(), tell = teller(dir)) {
  const given = new Set((await readFile(file, "utf8").catch(() => "")).split("\n").filter(Boolean));
  const fresh = WEB_APPS.filter((a) => a.category === "bitbaum" && !given.has(a.id)).map((a) => a.id);
  // Existing menu entries already invoke the new launcher. Add the Compute
  // shortcut only to an unchanged, generated entry, never to a custom one.
  if (given.has("loki")) {
    const file = fileOf("loki", dir);
    const entry = desktopEntry(webApp("loki"), "tlonix-web-loki");
    const old = entry.slice(0, entry.indexOf("Actions="));
    const saved = await readFile(file, "utf8").catch(() => null);
    // Earlier versions omitted the full stop at the end of the comment.
    if (saved === old || saved === old.replace(/^(Comment=.*)\.$/m, "$1")) await writeFile(file, entry);
  }
  if (!fresh.length) return [];
  for (const id of fresh) await addWebApp(id, dir, async () => {});
  await tell(); // once, for all of them
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, [...given, ...fresh].join("\n") + "\n");
  return fresh;
}

export async function onPath(name, env = process.env) {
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

// The local Loki client has a separate text-only history. Keep it available
// explicitly. The main icon opens the full workspace with the browser session.
export const localClient = (id, action) => isOurs(id) && (id !== "loki" || action === "local");
export const appPage = (id, action) => id === "loki" && action === "compute" ? new URL("/compute", webApp(id).web).href : undefined;

export const ownWindow = (id, env = process.env) => (localClient(id) && env.TLONIX_GUIDE_SHELL ? { cmd: "tlonix-guide", args: ["web", id] } : null);

/** How a web app is opened: a Chromium-family browser's app window if one is
 *  installed, else Virgil's own window program in its web-app shape. */
export async function webLaunch(id, env = process.env, at) {
  const app = webApp(id);
  if (!app) throw new Error(`there is no web app called "${id}"`);
  const url = at ?? app.web; // `at`: a page of it
  for (const b of APP_BROWSERS) {
    const path = await onPath(b, env);
    if (path) return { cmd: path, args: [`--app=${url}`, `--class=${PREFIX}${id}`] };
  }
  if (env.TLONIX_GUIDE_SHELL) return { cmd: env.TLONIX_GUIDE_SHELL, args: ["--web", url, `${PREFIX}${id}`, app.name] };
  return { cmd: "xdg-open", args: [url] };
}

export async function openWebApp(id, env = process.env, action) {
  const page = appPage(id, action);
  const { cmd, args } = await webLaunch(id, env, page);
  await nameWindow(id, cmd, applicationsDir(env), page).catch(() => {}); // (without it only the icon is plain)
  spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
}
