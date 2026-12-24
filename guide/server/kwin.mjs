// Asking KWin: a few lines of script run inside it and answer in JSON. It is
// the only way to know which window is in front and to move it, on Wayland.

import dbus from "dbus-next";
import { randomBytes } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, sessionBus } from "./dbus.mjs";

const PATH = "/com/tlonix/Guide/Answers";
const IFACE = "com.tlonix.Guide.Answers";
const S = ["org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting"];
const waiting = new Map();
let heardOn = null;

class Answers extends dbus.interface.Interface {
  Say(id, json) {
    waiting.get(id)?.(json);
  }
}
Answers.configureMembers({ methods: { Say: { inSignature: "ss" } } });

async function me() {
  const bus = sessionBus();
  if (heardOn !== bus) {
    bus.export(PATH, new Answers(IFACE));
    heardOn = bus;
  }
  if (!bus.name) await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetId");
  return bus.name;
}

/**
 * KWin numbers a script by how many there are, so a new one can get the number
 * of one that is just leaving, and is then nowhere to be found. So: one at a
 * time, each gone before the next, and asked again if it still happened (a
 * script that was not found has not run).
 */
let turn = Promise.resolve();
async function started(file, name) {
  for (let tries = 0; ; tries++) {
    const [n] = await call(...S, "loadScript", "ss", [file, name]);
    try {
      return await call("org.kde.KWin", `/Scripting/Script${n}`, "org.kde.kwin.Script", "run");
    } catch (e) {
      if (tries === 4 || !/No such object/i.test(e.message)) throw new Error("the desktop did not answer", { cause: e });
      await call(...S, "unloadScript", "s", [name]).catch(() => {});
      await new Promise((r) => setTimeout(r, 40 * (tries + 1)));
    }
  }
}
export function askKwin(...what) {
  const mine = turn.then(() => askNow(...what));
  turn = mine.catch(() => {});
  return mine;
}

/** Run `body` (a function body in KWin's script language) and get what it returns. */
async function askNow(body, args = {}, { dir = process.env.XDG_RUNTIME_DIR || tmpdir(), patience = 2000 } = {}) {
  const id = randomBytes(6).toString("hex");
  const name = `tlonix-ask-${id}`;
  const file = join(dir, `${name}.js`);
  const to = await me();
  const src = `(function () { var out; try { out = { ok: (function (args) { ${body}\n })(${JSON.stringify(args)}) }; } catch (e) { out = { error: String(e) }; }
callDBus(${JSON.stringify(to)}, ${JSON.stringify(PATH)}, ${JSON.stringify(IFACE)}, "Say", ${JSON.stringify(id)}, JSON.stringify(out)); })();\n`;
  await writeFile(file, src, { mode: 0o600 });
  let timer;
  try {
    const answer = new Promise((resolve, reject) => {
      waiting.set(id, resolve);
      timer = setTimeout(() => reject(new Error("the desktop did not answer")), patience);
    });
    answer.catch(() => {});
    await started(file, name);
    const r = JSON.parse(await answer);
    if (r.error) throw new Error(r.error);
    return r.ok ?? null;
  } finally {
    clearTimeout(timer);
    waiting.delete(id);
    await call(...S, "unloadScript", "s", [name]).catch(() => {});
    rm(file, { force: true }).catch(() => {});
  }
}

const FIND = `
  var all = workspace.windowList();
  var w = null;
  if (args.id) { for (var i = 0; i < all.length; i++) if (String(all[i].internalId) === args.id) w = all[i]; }
  else w = workspace.activeWindow;
  if (!w || !w.normalWindow) return null;
`;
// (KWin's scripts cannot read "maximised" back from every window: a window as
// large as the free part of its screen is.)
const LOOK = `
  var g = w.frameGeometry;
  var free = workspace.clientArea(KWin.MaximizeArea, w);
  var big = Math.abs(g.width - free.width) < 2 && Math.abs(g.height - free.height) < 2;
  return { id: String(w.internalId), title: String(w.caption), app: String(w.desktopFileName || w.resourceClass), at: [Math.round(g.x), Math.round(g.y), Math.round(g.width), Math.round(g.height)], big: big, small: w.minimized, full: w.fullScreen, screen: w.output.name };
`;

/** The window in front, or the one with this id: { id, title, app, at, big, small, full, screen }. */
export const windowNow = (id = null, ask = askKwin) => ask(FIND + LOOK, { id });

// Virgil's own window is never the one that is meant.
const FRONT = `
  var all = workspace.stackingOrder;
  for (var i = all.length - 1; i >= 0; i--) {
    var w = all[i];
    if (!w.normalWindow || w.minimized || String(w.desktopFileName) === "tlonix-guide") continue;
    if (!w.onAllDesktops && w.desktops.indexOf(workspace.currentDesktop) < 0) continue;
    return { id: String(w.internalId), title: String(w.caption), app: String(w.desktopFileName || w.resourceClass), full: w.fullScreen };
  }
  return null;
`;

/** The window the person means by "this window": the one in front, behind Virgil's own. */
export const frontWindow = (ask = askKwin) => ask(FRONT);

const MOVES = {
  left: `w.fullScreen = false; w.setMaximize(false, false); workspace.activeWindow = w; workspace.slotWindowQuickTileLeft();`,
  right: `w.fullScreen = false; w.setMaximize(false, false); workspace.activeWindow = w; workspace.slotWindowQuickTileRight();`,
  maximise: `w.minimized = false; w.setMaximize(true, true);`,
  minimise: `w.minimized = true;`,
  fullscreen: `w.minimized = false; w.fullScreen = true;`,
  screen: `var s = workspace.screens; if (s.length < 2) throw "there is only one screen"; workspace.sendClientToScreen(w, s[(s.indexOf(w.output) + 1) % s.length]);`,
  close: `w.closeWindow();`,
};

const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One window: { to, id }. It is the one that was in front when the person
 * began to speak; later acts on the same words mean the same window.
 */
export function windowHand({ ask = askKwin } = {}) {
  const look = async (p) => {
    const w = await windowNow(p.do.id, ask);
    if (!w) return null;
    const { title, app, ...rest } = w;
    return rest;
  };
  return {
    lane: () => "windows",
    async see(p) {
      const w = await windowNow(p.do.id, ask);
      if (!w) throw new Error("no window is open here");
      p.do.id = w.id;
      p.do.title = w.title;
      if (p.do.to === "close") p.back = "none";
      return w;
    },
    now: look,
    async go(p) {
      const how = MOVES[p.do.to];
      if (!how) throw new Error(`a window cannot be "${p.do.to}"`);
      const from = JSON.stringify(await look(p));
      await ask(FIND + how, { id: p.do.id });
      // A window draws itself anew before it says its new size.
      for (let i = 0; i < 20 && JSON.stringify(await look(p)) === from; i++) await settle(25);
      let last;
      for (let i = 0; i < 20 && last !== (last = JSON.stringify(await look(p))); i++) await settle(40);
    },
    async back(p) {
      const w = p.was;
      await ask(
        `${FIND}
        if (w.fullScreen !== args.was.full) w.fullScreen = args.was.full;
        if (!args.was.big) w.setMaximize(false, false);
        var s = workspace.screens; for (var i = 0; i < s.length; i++) if (s[i].name === args.was.screen && w.output !== s[i]) workspace.sendClientToScreen(w, s[i]);
        if (args.was.big) w.setMaximize(true, true);
        else if (!args.was.full) { w.tile = null; w.frameGeometry = { x: args.was.at[0], y: args.was.at[1], width: args.was.at[2], height: args.was.at[3] }; }
        if (w.minimized !== args.was.small) w.minimized = args.was.small;`,
        { id: p.do.id, was: w },
      );
    },
  };
}
