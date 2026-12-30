// "Play Aphex Twin for me": their own files, the service they use, a station
// that plays only that, or one with the same kind of music that says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { artistNamed } from "../server/artists.mjs";
import { musicPlaces, placeSaid, PLACES } from "../server/musicplaces.mjs";
import { matching, ownMusic, readPath } from "../server/ownmusic.mjs";
import { radioHand } from "../server/programs.mjs";
import { Radio } from "../server/radio.mjs";
import { moreWish, playWish } from "../shared/play.mjs";

test("the artist is known, also misspelled, and a kind of music is no artist", async () => {
  for (const [said, name] of [["Aphex Twin", "Aphex Twin"], ["afex twin", "Aphex Twin"], ["radio head", "Radiohead"], ["billy eyelish", "Billie Eilish"], ["bjork", "Björk"], ["the beatles", "The Beatles"], ["beatles", "The Beatles"], ["metalica", "Metallica"], ["daft punk", "Daft Punk"], ["acdc", "AC/DC"], ["bowie", "David Bowie"], ["mosart", "Wolfgang Amadeus Mozart"]]) assert.equal((await artistNamed(said))?.name, name, said);
  assert.ok((await artistNamed("aphex twin")).kinds.length);
  assert.equal((await artistNamed("afex twin")).sure, false);
  for (const said of ["jazz", "techno", "hip hop", "ambient", "dinner music", "BBC Radio 6", "something for the evening", ""]) assert.equal(await artistNamed(said), null, said);
});

test("the wish is the name, without the words around it", () => {
  for (const said of ["play Aphex Twin for me", "Virgil, play Aphex Twin for me.", "hey Virgil, can you play Aphex Twin please", "play me some Aphex Twin now"]) assert.equal(playWish(said), "Aphex Twin", said);
  assert.equal(placeSaid("Aphex Twin on Spotify").what, "Aphex Twin");
  assert.equal(placeSaid("Aphex Twin"), null);
  assert.equal(placeSaid("live in concert"), null);
});

test("their own files are found by folder and name", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "music-"));
  t.after(() => rm(root, { recursive: true }));
  for (const f of ["Aphex Twin/Drukqs/10 Tenth.flac", "Aphex Twin/Drukqs/02 Second.flac", "Aphex Twin/Windowlicker.mp3", "Björk - Jóga.mp3", "Queen/Jazz/1-01 Mustapha.ogg", "Queen/cover.jpg", ".hidden/x.mp3"]) {
    await mkdir(dirname(join(root, f)), { recursive: true });
    await writeFile(join(root, f), "");
  }
  const names = async (w) => (await ownMusic(w, { dir: root })).map((x) => x.name);
  assert.deepEqual(await names("aphex twin"), ["Second", "Tenth", "Windowlicker"]);
  assert.deepEqual(await names("afex twin"), ["Second", "Tenth", "Windowlicker"]);
  assert.deepEqual(await names("Windowlicker by Aphex Twin"), ["Windowlicker"]);
  assert.deepEqual(await names("joga"), ["Jóga"]);
  assert.deepEqual(await names("jazz"), ["Mustapha"]);
  assert.equal((await names("my music")).length, 5);
  assert.deepEqual(await names("Radiohead"), []);
  assert.equal(readPath(root, join(root, "Björk - Jóga.mp3")).by, "Björk");
  assert.deepEqual(matching([], "x"), []);
  assert.deepEqual(await ownMusic("x", { dir: join(root, "nowhere") }), []);
});

/** A radio with stand-ins: stations by word, their files, their services. */
function stand({ stations = {}, own = [], has = [], real = false } = {}) {
  const asked = [];
  const opened = [];
  const started = [];
  const start = (cmd, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill: () => {} });
    if (cmd === "ffmpeg") setImmediate(() => p.stdout.write("sound"));
    started.push([cmd, args, p]);
    return p;
  };
  const places = { mine: async (named) => (named ?? PLACES).find((p) => has.includes(p.id)) ?? null, open: async (p, what) => void opened.push([p.id, what]) };
  const radio = new Radio({ start, sure: 1, places, own: async () => own, find: async (w) => (asked.push(w), (stations[w] ?? []).map((name) => ({ name, url: `https://x/${name}`, tags: [], country: "" }))) });
  return { radio, asked, opened, started };
}

test("nothing of the artist here: music of that kind, and he says that it is not them", async () => {
  const kinds = (await artistNamed("aphex twin")).kinds;
  const tag = kinds.find((k) => k === "ambient music") ? "ambient" : kinds[0];
  const { radio } = stand({ stations: { [tag]: ["Drone Zone"] } });
  const r = await radio.play("afex twin");
  assert.equal(r.playing, true);
  assert.match(radio.line, /^I have no recordings by Aphex Twin here\. Instead, live radio with .+: Drone Zone\.$/);
});

test("a station that is all theirs is theirs; one that only has the word is not", async () => {
  const a = stand({ stations: { Queen: ["Dancing Queen FM", "Exclusively Queen"] } });
  await a.radio.play("queen");
  assert.equal(a.radio.line, "Playing Exclusively Queen, live radio.");
});

test("their files first, then the service they use, or the one they name", async () => {
  const own = [{ name: "Second", by: "Aphex Twin", path: "/m/2.flac" }, { name: "Tenth", by: "Aphex Twin", path: "/m/10.flac" }];
  const a = stand({ own, has: ["soundcloud"] });
  await a.radio.play("aphex twin");
  assert.equal(a.radio.line, "Playing Second by Aphex Twin, from your music.");
  assert.deepEqual([a.asked, a.opened], [[], []], "nobody else is asked");
  assert.ok(a.started[0][1].includes("file:/m/2.flac"));
  // The track ends when its sound does; then the next; after the last, silence.
  a.started[0][2].emit("exit", 0);
  assert.equal(a.radio.status().name, "Second");
  a.started[1][2].emit("exit", 0);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(a.radio.status().name, "Tenth");
  a.started[3][2].emit("exit", 0);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(a.radio.status().playing, false);

  const b = stand({ has: ["soundcloud"] });
  assert.equal((await b.radio.play("aphex twin")).line, "SoundCloud is open at Aphex Twin. Press play there.");
  assert.deepEqual(b.opened, [["soundcloud", "Aphex Twin"]]);
  await b.radio.play("windowlicker on soundcloud");
  assert.deepEqual(b.opened[1], ["soundcloud", "windowlicker"]);
  // A kind of music stays with the radio, whatever they have.
  const c = stand({ has: ["soundcloud"], stations: { jazz: ["Jazz One"] } });
  await c.radio.play("jazz");
  assert.equal(c.radio.line, "Playing Jazz One, live radio.");
  // Nobody he knows: the service may. Without one he says so.
  assert.equal((await c.radio.play("mani matter")).line, "SoundCloud is open at mani matter. Press play there.");
  assert.match((await stand().radio.play("mani matter")).none, /I know no artist and no radio station/);
});

test("the sound program that quits at once is not playing", async () => {
  const seen = [];
  const start = (cmd, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill: () => {} });
    if (cmd === "ffmpeg") setImmediate(() => p.stdout.write("sound"));
    else (seen.push(args), setTimeout(() => p.emit("exit", 1), 5));
    return p;
  };
  const radio = new Radio({ start, sure: 30, own: async () => [{ name: "One", by: "Somebody", path: "/m/1.flac" }] });
  assert.match((await radio.play("somebody")).none, /could not be played/);
  assert.equal(radio.status().playing, false);
  assert.ok(seen[0].includes("--raw"), "what comes down the pipe has no header");
});

test("calmer, livelier, more like this: heard in five languages, and nothing else is", () => {
  for (const s of ["something calmer", "Virgil, play something calmer please", "a bit calmer", "etwas ruhiger", "spiel etwas ruhigeres", "quelque chose de plus calme", "algo más tranquilo", "algo mais calmo"]) assert.equal(moreWish(s), "calm", s);
  for (const s of ["something livelier", "more upbeat", "etwas schneller", "algo más animado", "mais animado"]) assert.equal(moreWish(s), "lively", s);
  for (const s of ["more like this", "play more like this", "something similar", "mehr davon", "más así", "mais assim"]) assert.equal(moreWish(s), "like", s);
  for (const s of ["quieter", "louder", "make the sky calmer", "a calmer World", "faster internet", "play jazz", "more", "tell me more like this story"]) assert.equal(moreWish(s), null, s);
});

test("calmer goes from what plays to something near it, says so, and can be taken back", async () => {
  const { radio } = stand({ stations: { "hard rock": ["Loud One"], "soft rock": ["Soft One"], ambient: ["Drift"], techno: ["Machine"] } });
  const hand = radioHand(radio);
  await radio.play("hard rock");
  const p = { do: { more: "calm" } };
  p.was = await hand.see(p);
  await hand.go(p);
  assert.equal(p.said, "Something calmer, live radio with soft rock: Soft One.");
  await hand.back(p);
  assert.equal(radio.status().name, "Loud One");
  await radio.play("techno");
  await radio.more("calm");
  assert.equal(radio.status().name, "Drift");
  assert.match((await stand().radio.more("lively")).none, /no station/);
});

test("their own file of an artist: more like this is that kind of music", async () => {
  const kinds = (await artistNamed("aphex twin")).kinds;
  const { radio } = stand({ own: [{ name: "Second", by: "Aphex Twin", path: "/m/2.flac" }], stations: { techno: ["Machine"] } });
  await radio.play("second");
  assert.ok(kinds.includes("techno"));
  await radio.more("like");
  assert.equal(radio.line, "More like this, live radio with techno: Machine.");
});

test("the service is one the person has; YouTube only when asked for", async () => {
  const p = musicPlaces({ added: async () => ["youtube", "bandcamp"], apps: async () => [{ file: "/usr/share/applications/spotify.desktop", name: "Spotify" }] });
  assert.equal((await p.mine()).id, "spotify");
  assert.equal((await p.mine(placeSaid("x on youtube").on)).id, "youtube");
  assert.equal((await musicPlaces({ added: async () => ["youtube"], apps: async () => [] }).mine()), null);
  assert.equal((await musicPlaces({ added: async () => [], apps: async () => [] }).mine(placeSaid("x on spotify").on)).id, "spotify-web");
});
