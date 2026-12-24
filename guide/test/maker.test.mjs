// A World from a sentence: what is refused, what is kept, and the box it is drawn in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drawBox, ID, idOf, Maker, makerParts } from "../server/maker.mjs";

const GOOD = "vec4 world(vec2 uv) { return vec4(uv, 0.0, 1.0); }";
const worlds = new URL("../../distro/worlds", import.meta.url).pathname;

function trial(t, seen = {}) {
  const home = mkdtempSync(join(tmpdir(), "maker-"));
  t.after(() => rmSync(home, { recursive: true }));
  // Stands in for the compiler: what it is told to write, it writes.
  const qsb = join(home, "qsb");
  writeFileSync(qsb, '#!/bin/sh\nwhile [ $# -gt 1 ]; do [ "$1" = -o ] && o=$2; shift; done\ngrep -q nonsense "$1" && { echo "ERROR: /x/world.frag:9: undeclared"; exit 1; }\necho compiled > "$o"\n', { mode: 0o755 });
  const shown = [];
  const drawn = [];
  const maker = new Maker({
    parts: { worlds, qsb }, home: join(home, "w"), changed: (d) => shown.push(d.name),
    draw: async ({ out, manifest }) => {
      drawn.push(manifest);
      for (const f of ["dusk", "sheet"]) writeFileSync(join(out, `${f}.png`), "png");
      return { done: true, cost: 9, known: 20, ...seen };
    },
  });
  return { maker, shown, drawn };
}
const ask = (more) => ({ name: "The winter light", sentence: "a lighthouse on a frozen sea", horizon: 0.3, fov: 0.42, shader: GOOD, ...more });

test("a good one is kept, listed for the wallpaper, and can be changed later", async (t) => {
  const { maker, shown, drawn } = trial(t);
  const r = await maker.make(ask());
  assert.equal(r.id, "my-the-winter-light");
  assert.deepEqual(r.image, { mimeType: "image/png", data: Buffer.from("png").toString("base64") }, "as look_at_screen hands it over: or the model sees nothing");
  assert.ok(ID.test(r.id));
  await maker.make(ask({ shader: GOOD.replace("0.0", "0.5") }));
  const [w, ...rest] = await maker.list();
  assert.deepEqual([rest.length, w.name, w.folder], [0, "The winter light", maker.built(r.id)], "the next draft takes the place of the one before");
  assert.ok(existsSync(join(w.folder, "world.frag.qsb")) && existsSync(join(w.folder, "preview.jpg")));
  assert.match((await maker.source(r.id)).shader, /0\.5/);
  assert.equal(drawn[0].prompt, "a lighthouse on a frozen sea");
  assert.deepEqual(shown, ["The winter light", "The winter light"]);
  await assert.rejects(() => maker.source("../../etc"), /not a World made here/);
});

test("what breaks the rules is not even compiled, and what fails is said and not kept", async (t) => {
  const { maker, drawn } = trial(t);
  for (const [shader, why] of [
    ["", /must define vec4 world/],
    [GOOD + "\nvoid main() {}", /defines main/],
    ["vec4 world(vec2 uv) { while (true) {} return vec4(1.0); }", /unbounded loop/],
    ["vec4 world(vec2 uv) { for (int i = 0; i < 99999; i++) {} return vec4(1.0); }", /the limit is/],
    ["vec4 world(vec2 uv) { return texture(uSky, uv); }", /samples a texture directly/],
    [GOOD + "\n// nonsense", /undeclared/],
  ]) assert.match((await maker.make(ask({ shader }))).errors.join(), why);
  assert.equal(drawn.length, 0);
  assert.deepEqual(await maker.list(), []);
});

test("too heavy, too slow or stopped: it never becomes a choice", async (t) => {
  for (const [seen, why] of [[{ cost: 60 }, /too heavy/], [{ done: false, late: true }, /far too heavy/], [{ done: false, said: "it fell over" }, /it fell over/], [{ cost: undefined }, /too heavy/]]) {
    const { maker } = trial(t, seen);
    assert.match((await maker.make(ask())).errors.join(), why);
    assert.deepEqual(await maker.list(), []);
  }
  const { maker } = trial(t);
  await assert.rejects(() => maker.make(ask(), () => true), /stopped/);
  assert.deepEqual(await maker.list(), []);
});

test("a near miss is measured once more, for the computer may have been busy", async (t) => {
  const costs = [12, 10];
  const { maker, drawn } = trial(t, { known: 10, get cost() { return costs[Math.min(drawn.length, 2) - 1]; } });
  assert.equal((await maker.make(ask())).errors, undefined);
  assert.equal(drawn.length, 2);
  const busy = trial(t, { known: 10, cost: 12 });
  assert.match((await busy.maker.make(ask())).errors.join(), /too heavy/);
});

test("names of any alphabet get an id the wallpaper takes", () => {
  for (const n of ["The winter light", "Überfahrt ins Licht!", "東京の雨", "a".repeat(200), "../../x", "-- --"]) assert.match(idOf(n), ID, n);
  assert.notEqual(idOf("東京の雨"), idOf("京都の雪"));
  assert.notEqual(idOf(`${"a".repeat(40)} one`), idOf(`${"a".repeat(40)} two`));
  assert.equal(idOf("Überfahrt"), "my-uberfahrt");
});

test("the box has no network, no graphics card and nothing of the person's", () => {
  const p = { bwrap: "bwrap", sh: "/nix/store/x/sh", sleep: "s", screen: "x", qml: "q", draw: "d", sky: "/sky", plugins: "", imports: "" };
  const b = drawBox(p, { built: "/home/anna/built", out: "/home/anna/out", manifest: { id: "my-x" } });
  assert.ok(b.includes("--unshare-all") && b.includes("--die-with-parent") && !b.includes("--share-net") && !b.join(" ").includes("/dev/dri"));
  const from = b.flatMap((x, i) => (/^--(ro-|dev-)?bind(-try)?$/.test(x) ? [b[i + 1]] : []));
  assert.deepEqual(from.filter((f) => /^\/(home|run\/user)|^\/$/.test(f)), ["/home/anna/built", "/home/anna/out"]);
});

test("without its parts it is said, and the guide holds what a writer needs", async (t) => {
  assert.equal(makerParts({}), null);
  await assert.rejects(() => new Maker({ parts: null, home: "/x" }).make(ask()), /Tlonix sky/);
  const g = await trial(t).maker.guide();
  for (const x of ["ONE subject", "uSnowCover", "#include <noise>", "vec4 villageLayer"]) assert.ok(g.includes(x), x);
});
