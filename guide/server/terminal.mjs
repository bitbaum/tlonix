// One terminal is enough: when one is open, a new tab in it and to the front,
// instead of a second window. Tlonix' terminal is kitty with Zellij inside,
// which names its window "<session> | <pane>".

import { execFile } from "node:child_process";
import { basename } from "node:path";
import { promisify } from "node:util";
import { askKwin } from "./kwin.mjs";

const execute = promisify(execFile);
const plain = async (cmd, args) => (await execute(cmd, args, { timeout: 5000 })).stdout;

// The one on top last.
const WINDOWS = `
  var out = [], all = workspace.stackingOrder;
  for (var i = 0; i < all.length; i++) if (all[i].normalWindow) out.push({ id: String(all[i].internalId), caption: String(all[i].caption) });
  return out;
`;
const FRONT = `
  var all = workspace.windowList();
  for (var i = 0; i < all.length; i++) if (String(all[i].internalId) === args.id) workspace.activeWindow = all[i];
`;

export const isTerminal = (file) => ["tlonix-terminal.desktop", "kitty.desktop"].includes(basename(file));

/** True when a tab was opened in a terminal that is on the desktop; false: open a window. */
export async function tabInOpenTerminal({ ask = askKwin, run = plain } = {}) {
  try {
    const live = (await run("zellij", ["list-sessions", "--no-formatting"])).split("\n").filter((l) => l && !l.includes("(EXITED")).map((l) => l.split(" ")[0]);
    if (!live.length) return false;
    const windows = (await ask(WINDOWS)).reverse();
    for (const w of windows) {
      const session = live.find((s) => w.caption.startsWith(`${s} | `));
      if (!session) continue;
      await run("zellij", ["--session", session, "action", "new-tab"]);
      await ask(FRONT, { id: w.id }).catch(() => {});
      return true;
    }
  } catch {
    // Another terminal, or none: a window of its own is always right.
  }
  return false;
}
