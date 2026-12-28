// Things Virgil does rather than sets: play, stop, open. Each answers in one
// plain line, whether the words were clear enough to act at once (atOnce) or
// a model called for it (model/tools.mjs).

import { access, constants, readFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { haltWish, makeWish, openWish, playWish } from "../shared/play.mjs";
import { webApp } from "./apps.mjs";
import { findToOpen, launch, openThing } from "./open.mjs";
import { inWords, lokiWish } from "./lokihere.mjs";
import { inWords as tlonixInWords, tlonixWish } from "./tlonixhere.mjs";
import { addedWebApps, removeWebApp } from "./webapps.mjs";

// What our own recordings have. Anything else is for a radio station.
const OURS = /\b(calm|quiet|sad|sleep|focus|piano|classical|baroque|bach|chopin|debussy|satie|ambient|melanchol\w*|gentle|strings?|cello|violin|orchestra\w*|rainy?|night|relax\w*|peaceful|klangy|listening room|tlonix)\b/i;

/** Klangy: the app that takes words, the older page in a browser, or neither. */
async function room(env = process.env) {
  for (const dir of (env.PATH || "").split(delimiter)) {
    const path = join(dir, "tlonix-music");
    const launcher = await readFile(path, "utf8").catch(() => null);
    // The older launcher is a few lines that open a page, whatever it is told.
    if (launcher !== null) return { path, takesWords: !launcher.includes("music.html") };
  }
  return null;
}

/** The World's music, which plays without a window (music/shell/world-player.py), or nothing. */
async function worldMusic(env = process.env) {
  for (const dir of (env.PATH || "").split(delimiter)) {
    const path = join(dir, "tlonix-world-music");
    if (await access(path, constants.X_OK).then(() => true, () => false)) return path;
  }
  return null;
}

export function makeDoing({ radio, start, dir, findRoom = room, findWorld = worldMusic, sites = true, loki, tlonix, remove = (id) => removeWebApp(id, dir) }) {
  let ours = false; // the last to be started of our own: Klangy, or the World's music ("world")
  const hush = async (r) => {
    if (ours === "world") await launch(await findWorld(), ["pause"], start).catch(() => {});
    else if (ours && r) await launch(r.path, ["--pause"], start).catch(() => {});
    ours = false;
  };
  const openRoom = async (r, words) => {
    // Nothing in particular was asked for, and Klangy is not what plays: the World's music, and no window.
    const world = words || ours === true ? null : await findWorld();
    if (world) {
      radio.stop();
      await launch(world, ["play"], start);
      ours = "world";
      return { playing: "the World's music", said: "This World's music, for this hour." };
    }
    if (r.takesWords) radio.stop();
    await launch(r.path, r.takesWords ? ["--play", words] : [], start);
    ours = r.takesWords;
    return r.takesWords ? { playing: "Klangy", said: words ? `I asked Klangy to play ${words}.` : "I asked Klangy for music for this hour." } : { opened: "Klangy", said: "Klangy is open. Press play there to start." };
  };
  const doing = {
    /** Takes a web app out of the menu, or null when there is none of that name. */
    async unadd(name) {
      const id = await doing.webapp(name);
      return id ? await remove(id) : null;
    },
    /** The id of an added web app of that name, or nothing. */
    async webapp(name) {
      const wanted = name.trim().toLowerCase();
      return (await addedWebApps(dir)).find((id) => [id, webApp(id)?.name.toLowerCase()].includes(wanted));
    },
    async play(words = "") {
      const what = String(words).trim().slice(0, 120);
      const r = await findRoom();
      if (r && (!what || (r.takesWords && OURS.test(what)))) return await openRoom(r, what);
      if (!what) return { none: "say what kind of music, for example jazz" };
      await hush(r);
      const now = await radio.play(what);
      if (now.none) return { none: now.none };
      return now.elsewhere ? { opened: now.elsewhere, said: now.line } : { playing: now.name, said: radio.line };
    },
    /**
     * For the reader (takes.mjs): what Klangy does with it, { said }, or null
     * when it is the radio's, which then has the room to itself.
     */
    async klangy({ act, what = "", to }) {
      if (act === "make") {
        const r = await doing.make(what);
        return { said: r.said ?? `${r.none[0].toUpperCase()}${r.none.slice(1)}.` };
      }
      if (act === "music") {
        if (!ours) return null;
        const r = await doing.halt(to);
        return { said: r.said ?? `${r.none}.` };
      }
      const r = await findRoom();
      if (r && (!what || (r.takesWords && OURS.test(what)))) return await openRoom(r, what);
      await hush(r);
      return null;
    },
    /** A new piece, written on this computer. Klangy shows it, and says so itself if it cannot. */
    async make(words) {
      const what = String(words || "").trim().slice(0, 200);
      const r = await findRoom();
      if (!r?.takesWords) return { none: "Klangy on this computer cannot write music yet" };
      if (!what) return { none: "say a feeling, for example dark, tender or dreamlike" };
      radio.stop();
      await launch(r.path, ["--make", what], start);
      ours = true;
      return { asked: "Klangy", said: `I asked Klangy to write something new: ${what}. It starts by itself when it is written, usually within a minute.` };
    },
    async halt(action) {
      if (ours === "world") {
        await launch(await findWorld(), [action === "next" ? "next" : action === "resume" ? "play" : "pause"], start);
        return { said: action === "next" ? "The next piece." : action === "resume" ? "Playing again." : "Paused." };
      }
      if (ours) {
        const r = await findRoom();
        if (action === "next") return { none: "Klangy chooses what comes next" };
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
      return now.none ? { none: now.none } : { playing: now.name, said: radio.line };
    },
    async open(name) {
      const found = await findToOpen(String(name).trim().slice(0, 80));
      if (!found) return { none: `there is no app here called "${name}"` };
      const r = await openThing(found, { start, dir });
      return { ...r, said: r.tab ? "There is a new tab in the terminal you had open." : r.added ? `${r.opened} is open, and among your apps from now on.` : `${r.opened} is open.` };
    },
    /** The words are plain enough to act on: done, in one line. Else null, for a model. */
    async atOnce(text) {
      const wish = loki && lokiWish(text);
      if (wish) {
        const v = wish === "connect" ? await loki.connect() : { said: inWords(await loki.view()) };
        // What is missing has to be put into the system first: that is a model's to propose.
        return v.missing ? null : { text: v.said, tool: "loki_here" };
      }
      const mine = tlonix && tlonixWish(text);
      if (mine) return { text: mine === "connect" ? (await tlonix.connect()).said : tlonixInWords(await tlonix.view()), tool: "tlonix_here" };
      const halt = haltWish(text);
      const piece = halt ? null : makeWish(text);
      const what = halt || piece !== null ? null : playWish(text);
      const name = halt || piece !== null || what !== null ? null : openWish(text);
      let r = null;
      if (halt) r = await doing.halt(halt);
      else if (piece !== null) r = await doing.make(piece);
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
