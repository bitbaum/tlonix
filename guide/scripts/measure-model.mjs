// What a small model on this computer can do for Virgil, and how quickly: the
// same prompt, tools and hints he uses, wishes that reach a model (what Virgil
// does at once by himself is left out), and a judge that is code. Nothing is changed on
// the computer: the state behind the tools is made up. A model is offered in
// the window (models.json) only with numbers from here.
//
//   node scripts/measure-model.mjs http://127.0.0.1:11434 qwen2.5:1.5b
import { cpus, loadavg } from "node:os";
import { confident, match } from "../shared/match.mjs";
import { confidentMood, matchMoods } from "../shared/moods.mjs";
import { openWish, playWish } from "../shared/play.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { loadMoods } from "../server/moods.mjs";
import { Ollama } from "../server/model/ollama.mjs";
import { compactPrompt, hint } from "../server/model/prompt.mjs";
import { runTool } from "../server/model/tools.mjs";

const [url = "http://127.0.0.1:11434", model = "qwen2.5:1.5b"] = process.argv.slice(2);
const NOW = { theme: "light", textSize: 10, scale: 1, brightness: 60, nightLight: false, nightLightWarmth: 4500, volume: 40, animationSpeed: 1, cursorSize: 24, pointerSpeed: 0, touchpadSpeed: 0, touchpadScrollSpeed: 1, naturalScroll: false, tapToClick: false, doNotDisturb: false, screenOff: 10, sleepAfter: 30, lockAfter: 5, bluetooth: true, powerProfile: "balanced", panelPosition: "bottom", panelHiding: "none", world: "playa", deskStyle: "tlonix", desktops: 1, repeatRate: 25, repeatDelay: 600 };

const catalogue = await loadCatalogue();
const moods = await loadMoods(catalogue);
const setTo = (d, id, ok) => d.set.some((c) => c.id === id && ok(c.value));
const moodOf = (d, re) => d.moods.some((m) => re.test(m));
const up = (id) => (d) => setTo(d, id, (v) => v > NOW[id]);
const down = (id) => (d) => setTo(d, id, (v) => v < NOW[id]);
const is = (id, v) => (d) => setTo(d, id, (x) => x === v);
const any = (...f) => (d) => f.some((g) => g(d));
const mood = (re) => (d) => moodOf(d, re);
const called = (name, re = /./) => (d) => d.calls.some((c) => c.name === name && re.test(JSON.stringify(c.args)));

const WISHES = [
  ["my eyes hurt when I work late", any(is("nightLight", true), is("theme", "dark"), down("brightness"), mood(/easy|night|bed|evening|warm|dark/))],
  ["I can hardly read what is written here", any(up("textSize"), up("scale"), mood(/bigger|reading|easy/))],
  ["I keep losing the arrow on this screen", up("cursorSize")],
  ["stop everything from flying around", any(is("animationSpeed", 0), mood(/distract|minimal|calm|light/))],
  ["nobody should bother me for a while", any(is("doNotDisturb", true), mood(/focus|distract|quiet/))],
  ["the battery has to last the whole flight", any(is("powerProfile", "power-saver"), mood(/battery/))],
  ["it goes black while I am still reading", up("screenOff")],
  ["scrolling goes the wrong way round", is("naturalScroll", true)],
  ["I want to just touch the pad instead of pressing it", is("tapToClick", true)],
  ["put the bar on the left hand side", is("panelPosition", "left")],
  ["make it look like my old Windows laptop", is("deskStyle", "windows")],
  ["I'm giving a talk in five minutes", any(mood(/present|project/), is("doNotDisturb", true))],
  ["something for a rainy Sunday afternoon", any(mood(/rain|cosy|warm|library|calm|reading/))],
  ["put on some quiet piano", called("play_music")],
  ["I'd like to hear what's on Radio Paradise", called("play_music")],
  ["open up my mail in Gmail please", called("open_app", /mail/i)],
  ["I need a program to cut videos", any(called("search_apps"), called("propose_system_change", /install/))],
  ["mir tun die Augen weh", any(is("nightLight", true), is("theme", "dark"), down("brightness"), mood(/easy|night|bed|evening|warm|dark/))],
  ["tout est trop petit", any(up("textSize"), up("scale"), mood(/bigger|reading/))],
  ["mach es ein bisschen gemütlicher", any(mood(/cosy|warm|evening|calm|rain/), is("nightLight", true))],
];

const byHimself = (w) => {
  const settings = match(catalogue.settings, w, { limit: 3 });
  return Boolean(playWish(w) || openWish(w) || confident(settings) || confidentMood(matchMoods(moods.list, w), settings));
};
const ASKED = WISHES.filter(([w]) => !byHimself(w));

function world() {
  const did = { set: [], moods: [], calls: [] };
  const setting = (id) => {
    const s = catalogue.byId.get(id);
    if (!s) throw new Error(`no setting "${id}"`);
    return s;
  };
  const state = { setting, read: async (id) => NOW[id] ?? null, options: async () => [], check: async () => {}, preview: async (c) => (did.set.push(...c), { sentence: "changed" }), keep: async () => ({}), undoPending: async () => ({}), recent: async () => [] };
  const system = { propose: async (c) => ({ id: "p", sentence: `${c.kind} ${c.value}` }), build: async () => {} };
  const doing = { play: async (w) => ({ playing: w, said: "Playing." }), make: async (w) => ({ asked: w, said: "Asked." }), halt: async () => ({ none: "nothing of mine is playing" }), open: async (n) => ({ opened: n, said: "Open." }) };
  const run = async (name, args) => {
    did.calls.push({ name, args });
    if (name === "preview" && args.mood) {
      const id = String(args.mood);
      if (!moods.byId.has(id)) throw new Error(`no mood "${id}"`);
      did.moods.push(id);
      if (!args.changes?.length) return { applied: id };
      args = { ...args, mood: undefined };
    }
    return runTool(name, args, { state, system, catalogue, moods, screen: null, doing });
  };
  return { did, run };
}

const q = (l, p) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))];
const extra = async (text) => {
  const sh = match(catalogue.settings, text, { limit: 3, min: 0.5 }).filter((h) => h.setting.level !== "system");
  const now = {};
  for (const { setting } of sh) now[setting.id] = NOW[setting.id] ?? null;
  return hint(sh, matchMoods(moods.list, text, { min: 0.5, limit: 2 }), now);
};

const make = (run) => new Ollama({ url, model, systemPrompt: compactPrompt(catalogue, moods), runTool: run, hint: extra });
const loads = [loadavg()[0]];
let t = Date.now();
await make(async () => ({})).warm();
const warm = Date.now() - t;
const size = await fetch(`${url}/api/ps`).then((r) => r.json()).then((r) => r.models?.[0]?.size ?? null);
const times = [];
let right = 0;
for (const [wish, ok] of ASKED) {
  const w = world();
  const p = make(w.run);
  const limit = setTimeout(() => p.stop(), 60_000);
  const r = await p.ask(wish, () => {});
  clearTimeout(limit);
  const good = Boolean(r.ok && ok(w.did));
  right += good;
  times.push(r.ok ? r.ms : 60_000);
  console.log(`${good ? "ok " : "-- "} ${String(times.at(-1)).padStart(6)} ms  ${wish}  ${JSON.stringify(w.did.calls.map((c) => [c.name, c.args])).slice(0, 170)}${r.error ? ` ${r.error}` : ""}`);
}
loads.push(loadavg()[0]);
console.log(JSON.stringify({ model, right, of: ASKED.length, warmMs: warm, medianMs: q(times, 0.5), slowMs: q(times, 0.9), memory: size, processor: cpus()[0].model, threads: cpus().length, load: loads.map((x) => Number(x.toFixed(1))) }));
