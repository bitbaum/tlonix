// A World from a few words or a few pictures. The model writes one shader and
// improves it by exact replacements, so a World can grow as rich as ours are
// without being sent whole each time. Every draft that was drawn is kept, each
// in a folder of its own: the wallpaper sees that it is another one, and Undo
// or "the second one was better" finds it again. This checks each against
// the Worlds' own rules (distro/worlds, the same ones ours must keep), compiles
// it, and draws it at dusk, at noon, at night and in snow for the model and the
// person to look at. It is drawn in a box with no network, no files and no
// graphics card, against the clock: a World that asks too much is stopped there
// and never reaches the screen.
//
// Before the first draft there may be sketches: two or three quick drawings of
// truly different ideas, for the person to choose from. And after every draft a
// second model session looks at it that has not drawn it (model/eyes.md): it
// says what is wrong, and which of two drafts is better; the better one counts.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const ID = /^my-[a-z0-9-]{1,28}$/;
const SKY = "/run/current-system/sw/share/plasma/wallpapers/com.tlonix.sky/contents";
const DRAFTS = 4; // drawn for one answer: each is paid for by the person, in money or in their plan
const TRIES = 14; // with those that did not compile
const SKETCH = 9000; // letters
const SHOWS = ["dusk", "noon", "night"];
const KEPT = 60; // more than anyone looks at; the wallpaper reads the list as one line
// Drawn as large as a screen by every frame: at most what our heaviest asks for.
const HEAVY = 1.1;
const most = (seen) => Math.max(seen.known * HEAVY + 1, 1); // (a millisecond is as fine as it is measured)

export function makerParts(env, there = existsSync) {
  try {
    const parts = { sky: SKY, ...JSON.parse(readFileSync(env.TLONIX_GUIDE_MAKER, "utf8")) };
    return ["bwrap", "sh", "screen", "qml", "qsb", "draw", "sleep", "worlds", "sky"].every((k) => parts[k] && there(parts[k])) ? parts : null;
  } catch {
    return null;
  }
}

export function idOf(name) {
  const said = String(name ?? "").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "");
  const plain = said.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (plain.length <= 28 && plain && !/[^\x00-\x7f]/.test(said)) return `my-${plain}`;
  // Too long, or another script: a few letters that tell it from the others.
  const mark = createHash("sha256").update(said).digest("hex").slice(0, 8);
  return `my-${[plain.slice(0, 19).replace(/-+$/, ""), mark].filter(Boolean).join("-")}`;
}

/** The box it is drawn in: the store, the sky, this one World, and a folder for the pictures. */
export function drawBox(p, { built, out, manifest }) {
  const script = '"$1" :7 -screen 0 1200x760x24 -nolisten tcp >/dev/null 2>&1 & i=0; while [ $i -lt 80 ] && [ ! -e /tmp/.X11-unix/X7 ]; do "$5" 0.1; i=$((i + 1)); done; exec "$2" "$3" -- /sky/ui/Sky.qml "$4" /out';
  return [
    p.bwrap,
    ["--unshare-all", "--die-with-parent", "--new-session", "--clearenv"],
    ["--ro-bind", "/nix/store", "/nix/store", "--ro-bind", p.sh, "/bin/sh"],
    ["--ro-bind-try", "/run/opengl-driver", "/run/opengl-driver", "--ro-bind-try", "/etc/fonts", "/etc/fonts"],
    ["--ro-bind", p.sky, "/sky", "--ro-bind", built, "/world", "--bind", out, "/out"],
    ["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", "/tmp/.X11-unix"],
    ["--setenv", "HOME", "/tmp", "--setenv", "XDG_RUNTIME_DIR", "/tmp", "--setenv", "LC_ALL", "C.UTF-8", "--setenv", "DISPLAY", ":7"],
    ["--setenv", "QT_QPA_PLATFORM", "xcb", "--setenv", "QSG_RHI_BACKEND", "opengl", "--setenv", "QT_FORCE_STDERR_LOGGING", "1"],
    ["--setenv", "LIBGL_ALWAYS_SOFTWARE", "1", "--setenv", "LP_NUM_THREADS", "2"],
    ["--setenv", "QT_PLUGIN_PATH", p.plugins ?? "", "--setenv", "QML2_IMPORT_PATH", p.imports ?? ""],
    ["--", "/bin/sh", "-c", script, "draw", p.screen, p.qml, p.draw, JSON.stringify({ ...manifest, folder: "/world" }), p.sleep],
  ].flat();
}

/** The last draft with exact replacements made in it, or what is wrong with them. */
export function edited(source, edits) {
  let text = source;
  for (const [i, e] of edits.entries()) {
    const old = String(e?.old ?? "");
    const at = old ? text.indexOf(old) : -1;
    if (at < 0 || text.indexOf(old, at + 1) >= 0) return { error: `edit ${i + 1}: its old text stands ${at < 0 ? "nowhere" : "more than once"} in the last draft` };
    text = text.slice(0, at) + String(e.new ?? "") + text.slice(at + old.length);
  }
  return { text };
}

// The weathers the wallpaper can be told by name (Sky.qml, presetWeather).
export const WEATHERS = ["clear", "clouds", "wind", "mist", "rain", "snow"];
export function weatherWord({ code, cloud, wind }) {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 51) return "rain";
  if (code === 45 || code === 48) return "mist";
  if (cloud >= 60) return "clouds";
  return wind >= 30 ? "wind" : "clear";
}
/**
 * The weather over a place at an hour that is past, from where the wallpaper
 * asks for today's: the place to 0.1 degree, the day, nothing else. null when
 * nobody knows. The last three months are with the forecast, the rest in the archive.
 */
export async function weatherThen({ at, lat, lon }, { get = fetch, now = Date.now() } = {}) {
  const age = now - at.getTime();
  if (age < 0) return null;
  const day = at.toISOString().slice(0, 10);
  const from = age < 80 * 86_400_000 ? "https://api.open-meteo.com/v1/forecast" : "https://archive-api.open-meteo.com/v1/archive";
  try {
    const res = await get(`${from}?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&start_date=${day}&end_date=${day}&hourly=weather_code,cloud_cover,wind_speed_10m&timezone=GMT`, { headers: { "accept-language": "*" }, signal: AbortSignal.timeout(8000) });
    const h = res.ok ? (await res.json()).hourly : null;
    const [code, cloud, wind] = ["weather_code", "cloud_cover", "wind_speed_10m"].map((k) => h?.[k]?.[at.getUTCHours()]);
    return Number.isFinite(code) ? weatherWord({ code, cloud: cloud ?? 0, wind: wind ?? 0 }) : null;
  } catch {
    return null;
  }
}

const run = (file, args, { timeout }) =>
  new Promise((done) => execFile(file, args, { timeout, maxBuffer: 1 << 20 }, (e, out, err) => done({ ok: !e, late: !!e?.killed, text: `${out}\n${err}` })));

export class Maker {
  constructor({ parts, home, log = () => {}, changed = () => {}, sketched = () => {}, eyes = async () => null, draw, then = weatherThen }) {
    // last: the draft edits are made in, also when it was refused. given: the pictures of this conversation.
    // answer: what this answer has drawn so far; null outside a conversation (a program in a terminal).
    Object.assign(this, { parts, home, log, changed, sketched, eyes, then, now: null, last: null, given: [], turn: Promise.resolve(), answer: null });
    if (draw) this.draw = draw; // a trial draws for itself
  }
  /** An answer begins: `wish` is what the person said. */
  begin(wish) {
    this.answer = { wish, tries: 0, drafts: 0, best: null, worlds: new Set(), sketched: false, from: false };
  }
  end() {
    const a = this.answer;
    this.answer = null;
    return a;
  }
  get there() {
    return !!this.parts;
  }
  /** Where the draft that counts lies, ready to be shown. */
  built(id) {
    const at = join(this.home, "built", id);
    try {
      const { version } = JSON.parse(readFileSync(join(this.home, "made", id, "manifest.json"), "utf8"));
      return Number.isInteger(version) ? join(at, String(version)) : at; // (from before drafts were kept)
    } catch {
      return at;
    }
  }
  /** The drafts of a World that are kept, by number. */
  async versions(id) {
    return (await readdir(join(this.home, "built", id)).catch(() => [])).filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b);
  }

  /** What the model must know before it writes: the way of working, the rules, the library, and one example of its kind; for sketches none, it is long and each reading is paid for. */
  async guide(kind) {
    this.needed();
    const w = this.parts.worlds;
    const { LIB_CHUNKS } = await import(pathToFileURL(join(w, "lib/assemble.js")).href);
    const lib = await Promise.all(LIB_CHUNKS.map(async (n) => `// ---- #include <${n}>\n${await readFile(join(w, "lib", `${n}.glsl`), "utf8")}`));
    const { UNIFORMS } = await import(pathToFileURL(join(w, "lib/assemble.js")).href);
    return [
      await readFile(new URL("./model/world.md", import.meta.url), "utf8"),
      `## What the sky tells the World\n${UNIFORMS.map(([t, n, doc]) => `${t} ${n}: ${doc}`).join("\n")}`,
      `## The library\n${lib.join("\n")}`,
      !kind ? "" : kind === "dream"
        ? `## One World of ours, whole (the wheel over the sea; do not copy its picture)\n${await readFile(join(w, "rotorelief/world.frag"), "utf8")}`
        : `## One World of ours, whole (the village; do not copy its picture)\n${await readFile(join(w, "village/world.frag"), "utf8")}`,
    ].filter(Boolean).join("\n\n");
  }
  needed() {
    if (!this.parts) throw new Error("this computer cannot draw a new World: that needs the Tlonix sky as its wallpaper. The Worlds of the list can be chosen");
  }

  /** The pictures a World is made from: what was handed over in this conversation, or what is kept with it. */
  async pictures(id) {
    if (!id) return this.given.map((p) => ({ mimeType: p.mimeType, data: p.dataBase64 }));
    const dir = join(this.home, "from", id);
    const names = (await readdir(dir).catch(() => [])).filter((n) => /^\d+\.(png|jpeg|webp|gif)$/.test(n)).sort((a, b) => parseInt(a) - parseInt(b));
    return await Promise.all(names.map(async (n) => ({ mimeType: `image/${n.split(".")[1]}`, data: (await readFile(join(dir, n))).toString("base64") })));
  }
  /** Kept on this computer, so that the World can be changed another day with them before one's eyes. */
  async keepPictures(id) {
    const dir = join(this.home, "from", id);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true, mode: 0o700 });
    for (const [i, p] of this.given.entries()) await writeFile(join(dir, `${i + 1}.${p.mimeType.split("/")[1]}`), Buffer.from(p.dataBase64, "base64"), { mode: 0o600 });
  }

  /** The hour a World stands in for good: its sky, and the weather there was. */
  async hour(day) {
    const at = new Date(String(day.at));
    if (!(at.getUTCFullYear() >= 1900 && at.getUTCFullYear() <= 2100)) throw new Error("day.at is no time: write it as 2026-07-15T21:30, in the time of this computer");
    const [lat, lon] = [day.lat, day.lon].map(Number);
    const placed = day.lat != null && day.lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    const place = placed ? { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 } : {};
    const weather = WEATHERS.includes(day.weather) ? day.weather : placed ? await this.then({ at, ...place }) : null;
    return { day: { at: at.toISOString(), weather: weather ?? "clear", ...place }, unknown: !weather };
  }

  /** An earlier draft becomes the one that counts; the later ones stay. */
  async back(id, version) {
    const all = await this.versions(id);
    if (!all.includes(version)) throw new Error(all.length ? `the drafts kept are ${all.join(", ")}` : "there is no such World made here");
    const from = join(this.home, "built", id, String(version));
    for (const f of ["manifest.json", "world.frag"]) await copyFile(join(from, f), join(this.home, "made", id, f));
    this.last = null;
    const m = JSON.parse(await readFile(join(from, "manifest.json"), "utf8"));
    const sheet = (await readFile(join(from, "sheet.png"))).toString("base64");
    this.changed((this.now = { id, name: m.name, version, drafts: all, png: sheet, ...(m.day ? { day: true } : {}) }));
    return { id, version, kept: all, image: { mimeType: "image/png", data: sheet }, note: `Draft ${version} counts again. preview {"world": "${id}"} shows it on the desktop.` };
  }

  /** The person's own choice in the window: between two answers, never into one. */
  pickDraft(id, version) {
    if (!ID.test(id)) throw new Error("that is not a World made here");
    return (this.turn = this.turn.catch(() => {}).then(() => this.back(id, version)));
  }

  /** Checked against the Worlds' own rules and compiled into `built`, or what is wrong. */
  async compile({ manifest, source, src, built, work }) {
    for (const d of [src, built]) await mkdir(d, { recursive: true });
    await writeFile(join(src, "manifest.json"), JSON.stringify(manifest, null, 2));
    await writeFile(join(src, "world.frag"), source);
    const [{ readWorld }, { assemble }] = await Promise.all(["tools/build.mjs", "lib/assemble.js"].map((f) => import(pathToFileURL(join(this.parts.worlds, f)).href)));
    const { errors } = await readWorld(src);
    if (errors.length) return { errors, note: "Nothing was drawn. Correct it with edits." };
    const lib = (n) => readFileSync(join(this.parts.worlds, "lib", `${n}.glsl`), "utf8");
    const whole = assemble({ source, lib, dialect: "qt", entry: "world" });
    await writeFile(join(work, "world.frag"), whole);
    const c = await run(this.parts.qsb, ["--glsl", "300es,150", "--hlsl", "50", "--msl", "12", "-o", join(built, "world.frag.qsb"), join(work, "world.frag")], { timeout: 30_000 });
    if (!c.ok || !existsSync(join(built, "world.frag.qsb"))) return { errors: [c.late ? "compiling took longer than half a minute: make it simpler" : wrong(c.text, whole)], note: "It does not compile. Correct it with edits." };
    return null;
  }

  /** Two or three ideas, each drawn once and small. The person chooses; nothing is a World yet. */
  sketch(args, stopped = () => false) {
    const r = this.turn.then(() => this.sketches(args, stopped));
    this.turn = r.catch(() => {});
    return r;
  }
  async sketches({ sentence, pictures, sketches }, stopped) {
    this.needed();
    const all = Array.isArray(sketches) ? sketches.slice(0, 3) : [];
    const again = all.some((s) => s?.n);
    const set = (again && (await this.sketchSet())) || { sentence: String(sentence || "").slice(0, 400), pictures: Boolean(pictures), items: [] };
    if (all.length < 2 && !again) throw new Error("two or three sketches, each with an idea of its own");
    if (this.answer) {
      if ((this.answer.tries += all.length) > TRIES) throw new Error("enough for one answer: say what stands, and stop");
      this.answer.sketched = true;
    }
    const dir = join(this.home, "sketches");
    await mkdir(dir, { recursive: true });
    const view = () => ({ items: [...set.items].sort((a, b) => a.n - b.n).map(({ n, name, idea, png, error }) => ({ n, name, idea, ...(png ? { png } : { drawing: !error, failed: Boolean(error) }) })) });
    for (const [i, s] of all.entries()) {
      const n = [1, 2, 3].includes(s.n) ? s.n : i + 1;
      set.items = [...set.items.filter((x) => x.n !== n), { n, name: String(s.name || `Sketch ${n}`).replace(/\s+/g, " ").trim().slice(0, 60), idea: String(s.idea || "").slice(0, 200), show: SHOWS.includes(s.show) ? s.show : "dusk", horizon: Number(s.horizon ?? 0.3), fov: Number(s.fov ?? 0.45), shader: String(s.shader || "") }];
    }
    this.sketched(view());
    const fresh = set.items.filter((s) => !s.png && !s.error).sort((a, b) => a.n - b.n);
    for (const s of fresh) {
      if (stopped()) throw new Error("the person stopped this answer: do nothing more");
      const r = await this.oneSketch(s);
      if (r.png) s.png = r.png;
      else s.error = r.error;
      this.sketched(view());
    }
    await writeFile(join(dir, "set.json"), JSON.stringify(set), { mode: 0o600 });
    if (set.pictures && this.given.length) await this.keepPictures("sketches");
    const good = set.items.filter((s) => s.png).sort((a, b) => a.n - b.n);
    const bad = set.items.filter((s) => s.error).map((s) => ({ n: s.n, error: s.error }));
    if (this.answer) this.answer.choosing = good.length > 1;
    if (!good.length) return { errors: bad, note: "None could be drawn. Send them again, corrected, each with its n." };
    return {
      image: good.map((s) => ({ mimeType: "image/png", data: s.png })),
      sketches: good.map(({ n, name }) => ({ n, name })),
      ...(bad.length ? { errors: bad } : {}),
      note: `${bad.length ? "Send those that failed once more, corrected, with their n; the others stay. Then: " : ""}the window shows them, numbered, each with a button. Say in ONE sentence that they can take one or mix them ("the first, with the light of the third"), and stop. No make_world before they answer.`,
    };
  }
  async oneSketch(s) {
    if (!s.shader || s.shader.length > SKETCH) return { error: s.shader ? `a sketch has at most ${SKETCH} letters` : "it has no shader" };
    const work = join(this.home, "draft");
    await rm(work, { recursive: true, force: true });
    const frame = { horizon: s.horizon, fov: s.fov };
    const id = `my-sketch-${s.n}`;
    const manifest = {
      spec: 1, id, name: s.name, version: 1, description: s.idea || s.name, prompt: s.name, author: "Virgil", licence: "the person's own", tier: 1, calmFps: 2, music: ["still", "vast"],
      composition: { landscape: { ...frame, safe: [[0.07, 0.1]] }, portrait: { ...frame, fov: s.fov * 1.35, safe: [[0.08, 0.08]] } },
    };
    const [src, built, out] = [join(work, "src", id), join(work, "built"), join(work, "out")];
    await mkdir(out, { recursive: true });
    const no = await this.compile({ manifest, source: s.shader, src, built, work });
    if (no) return { error: no.errors.join("; ") };
    const look = () => this.draw({ built, out, manifest: { ...manifest, show: s.show }, time: 45_000 });
    let seen = await look();
    // What compiles and yet is not drawn may be a hiccup of the graphics: once more, and the reason is written down.
    if (!seen.done && !seen.late) {
      console.warn(`[guide] sketch ${s.n} was not drawn at first: ${seen.said}`);
      seen = await look();
    }
    if (!seen.done) return { error: seen.late ? "far too heavy: fewer and shorter loops" : `it could not be drawn: ${seen.said}` };
    return { png: (await readFile(join(out, "sketch.png"))).toString("base64") };
  }
  async sketchSet() {
    return await readFile(join(this.home, "sketches/set.json"), "utf8").then(JSON.parse).catch(() => null);
  }
  /** One of them, to be made into a World. */
  async sketchOf(n) {
    const set = await this.sketchSet();
    const s = set?.items.find((x) => x.n === n && x.png);
    if (!s) throw new Error(set ? `the sketches there are: ${set.items.filter((x) => x.png).map((x) => x.n).join(", ")}` : "there are no sketches");
    return { n, name: s.name, idea: s.idea, shader: s.shader, horizon: s.horizon, fov: s.fov, sentence: set.sentence, pictures: set.pictures };
  }

  /**
   * Somebody looks who has not drawn it. Answers what is wrong, whether it is
   * finished, and, when this answer has drawn one before, which is better.
   */
  async second({ id, version, manifest }) {
    const best = this.answer?.best?.id === id ? this.answer.best.version : null;
    const at = (v, f, name) => readFile(join(this.home, "built", id, String(v), f)).then((b) => ({ kind: "image", name, mimeType: "image/png", dataBase64: b.toString("base64") }), () => null);
    const from = (await this.pictures(id)).slice(0, 4).map((p, i) => ({ kind: "image", name: `Picture ${i + 1} that the person gave:`, mimeType: p.mimeType, dataBase64: p.data }));
    const four = manifest.day ? "its one hour, at four moments of its motion" : "dusk, noon, night, snow";
    const of = async (v, name) => (await Promise.all([at(v, "sheet.png", `Draft ${name}: ${four}`), at(v, "look.png", `Draft ${name}: large, on a tall screen, and twice some seconds apart`)])).filter(Boolean);
    const [older, newer] = [best ? await of(best, "A") : [], await of(version, best ? "B" : "A")];
    const text = [
      `What they asked for: ${JSON.stringify(manifest.prompt)}`,
      this.answer.wish && this.answer.wish !== manifest.prompt ? `What they said last: ${JSON.stringify(String(this.answer.wish).slice(0, 600))}` : "",
      `What it is meant to be: ${JSON.stringify(manifest.description)}`,
      older.length ? "There are two drafts, A and B. Compare them." : "There is one draft.",
    ].filter(Boolean).join("\n");
    const said = await this.eyes({ system: await readFile(new URL("./model/eyes.md", import.meta.url), "utf8"), text, images: [...from, ...older, ...newer] }).catch((e) => void this.log(`second look: ${e.message}`));
    const v = verdict(said);
    return v && { ...v, worse: best && v.better === "A" ? best : null };
  }

  /** One draft: checked, compiled, drawn, measured. Answers the picture, or says what is wrong. */
  make(args, stopped) {
    const r = this.turn.then(async () => {
      const out = await this.one(args, stopped);
      if (out.errors) this.log(`a World was not taken: ${out.errors.join("; ").slice(0, 300)}`);
      return out;
    });
    this.turn = r.catch(() => {});
    return r;
  }
  async one(args, stopped = () => false) {
    this.needed();
    const name = String(args.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) throw new Error("the World needs a name");
    const id = idOf(name);
    if (args.version != null) {
      const r = await this.back(id, Number(args.version));
      if (this.answer) (this.answer.best = { id, version: r.version }), this.answer.worlds.add(id);
      return r;
    }
    if (this.answer?.choosing) throw new Error("they are choosing between the sketches: say so in one sentence, and stop");
    if (this.answer && (this.answer.drafts >= DRAFTS || ++this.answer.tries > TRIES)) throw new Error("enough drafts for one answer: preview the one that counts, and say what could come next");
    const begun = args.sketch != null ? await this.sketchOf(Number(args.sketch)) : null;
    const work = join(this.home, "draft");
    const kept = await this.source(id).catch(() => null);
    const was = begun ? { shader: begun.shader, prompt: begun.sentence, description: begun.idea, composition: { landscape: { horizon: begun.horizon, fov: begun.fov } } } : this.last?.id === id ? this.last : kept;
    let source = String(args.shader ?? "");
    if (!source && args.edits?.length) {
      if (!was) throw new Error("there is no draft of that name to change: send the whole shader");
      const e = edited(was.shader, args.edits);
      if (e.error) return { errors: [e.error], note: "Nothing was changed. The old text must stand in the draft exactly once, letter for letter." };
      source = e.text;
    }
    if (!source && begun) source = begun.shader; // as it was chosen: the first draft
    const seenDay = args.day ? (args.day.at ? await this.hour(args.day) : {}) : { day: was?.day };
    const [horizon, fov] = [["horizon", 0.3], ["fov", 0.45]].map(([k, usual]) => Number(args[k] ?? was?.composition?.landscape?.[k] ?? usual));
    const version = Math.max(kept ? 1 : 0, ...(await this.versions(id))) + 1;
    const manifest = {
      spec: 1, id, name, version, description: String(args.description || was?.description || name).slice(0, 400), prompt: String(args.sentence || was?.prompt || name).slice(0, 400),
      author: "Virgil", licence: "the person's own", tier: 1, calmFps: 2, music: ["still", "vast"],
      composition: { landscape: { horizon, fov, safe: [[0.07, 0.1]] }, portrait: { horizon, fov: fov * 1.35, safe: [[0.08, 0.08]] } },
      ...(seenDay.day ? { day: seenDay.day } : {}),
    };
    this.last = { ...manifest, shader: source };
    await rm(work, { recursive: true, force: true });
    const [src, built, out] = [join(work, "src", id), join(work, "built"), join(work, "out")];
    await mkdir(out, { recursive: true });
    const no = await this.compile({ manifest, source, src, built, work });
    if (no) return no;

    let seen = await this.draw({ built, out, manifest });
    // A computer that is busy just then makes any World look heavy: a near miss is measured once more, and the better counts.
    if (seen.done && seen.cost > most(seen) && seen.cost <= seen.known * 2 && !stopped()) {
      const again = await this.draw({ built, out, manifest });
      if (again.done && again.cost / again.known < seen.cost / seen.known) seen = again;
    }
    if (stopped()) throw new Error("the person stopped this answer: do nothing more");
    if (!seen.done) return { errors: [seen.late ? "drawing it took too long: far too heavy. Fewer and shorter loops" : `it could not be drawn: ${seen.said}`], note: "Correct it with edits." };
    if (!(seen.cost <= most(seen))) return { errors: [`too heavy: one frame costs ${seen.cost} ms, and the heaviest World of ours ${seen.known} ms on the same measure`], note: "Make it lighter with edits." };

    await copyFile(join(out, "dusk.png"), join(built, "preview.jpg")); // read by what it holds, not by its name
    for (const f of ["sheet.png", "look.png"]) await copyFile(join(out, f), join(built, f));
    for (const f of ["manifest.json", "world.frag"]) await copyFile(join(src, f), join(built, f));
    const home = join(this.home, "built", id);
    // Made before drafts were kept: it is the first of them, and stays where the wallpaper may still read it.
    if (kept && !kept.version) {
      for (const f of ["world.frag.qsb", "preview.jpg"]) await cp(join(home, f), join(home, "1", f));
      for (const f of ["manifest.json", "world.frag"]) await cp(join(this.home, "made", id, f), join(home, "1", f));
      await cp(join(home, "preview.jpg"), join(home, "1", "sheet.png"));
    }
    if (args.pictures && this.given.length) await this.keepPictures(id);
    else if (begun?.pictures) await cp(join(this.home, "from", "sketches"), join(this.home, "from", id), { recursive: true }).catch(() => {});
    for (const [from, to] of [[built, join(home, String(version))], [src, join(this.home, "made", id)]]) {
      await mkdir(join(to, ".."), { recursive: true });
      await rm(to, { recursive: true, force: true });
      await rename(from, to);
    }
    const [sheet, look] = await Promise.all(["sheet.png", "look.png"].map(async (f) => (await readFile(join(home, String(version), f))).toString("base64")));
    const drafts = await this.versions(id);
    this.now = { id, name, version, drafts, png: sheet, ...(manifest.day ? { day: true } : {}) };
    this.changed({ ...this.now, looking: Boolean(this.answer) });
    const a = this.answer;
    let eyes = null;
    if (a) {
      a.drafts++;
      a.worlds.add(id);
      a.from ||= Boolean(begun);
      eyes = await this.second({ id, version, manifest });
      if (stopped()) throw new Error("the person stopped this answer: do nothing more");
      if (eyes?.worse) await this.back(id, eyes.worse); // the better one counts, and is what the next edits are made in
      else (a.best = { id, version }), this.changed(this.now);
    }
    const left = a ? DRAFTS - a.drafts : null;
    const next = eyes?.worse
      ? `Draft ${eyes.worse} counts again, and the next edits are made in it, not in this one. Take another way, or preview it.`
      : eyes?.finished
        ? `It is finished: preview {"world": "${id}"} and stop. More drafts cost them and make it no better.`
        : left !== null && left <= 1
          ? `Preview {"world": "${id}"} now and stop, and tell them in one sentence what could still be better: they decide whether that is worth another round. ${left ? "Another draft only if something in this one is plainly broken." : ""}`
          : `Say to yourself what is weakest and change that with edits. When you would hang it on your own wall, preview {"world": "${id}"}.`;
    return {
      id, version, image: [sheet, look].map((data) => ({ mimeType: "image/png", data })), frame: `${seen.cost} ms; the heaviest of ours ${seen.known} ms`,
      ...(manifest.day ? { day: manifest.day } : {}),
      ...(seenDay.unknown ? { weather: "The weather of that hour is not known here, so its sky is clear: ask them how it was, or give the place." } : {}),
      ...(eyes ? { freshEyes: { faults: eyes.faults, keep: eyes.keep, finished: eyes.finished, ...(eyes.worse ? { better: `draft ${eyes.worse}` } : {}) } } : {}),
      ...(left === null ? {} : { draftsLeft: left }),
      note: `First picture: ${manifest.day ? "its hour, at four moments of its slow motion" : "above dusk and noon, below night and snow"}. Second: large, on a tall screen, and ${manifest.day ? "" : "at night, "}twice some seconds apart. Look hard: one idea, nothing blobby, ${manifest.day ? "that hour felt at once" : "the real sky let through, a night of its own"}. ${next} The person sees each draft, and each is kept.`,
    };
  }

  draw({ built, out, manifest, time = 120_000 /* a small computer needs a minute for a good one */ }) {
    const [cmd, ...args] = drawBox(this.parts, { built, out, manifest });
    return new Promise((done) => {
      const r = { done: false, late: false, said: "" };
      const p = spawn("nice", ["-n", "15", cmd, ...args], { stdio: ["ignore", "ignore", "pipe"] });
      const t = setTimeout(() => ((r.late = true), p.kill("SIGKILL")), time);
      let text = "";
      p.stderr.on("data", (d) => (text = (text + d).slice(-20_000)));
      p.on("error", (e) => (clearTimeout(t), done({ ...r, said: e.message })));
      p.on("close", () => {
        clearTimeout(t);
        for (const m of text.matchAll(/DRAWN (\{.*\})/g)) Object.assign(r, JSON.parse(m[1]));
        if (!r.done) r.said = r.error || text.split("\n").filter((l) => /did not load|rror/.test(l)).slice(-3).join(" ").slice(0, 600) || text.trim().split("\n").slice(-2).join(" ").slice(0, 400) || "it ended early";
        done(r);
      });
    });
  }

  /** The Worlds made here, newest first, as the wallpaper wants them. */
  async list() {
    const dir = join(this.home, "made");
    const all = [];
    for (const id of await readdir(dir).catch(() => [])) {
      if (!ID.test(id) || !existsSync(join(this.built(id), "world.frag.qsb"))) continue;
      try {
        const m = JSON.parse(await readFile(join(dir, id, "manifest.json"), "utf8"));
        all.push({ id, name: m.name, tier: m.tier, calmFps: m.calmFps, composition: m.composition, folder: this.built(id), ...(m.day ? { day: m.day } : {}) });
      } catch {}
    }
    return all.slice(0, KEPT);
  }
  async source(id) {
    if (!ID.test(id)) throw new Error("that is not a World made here");
    const dir = join(this.home, "made", id);
    const [m, shader] = await Promise.all(["manifest.json", "world.frag"].map((f) => readFile(join(dir, f), "utf8"))).catch(() => {
      throw new Error("there is no such World made here");
    });
    return { ...JSON.parse(m), shader };
  }
  /** A World to be changed: its text, its drafts, how many pictures it was made from. Edits begin from here. */
  async open(id) {
    const w = await this.source(id);
    this.last = null;
    return { ...w, drafts: await this.versions(id), pictures: (await this.pictures(id)).length };
  }
}

/** What the second look said, as it was asked to say it; null when it is no answer. */
export function verdict(said) {
  try {
    const v = JSON.parse(/\{[\s\S]*\}/.exec(String(said ?? ""))[0]);
    const faults = (Array.isArray(v.faults) ? v.faults : []).map((f) => String(f).slice(0, 300)).slice(0, 3);
    return { faults, keep: String(v.keep || "").slice(0, 200), finished: v.finished === true, better: v.better === "A" || v.better === "B" ? v.better : null };
  } catch {
    return null;
  }
}

/** The compiler counts the lines of the whole; the model knows only its own: so each line it blames is quoted. */
export function wrong(text, whole) {
  const lines = whole.split("\n");
  const said = text.split("\n").filter((l) => /error/i.test(l) && !/compilation terminated|compilation errors/.test(l)).slice(0, 8);
  const quoted = said.map((l) => {
    const at = lines[Number(/:(\d+):/.exec(l)?.[1]) - 1]?.trim();
    return `${l.replace(/\/\S+\.frag/g, "world").replace(/:\d+:/, "").trim()}${at ? `\n  in: ${at.slice(0, 240)}` : ""}`;
  });
  return (quoted.join("\n") || text.trim()).slice(0, 2000);
}
