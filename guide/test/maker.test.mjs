// A World from a few words or pictures: what is refused, what is kept, and the box it is drawn in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { anthropicLook, openAiLook } from "../server/model/attachments.mjs";
import { drawBox, edited, ID, idOf, Maker, makerParts, verdict, weatherThen, weatherWord, wrong } from "../server/maker.mjs";

const GOOD = "vec4 world(vec2 uv) { return vec4(uv, 0.0, 1.0); }";
const worlds = new URL("../../distro/worlds", import.meta.url).pathname;

function trial(t, seen = {}, then, eyes) {
  const home = mkdtempSync(join(tmpdir(), "maker-"));
  t.after(() => rmSync(home, { recursive: true }));
  // Stands in for the compiler: what it is told to write, it writes.
  const qsb = join(home, "qsb");
  writeFileSync(qsb, '#!/bin/sh\nwhile [ $# -gt 1 ]; do [ "$1" = -o ] && o=$2; shift; done\ngrep -q nonsense "$1" && { echo "ERROR: /x/world.frag:9: undeclared"; exit 1; }\necho compiled > "$o"\n', { mode: 0o755 });
  const shown = [];
  const drawn = [];
  const sets = [];
  const maker = new Maker({
    parts: { worlds, qsb }, home: join(home, "w"), then, eyes, changed: (d) => shown.push(d.name), sketched: (s) => sets.push(s),
    draw: async ({ out, manifest }) => {
      drawn.push(manifest);
      for (const f of manifest.show ? ["sketch"] : ["dusk", "sheet", "look"]) writeFileSync(join(out, `${f}.png`), "png");
      return { done: true, cost: 9, known: 20, ...seen };
    },
  });
  return { maker, shown, drawn, sets };
}
const ask = (more) => ({ name: "The winter light", sentence: "a lighthouse on a frozen sea", horizon: 0.3, fov: 0.42, shader: GOOD, ...more });

test("a good one is kept, listed for the wallpaper, and can be changed later", async (t) => {
  const { maker, shown, drawn } = trial(t);
  const r = await maker.make(ask());
  assert.equal(r.id, "my-the-winter-light");
  const png = { mimeType: "image/png", data: Buffer.from("png").toString("base64") };
  assert.deepEqual(r.image, [png, png], "both sheets, as look_at_screen hands a picture over: or the model sees nothing");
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
  const costs = [13, 11];
  const { maker, drawn } = trial(t, { known: 10, get cost() { return costs[Math.min(drawn.length, 2) - 1]; } });
  assert.equal((await maker.make(ask())).errors, undefined);
  assert.equal(drawn.length, 2);
  const busy = trial(t, { known: 10, cost: 13 });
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
  const g = await trial(t).maker.guide("place");
  const short = await trial(t).maker.guide();
  assert.ok(short.includes("#include <noise>") && !/vec3 wheel\(|vec4 villageLayer/.test(short), "before sketches no long example");
  const dream = await trial(t).maker.guide("dream");
  assert.ok(dream.includes("vec3 wheel(") && !dream.includes("vec4 villageLayer"));
  for (const x of ["ONE idea", "add none", "uSnowCover", "#include <noise>", "vec4 villageLayer"]) assert.ok(g.includes(x), x);
});

test("a World grows by edits, also from a draft that was refused; every drawn one is kept and can count again", async (t) => {
  assert.match(edited("a b a", [{ old: "a", new: "c" }]).error, /more than once/);
  assert.match(edited("a b", [{ old: "x", new: "c" }]).error, /nowhere/);
  const { maker } = trial(t);
  await assert.rejects(() => maker.make({ name: "New", edits: [{ old: "a", new: "b" }] }), /no draft of that name/);
  const one = await maker.make(ask());
  const first = maker.built(one.id);
  const name = "The winter light";
  assert.match((await maker.make({ name, edits: [{ old: "0.0", new: "0.0 /* nonsense */" }] })).errors.join(), /undeclared/);
  assert.equal(maker.built(one.id), first, "a refused draft changes nothing");
  const two = await maker.make({ name, edits: [{ old: "0.0 /* nonsense */", new: "0.25" }] });
  assert.deepEqual([one.version, two.version], [1, 2]);
  const second = maker.built(one.id);
  assert.notEqual(second, first, "a folder of its own: the wallpaper sees that it is another one");
  const w = await maker.open(one.id);
  assert.match(w.shader, /0\.25/);
  assert.deepEqual([w.prompt, w.composition.landscape.horizon, w.drafts], ["a lighthouse on a frozen sea", 0.3, [1, 2]]);
  assert.equal((await maker.make({ name, version: 1 })).version, 1);
  assert.equal(maker.built(one.id), first);
  assert.match((await maker.source(one.id)).shader, /0\.0/);
  assert.equal((await maker.make({ name, edits: [{ old: "0.0", new: "0.75" }] })).version, 3, "and the later one is not written over");
  await assert.rejects(() => maker.make({ name, version: 9 }), /1, 2, 3/);
});

test("a World from before drafts were kept is the first of them, and stays where the wallpaper reads it", async (t) => {
  const { maker } = trial(t);
  const { id } = await maker.make(ask());
  const [now, old, made] = [maker.built(id), join(maker.home, "built", id), join(maker.home, "made", id, "manifest.json")];
  for (const f of ["world.frag.qsb", "preview.jpg"]) cpSync(join(now, f), join(old, f));
  rmSync(now, { recursive: true });
  const { version, ...m } = JSON.parse(readFileSync(made, "utf8"));
  writeFileSync(made, JSON.stringify(m));
  assert.equal(maker.built(id), old);
  assert.equal((await maker.make({ name: "The winter light", edits: [{ old: "0.0", new: "0.5" }] })).version, 2);
  assert.ok(existsSync(join(old, "world.frag.qsb")));
  assert.equal((await maker.make({ name: "The winter light", version: 1 })).version, 1);
  assert.match((await maker.source(id)).shader, /0\.0/);
});

test("the pictures it was made from are kept with it, and only when it was made from them", async (t) => {
  const { maker } = trial(t);
  maker.given = [{ mimeType: "image/png", dataBase64: "AAAA" }, { mimeType: "image/jpeg", dataBase64: "BBBB" }];
  const { id } = await maker.make(ask());
  assert.deepEqual(await maker.pictures(id), []);
  await maker.make(ask({ pictures: true }));
  maker.given = [];
  assert.deepEqual(await maker.pictures(id), [{ mimeType: "image/png", data: "AAAA" }, { mimeType: "image/jpeg", data: "BBBB" }]);
  assert.equal((await maker.open(id)).pictures, 2);
});

test("a World of one evening: its hour, the weather there was, and what is not known is said", async (t) => {
  const asked = [];
  const { maker, drawn } = trial(t, {}, async (w) => (asked.push(w), w.lat > 60 ? null : "rain"));
  const at = "2026-07-15T19:30:00Z";
  const day = (more) => ask({ day: { at, ...more } });
  assert.deepEqual((await maker.make(day({ lat: 47.3769, lon: 8.5417 }))).day, { at: "2026-07-15T19:30:00.000Z", weather: "rain", lat: 47.4, lon: 8.5 });
  assert.deepEqual([asked[0].lat, asked[0].lon], [47.4, 8.5], "the town, not the address");
  assert.equal(drawn.at(-1).day.weather, "rain");
  assert.equal((await maker.list())[0].day.weather, "rain", "the wallpaper is told");
  assert.equal((await maker.make({ name: "The winter light", edits: [{ old: "0.0", new: "0.5" }] })).day.weather, "rain", "the next draft stays in it");
  assert.equal((await maker.make(day({ weather: "snow", lat: 47, lon: 8 }))).weather, undefined);
  assert.equal(asked.length, 1, "what they told is not looked up");
  assert.match((await maker.make(day({}))).weather, /not known/);
  assert.match((await maker.make(day({ lat: 70, lon: 8 }))).weather, /not known/);
  assert.equal((await maker.make(ask({ day: { at: "" } }))).day, undefined, "and the sky of now is back");
  await assert.rejects(() => maker.make(ask({ day: { at: "that evening" } })), /no time/);
});

test("the weather of a past hour: where it is asked, what is sent, and no answer is no weather", async () => {
  const urls = [];
  const hourly = { weather_code: Array(24).fill(3), cloud_cover: Array(24).fill(100), wind_speed_10m: Array(24).fill(5) };
  hourly.weather_code[21] = 73;
  const get = async (u) => (urls.push(u), { ok: true, json: async () => ({ hourly }) });
  const now = Date.parse("2026-12-26T12:00:00Z");
  const then = (at, more) => weatherThen({ at: new Date(at), lat: 47.38, lon: 8.54 }, { get, now, ...more });
  assert.equal(await then("2026-12-24T21:40:00Z"), "snow");
  assert.equal(await then("1999-12-31T23:00:00Z"), "clouds");
  assert.match(urls[0], /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=47\.4&longitude=8\.5&start_date=2026-12-24&end_date=2026-12-24&/);
  assert.match(urls[1], /^https:\/\/archive-api\.open-meteo\.com\//);
  assert.equal(await then("2027-01-01T00:00:00Z"), null, "tomorrow is not looked up");
  assert.equal(await then("2026-12-24T21:40:00Z", { get: async () => { throw new Error("offline"); } }), null);
  assert.deepEqual([[0, 10, 5], [2, 70, 5], [1, 20, 40], [45, 90, 0], [63, 90, 0], [95, 90, 0], [86, 90, 0]].map(([code, cloud, wind]) => weatherWord({ code, cloud, wind })), ["clear", "clouds", "wind", "mist", "rain", "rain", "snow"]);
});

const three = (more = {}) => ({ sentence: "the sea in winter", sketches: ["Paper sea", "Only its blue", "A door in the ice"].map((name) => ({ name, idea: `${name}, large`, shader: GOOD, ...more })) });

test("three sketches: each is shown as it is drawn, nothing is a World yet, and he waits for the choice", async (t) => {
  const { maker, sets, shown, drawn } = trial(t);
  maker.begin("a World of the sea in winter");
  const r = await maker.sketch(three({ show: "night" }));
  assert.equal(r.image.length, 3);
  assert.deepEqual(sets.map((s) => s.items.filter((i) => i.png).length), [0, 1, 2, 3]);
  assert.deepEqual([drawn[0].show, shown.length, await maker.list()], ["night", 0, []]);
  await assert.rejects(() => maker.make({ name: "Paper sea", sketch: 1 }), /they are choosing/);
  assert.equal(maker.end().sketched, true);
  maker.begin("the second");
  assert.equal((await maker.sketchOf(2)).name, "Only its blue");
  const w = await maker.make({ name: "Only its blue", sketch: 2, edits: [{ old: "0.0", new: "0.5" }] });
  assert.equal(w.version, 1);
  const kept = await maker.source(w.id);
  assert.deepEqual([kept.prompt, /0\.5/.test(kept.shader)], ["the sea in winter", true]);
  assert.equal(maker.end().from, true);
  await assert.rejects(() => maker.make({ name: "Other", sketch: 9 }), /1, 2, 3/);
});

test("a sketch that fails is said, can be sent again alone, and the pictures go along to the World", async (t) => {
  const { maker, sets } = trial(t);
  maker.given = [{ mimeType: "image/png", dataBase64: "AAAA" }];
  const set = three();
  set.sketches[1].shader = `${GOOD}\n// nonsense`;
  const r = await maker.sketch({ ...set, pictures: true });
  assert.deepEqual([r.sketches.map((s) => s.n), r.errors[0].n], [[1, 3], 2]);
  assert.match(r.errors[0].error, /undeclared/);
  assert.equal(sets.at(-1).items[1].failed, true);
  assert.equal((await maker.sketch({ sketches: [{ ...three().sketches[1], n: 2 }] })).sketches.length, 3);
  assert.match((await maker.sketch({ sketches: [{ name: "Long", idea: "x", n: 1, shader: "x".repeat(9001) }] })).errors[0].error, /at most/);
  maker.given = [];
  const { id } = await maker.make({ name: "From the third", sketch: 3 });
  assert.deepEqual(await maker.pictures(id), [{ mimeType: "image/png", data: "AAAA" }]);
  await assert.rejects(() => maker.sketch({ sketches: [three().sketches[0]] }), /two or three/);
});

test("fresh eyes see every draft of an answer; the better one counts, and the next edits are made in it", async (t) => {
  const asked = [];
  const says = [{ finished: false, faults: ["a dark patch at night"] }, { better: "A", finished: false, faults: ["worse"] }, { better: "B", finished: true, faults: [] }];
  const { maker } = trial(t, {}, undefined, async (q) => (asked.push(q), `Well: ${JSON.stringify(says[asked.length - 1])}`));
  await maker.make(ask({ name: "Outside" }));
  assert.equal(asked.length, 0, "a program in a terminal has nobody to pay for them");
  maker.begin("less red");
  const name = "The winter light";
  const one = await maker.make(ask());
  assert.deepEqual([one.freshEyes.faults, one.draftsLeft, asked[0].images.length], [["a dark patch at night"], 3, 2]);
  assert.match(asked[0].text, /less red/);
  const two = await maker.make({ name, edits: [{ old: "0.0", new: "0.5" }] });
  assert.equal(two.freshEyes.better, "draft 1");
  assert.deepEqual(asked[1].images.map((i) => i.name.slice(0, 8)), ["Draft A:", "Draft A:", "Draft B:", "Draft B:"], "each says which draft it is");
  assert.deepEqual(anthropicLook("Which?", asked[1].images.slice(0, 1)).map((c) => c.type), ["text", "image", "text"]);
  assert.deepEqual(openAiLook("Which?", asked[1].images.slice(0, 1)).map((c) => c.type), ["text", "image_url", "text"]);
  assert.match(maker.built(one.id), /\/1$/);
  assert.match(two.note, /Draft 1 counts again/);
  const three = await maker.make({ name, edits: [{ old: "0.0", new: "0.25" }] });
  assert.deepEqual([three.version, three.freshEyes.finished], [3, true]);
  assert.match(three.note, /finished: preview/);
  assert.match(maker.built(one.id), /\/3$/);
  assert.deepEqual(await maker.versions(one.id), [1, 2, 3], "and none is lost");
  await maker.pickDraft(one.id, 2);
  assert.match(maker.built(one.id), /\/2$/, "what the person picks counts");
});

test("no second look is no harm, and an answer has an end", async (t) => {
  const { maker } = trial(t, {}, undefined, async () => { throw new Error("offline"); });
  maker.begin("x");
  assert.equal((await maker.make(ask())).freshEyes, undefined);
  await maker.make(ask());
  assert.match((await maker.make(ask())).note, /now and stop/, "after three it is theirs to say");
  await maker.make(ask());
  await assert.rejects(() => maker.make(ask()), /enough drafts/);
  maker.begin("go on");
  assert.equal((await maker.make(ask())).version, 5);
  assert.equal(verdict("I like it"), null);
  assert.deepEqual(verdict('{"better":"C","faults":"no","finished":"yes"}'), { faults: [], keep: "", finished: false, better: null });
});

test("what the compiler blames is quoted, for its line number means nothing to who wrote only the last part", () => {
  const said = wrong("Shader baking failed: ERROR: /x/world.frag:2: 'opRep' : no matching function \nERROR: :2: '' : compilation terminated\nERROR: 2 compilation errors.", "a\n  float d = opRep(p);\nb");
  assert.match(said, /'opRep' : no matching function\n {2}in: float d = opRep\(p\);$/);
  assert.equal(wrong("it fell over", "a"), "it fell over");
});
