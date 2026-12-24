// A World from a sentence. The model writes one shader; this checks it against
// the Worlds' own rules (distro/worlds, the same ones ours must keep), compiles
// it, and draws it at dusk, at noon, at night and in snow for the model and the
// person to look at. It is drawn in a box with no network, no files and no
// graphics card, against the clock: a World that asks too much is stopped there
// and never reaches the screen.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const ID = /^my-[a-z0-9-]{1,28}$/;
const SKY = "/run/current-system/sw/share/plasma/wallpapers/com.tlonix.sky/contents";
const KEPT = 60; // more than anyone looks at; the wallpaper reads the list as one line
// Drawn as large as a screen by every frame: at most what our heaviest asks for.
const HEAVY = 1.1;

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
  const script = '"$1" :7 -screen 0 480x300x24 -nolisten tcp >/dev/null 2>&1 & i=0; while [ $i -lt 80 ] && [ ! -e /tmp/.X11-unix/X7 ]; do "$5" 0.1; i=$((i + 1)); done; exec "$2" "$3" -- /sky/ui/Sky.qml "$4" /out';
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

const run = (file, args, { timeout }) =>
  new Promise((done) => execFile(file, args, { timeout, maxBuffer: 1 << 20 }, (e, out, err) => done({ ok: !e, late: !!e?.killed, text: `${out}\n${err}` })));

export class Maker {
  constructor({ parts, home, log = () => {}, changed = () => {}, draw }) {
    Object.assign(this, { parts, home, log, changed, now: null, turn: Promise.resolve() });
    if (draw) this.draw = draw; // a trial draws for itself
  }
  get there() {
    return !!this.parts;
  }
  built(id) {
    return join(this.home, "built", id);
  }

  /** What the model must know before it writes: the way of working, the rules, the library, one example. */
  async guide() {
    this.needed();
    const w = this.parts.worlds;
    const { LIB_CHUNKS } = await import(pathToFileURL(join(w, "lib/assemble.js")).href);
    const lib = await Promise.all(LIB_CHUNKS.map(async (n) => `// ---- #include <${n}>\n${await readFile(join(w, "lib", `${n}.glsl`), "utf8")}`));
    const { UNIFORMS } = await import(pathToFileURL(join(w, "lib/assemble.js")).href);
    return [
      await readFile(new URL("./model/world.md", import.meta.url), "utf8"),
      `## What the sky tells the World\n${UNIFORMS.map(([t, n, doc]) => `${t} ${n}: ${doc}`).join("\n")}`,
      `## The library\n${lib.join("\n")}`,
      `## One World of ours, whole (the village; do not copy its picture)\n${await readFile(join(w, "village/world.frag"), "utf8")}`,
    ].join("\n\n");
  }
  needed() {
    if (!this.parts) throw new Error("this computer cannot draw a new World: that needs the Tlonix sky as its wallpaper. The Worlds of the list can be chosen");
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
    const work = join(this.home, "draft");
    const horizon = Number(args.horizon ?? 0.3);
    const fov = Number(args.fov ?? 0.45);
    const manifest = {
      spec: 1, id, name, description: String(args.description || name).slice(0, 400), prompt: String(args.sentence || name).slice(0, 400),
      author: "Virgil", licence: "the person's own", tier: 1, calmFps: 2, music: ["still", "vast"],
      composition: { landscape: { horizon, fov, safe: [[0.07, 0.1]] }, portrait: { horizon: Number(args.portrait_horizon ?? horizon), fov: Number(args.portrait_fov ?? fov * 1.35), safe: [[0.08, 0.08]] } },
    };
    const source = String(args.shader ?? "");
    await rm(work, { recursive: true, force: true });
    const [src, built, out] = [join(work, "src", id), join(work, "built"), join(work, "out")];
    for (const d of [src, built, out]) await mkdir(d, { recursive: true });
    await writeFile(join(src, "manifest.json"), JSON.stringify(manifest, null, 2));
    await writeFile(join(src, "world.frag"), source);

    const [{ readWorld }, { assemble }] = await Promise.all(["tools/build.mjs", "lib/assemble.js"].map((f) => import(pathToFileURL(join(this.parts.worlds, f)).href)));
    const { errors } = await readWorld(src);
    if (errors.length) return { errors, note: "Nothing was drawn. Correct this and send the whole shader again." };
    const lib = (n) => readFileSync(join(this.parts.worlds, "lib", `${n}.glsl`), "utf8");
    await writeFile(join(work, "world.frag"), assemble({ source, lib, dialect: "qt", entry: "world" }));
    const c = await run(this.parts.qsb, ["--glsl", "300es,150", "--hlsl", "50", "--msl", "12", "-o", join(built, "world.frag.qsb"), join(work, "world.frag")], { timeout: 30_000 });
    if (!c.ok || !existsSync(join(built, "world.frag.qsb"))) return { errors: [c.late ? "compiling took longer than half a minute: make it simpler" : wrong(c.text, source)], note: "It does not compile. Correct this and send the whole shader again." };

    let seen = await this.draw({ built, out, manifest });
    // A computer that is busy just then makes any World look heavy: a near miss is measured once more, and the better counts.
    if (seen.done && seen.cost > seen.known * HEAVY && seen.cost <= seen.known * 2 && !stopped()) {
      const again = await this.draw({ built, out, manifest });
      if (again.done && again.cost / again.known < seen.cost / seen.known) seen = again;
    }
    if (stopped()) throw new Error("the person stopped this answer: do nothing more");
    if (!seen.done) return { errors: [seen.late ? "drawing it took too long: far too heavy. Fewer and shorter loops" : `it could not be drawn: ${seen.said}`], note: "Correct this and send the whole shader again." };
    if (!(seen.cost <= Math.max(seen.known * HEAVY, 1))) return { errors: [`too heavy: one frame costs ${seen.cost} ms, and the heaviest World of ours ${seen.known} ms on the same measure`], note: "Make it lighter and send the whole shader again." };

    await copyFile(join(out, "dusk.png"), join(built, "preview.jpg")); // read by what it holds, not by its name
    for (const [from, to] of [[src, join(this.home, "made", id)], [built, this.built(id)]]) {
      await mkdir(join(to, ".."), { recursive: true });
      await rm(to, { recursive: true, force: true });
      await rename(from, to);
    }
    const sheet = (await readFile(join(out, "sheet.png"))).toString("base64");
    this.now = { id, name, png: sheet };
    this.changed(this.now);
    return {
      id, image: { mimeType: "image/png", data: sheet }, frame: `${seen.cost} ms; the heaviest of ours ${seen.known} ms`,
      note: `Above dusk and noon, below night and snow. Look hard: one subject, calm sky, nothing blobby, a night of its own. Improve what is weakest and send it again under the same name, two to four times. When you would hang it on your own wall, preview {"world": "${id}"}. The person sees each draft.`,
    };
  }

  draw({ built, out, manifest }) {
    const [cmd, ...args] = drawBox(this.parts, { built, out, manifest });
    return new Promise((done) => {
      const r = { done: false, late: false, said: "" };
      const p = spawn("nice", ["-n", "15", cmd, ...args], { stdio: ["ignore", "ignore", "pipe"] });
      const t = setTimeout(() => ((r.late = true), p.kill("SIGKILL")), 120_000) /* a small computer needs a minute for a good one */;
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
        all.push({ id, name: m.name, tier: m.tier, calmFps: m.calmFps, composition: m.composition, folder: this.built(id) });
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
}

/** The compiler counts lines of the whole; the model knows only its own. */
function wrong(text, source) {
  const own = source.split("\n").length;
  return `${text.replace(/\/\S+\.frag/g, "world").split("\n").filter((l) => /error|ERROR/.test(l)).slice(0, 8).join("\n").slice(0, 1500) || text.slice(0, 600)}\n(line numbers count the library too; your shader has ${own} lines and is the last part)`;
}
