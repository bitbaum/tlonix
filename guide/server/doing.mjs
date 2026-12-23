// Things Virgil does rather than sets: play, stop, open. Each answers in one
// plain line, whether the words were clear enough to act at once (atOnce) or
// a model called for it (model/tools.mjs).

import { access, readFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { haltWish, openWish, playWish } from "../shared/play.mjs";
import { findToOpen, launch, openThing } from "./open.mjs";

// What our own recordings have. Anything else is for a radio station.
const OURS = /\b(calm|quiet|sad|sleep|focus|piano|classical|baroque|bach|chopin|debussy|satie|ambient|melanchol\w*|gentle|strings?|cello|violin|orchestra\w*|rainy?|night|relax\w*|peaceful|listening room|tlonix)\b/i;

/** The Listening Room: the app that takes words, the older page in a browser, or neither. */
async function room(env = process.env) {
  for (const dir of (env.PATH || "").split(delimiter)) {
    const path = join(dir, "tlonix-music");
    if (!(await access(path).then(() => true, () => false))) continue;
    // The older launcher is a few lines that open a page, whatever it is told.
    const page = (await readFile(path, "utf8").catch(() => "")).includes("music.html");
    return { path, takesWords: !page };
  }
  return null;
}

export function makeDoing({ radio, start, dir, findRoom = room, sites = true }) {
  let ours = false; // the Listening Room was the last to be started
  const openRoom = async (r, words) => {
    if (r.takesWords) radio.stop();
    await launch(r.path, r.takesWords ? ["--play", words] : [], start);
    ours = r.takesWords;
    return r.takesWords ? { playing: "Listening Room", said: words ? `Playing ${words} in the Listening Room.` : "Playing music for this hour in the Listening Room." } : { opened: "Listening Room", said: "The Listening Room is open. Press play there to start." };
  };
  const doing = {
    async play(words = "") {
      const what = String(words).trim().slice(0, 120);
      const r = await findRoom();
      if (r && (!what || (r.takesWords && OURS.test(what)))) return await openRoom(r, what);
      if (!what) return { none: "say what kind of music, for example jazz" };
      if (ours && r) await launch(r.path, ["--pause"], start).catch(() => {});
      ours = false;
      const now = await radio.play(what);
      if (now.none) return { none: now.none };
      return { playing: now.name, said: `Playing ${now.name}, live radio.` };
    },
    async halt(action) {
      if (ours) {
        const r = await findRoom();
        if (action === "next") return { none: "the Listening Room chooses what comes next" };
        await launch(r.path, [action === "resume" ? "--resume" : "--pause"], start);
        return { said: action === "resume" ? "Playing again." : "Paused." };
      }
      const was = radio.status();
      if (action === "stop") {
        if (!was.playing) return { none: "nothing of mine is playing" };
        radio.stop();
        return { said: "Stopped." };
      }
      if (!was.playing && !was.last) return { none: "nothing was playing" };
      const now = action === "next" ? await radio.next() : await radio.resume();
      return now.none ? { none: now.none } : { playing: now.name, said: `Playing ${now.name}, live radio.` };
    },
    async open(name) {
      const found = await findToOpen(String(name).trim().slice(0, 80));
      if (!found) return { none: `there is no app here called "${name}"` };
      const r = await openThing(found, { start, dir });
      return { ...r, said: r.added ? `${r.opened} is open, and among your apps from now on.` : `${r.opened} is open.` };
    },
    /** The words are plain enough to act on: done, in one line. Else null, for a model. */
    async atOnce(text) {
      const halt = haltWish(text);
      const what = halt ? null : playWish(text);
      const name = halt || what !== null ? null : openWish(text);
      let r = null;
      if (halt) r = await doing.halt(halt);
      else if (what !== null) r = await doing.play(what);
      else if (name && sites && /^(https:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(name)) {
        // An address the person typed themselves. A model cannot get here.
        await launch("xdg-open", [name.startsWith("https://") ? name : `https://${name}`], start);
        r = { said: `${name} is open.` };
      } else if (name) r = await doing.open(name);
      return r?.said ? { text: r.said, tool: name ? "open_app" : "play_music" } : null;
    },
  };
  return doing;
}
