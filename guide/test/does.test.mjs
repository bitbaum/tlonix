// "Play some jazz" plays jazz, "open SoundCloud" opens it, and a conversation is remembered.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, stat, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { getWish, haltWish, makeWish, openWish, playWish, printWish } from "../shared/play.mjs";
import { Radio, rank } from "../server/radio.mjs";
import { findToOpen, installedApps, menuApps, openThing } from "../server/open.mjs";
import { before, Chats } from "../server/chats.mjs";

test("the words", () => {
  assert.equal(playWish("play some jazz"), "jazz");
  assert.equal(playWish("Can you play me some smooth jazz please?"), "smooth jazz");
  assert.equal(playWish("play music"), "");
  assert.equal(playWish("play something calm"), "calm");
  assert.equal(playWish("play BBC Radio 6"), "BBC Radio 6");
  assert.equal(playWish("play the radio"), "");
  assert.equal(playWish("play chess"), null);
  assert.equal(playWish("display brightness"), null);
  assert.equal(haltWish("stop the music"), "stop");
  assert.equal(haltWish("next station"), "next");
  assert.equal(haltWish("stop the build"), null);
  assert.equal(openWish("open SoundCloud"), "SoundCloud");
  assert.equal(getWish("Get Telegram"), "Telegram");
  assert.equal(getWish("can you install the Signal app please?"), "Signal");
  assert.equal(getWish("together"), null);
  for (const yes of ["print", "Set up a printer", "how do I print?", "add my printer", "printers", "Drucker", "imprimante", "I want to print something"]) assert.ok(printWish(yes), yes);
  for (const no of ["printer paper", "print size", "blueprint", "a printing press wallpaper", "get Telegram", "make a print", "make me a sad piece"]) assert.ok(!printWish(no), no);
  // A print is not a piece of music, whichever is asked first.
  for (const t of ["make a print", "print something", "print", "make me a print"]) assert.equal(makeWish(t), null, t);
});

const station = (name, tags, votes) => ({ stationuuid: name, name, tags, votes, clickcount: votes, url_resolved: "https://x/" + name, bitrate: 128 });

test("jazz is jazz: not a Christmas station with thirty tags, nor one that only sounds alike", () => {
  const many = Array.from({ length: 30 }, (_, i) => `tag${i}`).join(",") + ",jazz";
  const got = rank([station("Christmas FM Non-stop!", many, 90000), station("101 Smooth Jazz", "jazz,smooth jazz", 9000), station("Jazzercise", "fitness", 99999), { ...station("Jazz file", "jazz", 1), url_resolved: "file:///etc/passwd" }], "jazz");
  assert.deepEqual(got.map((s) => s.name), ["101 Smooth Jazz", "Christmas FM Non-stop!"]);
});

test("a silent station is skipped; playing means sound arrived; it says when it ends", async () => {
  const started = [];
  const start = (cmd, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill: () => {} });
    if (cmd === "ffmpeg") {
      const url = args[args.indexOf("-i") + 1];
      started.push([url, p]);
      if (url.endsWith("good")) setImmediate(() => p.stdout.write("sound"));
    }
    return p;
  };
  const events = new EventEmitter();
  const said = [];
  events.on("playing", (s) => said.push(s.playing));
  const r = new Radio({ events, start, patience: 300, sure: 1, find: async (q) => (q === "nothing" ? [] : ["silent", "good"].map((n) => ({ name: n, url: "https://x/" + n, tags: [], country: "" }))) });
  assert.equal((await r.play("jazz")).name, "good");
  assert.match((await r.play("nothing")).none, /no artist and no radio station/);
  started.at(-1)[1].emit("exit", 1);
  assert.equal(r.status().playing, false);
  assert.deepEqual(said, [true, false]);
});

test("what is installed is read from the computer, and narrowed by plain words", async () => {
  // The menu's own files, as a desktop has them: read now, each time.
  const dir = await mkdtemp(join(tmpdir(), "menu-"));
  const apps = join(dir, "share/applications");
  await mkdir(apps, { recursive: true });
  const entry = (file, lines) => writeFile(join(apps, file), `[Desktop Entry]\nType=Application\n${lines.join("\n")}\n\n[Desktop Action New]\nName=Not an app\n`);
  await entry("org.kde.gwenview.desktop", ["Name=Gwenview", "GenericName=Image Viewer", "Comment=A simple image viewer", "Categories=Qt;KDE;Graphics;Viewer;"]);
  await entry("org.kde.krita.desktop", ["Name=Krita", "GenericName=Digital Painting", "Comment=Digital Painting", "Categories=Qt;KDE;Graphics;2DGraphics;", "Keywords=paint;draw;"]);
  await entry("org.kde.dolphin.desktop", ["Name=Files", "GenericName=File Manager", "Categories=Qt;KDE;System;FileManager;"]);
  await entry("kitty.desktop", ["Name=kitty", "NoDisplay=true", "Categories=System;TerminalEmulator;"]);
  await entry("tlonix-web-soundcloud.desktop", ["Name=SoundCloud", "Comment=Music from the web", "Categories=AudioVideo;"]);
  await entry("gone.desktop", ["Name=Gone", "Hidden=true"]);
  const env = { XDG_DATA_HOME: join(dir, "home"), XDG_DATA_DIRS: join(dir, "share") };
  const here = await menuApps(env);

  const all = await installedApps({ apps: here });
  assert.deepEqual(all.apps.map((a) => a.name), ["Files", "Gwenview", "Krita", "SoundCloud"], "what the menu shows, by name; nothing hidden");
  assert.equal(all.count, 4);
  assert.deepEqual(all.apps[1], { name: "Gwenview", is: "Image Viewer", what: "A simple image viewer" });
  assert.equal(all.apps[3].web, true, "a window onto a site says so");

  const names = async (about) => (await installedApps({ about, apps: here })).apps.map((a) => a.name);
  assert.deepEqual(await names("photos"), ["Gwenview", "Krita"], "a kind of program, in the words people use");
  assert.deepEqual(await names("something to edit my photos"), ["Gwenview", "Krita"], "small words say nothing of a program");
  assert.deepEqual(await names("draw"), ["Krita"], "a program's own keywords");
  assert.deepEqual(await names("file manager"), ["Files"]);
  assert.deepEqual(await names("music"), ["SoundCloud"]);
  assert.deepEqual(await names("spreadsheet"), [], "nothing for it is said as nothing");

  // A program installed a moment ago is there the next time it is asked.
  await entry("org.blender.desktop", ["Name=Blender", "Comment=3D modelling", "Categories=Graphics;3DGraphics;"]);
  assert.ok((await installedApps({ about: "3d", apps: await menuApps(env) })).apps.some((a) => a.name === "Blender"));
  assert.equal((await installedApps({ apps: here, limit: 2 })).more, 2);
});

test("open: an installed app by its name; a web service is added and opened; nothing else", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apps-"));
  const ran = [];
  const start = (cmd, args) => (ran.push(args), setImmediate(() => p.emit("exit", 0)), p);
  const p = new EventEmitter();
  const apps = [{ name: "Dolphin", also: "File Manager", file: "/x/org.kde.dolphin.desktop" }];
  assert.equal((await openThing(await findToOpen("file manager", apps), { start })).opened, "Dolphin");
  assert.deepEqual(ran[0].slice(-3), ["kioclient", "exec", "/x/org.kde.dolphin.desktop"]);
  const cloud = await openThing(await findToOpen("soundcloud", apps), { start, dir });
  assert.equal(cloud.opened, "SoundCloud");
  assert.ok(cloud.added);
  assert.ok((await readdir(dir)).includes("tlonix-web-soundcloud.desktop"));
  assert.equal(await findToOpen("rm -rf", apps), null);
});

test("conversations are kept for this person alone, named by their first words, and can be deleted", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), "chats-")), "chats");
  const c = new Chats(dir);
  await Promise.all([c.add("a1", [{ id: "u1", role: "user", content: "play some jazz" }, { id: "a1", role: "assistant", content: "Playing." }]), c.add("a1", [{ id: "u2", role: "user", content: "louder" }])]);
  assert.equal((await c.list())[0].title, "play some jazz");
  assert.equal((await c.get("a1")).messages.length, 3);
  assert.equal((await stat(join(dir, "a1.json"))).mode & 0o777, 0o600);
  assert.match(before((await c.get("a1")).messages), /Person: play some jazz\nYou: Playing\.\nPerson: louder/);
  await assert.rejects(async () => c.get("../token"), /no such/);
  await c.remove("a1");
  assert.deepEqual(await c.list(), []);
});

test("a program kept out of the menu opens by its own name, after what the menu shows", async () => {
  const apps = [
    { name: "kitty", also: "Terminal emulator", hidden: true, file: "/a/kitty.desktop" },
    { name: "Files", also: "Files", hidden: true, file: "/a/old.desktop" },
    { name: "Files", also: "Dolphin", hidden: false, file: "/a/dolphin.desktop" },
  ];
  assert.equal((await findToOpen("kitty", apps)).file, "/a/kitty.desktop");
  assert.equal((await findToOpen("files", apps)).file, "/a/dolphin.desktop");
  assert.equal((await findToOpen("Dolphin", apps)).file, "/a/dolphin.desktop");
  assert.equal(await findToOpen("Terminal emulator", apps), null);
});

test("a new piece is written from a feeling, and nothing else that is made", async () => {
  const { makeWish } = await import("../shared/play.mjs");
  const { makeDoing } = await import("../server/doing.mjs");
  assert.equal(makeWish("make me something dark, with drum and bass beats"), "dark, with drum and bass beats");
  assert.equal(makeWish("compose a sad piano piece"), "sad piano piece");
  for (const no of ["make the text bigger", "make it darker", "write a letter", "make me a video with music", "make something bigger", "make me something to eat"]) assert.equal(makeWish(no), null, no);
  const ran = [];
  const start = (cmd, args) => (ran.push(args), { once: (ev, fn) => ev === "exit" && setImmediate(fn, 0) });
  const radio = { stop() {}, status: () => ({ playing: false }) };
  const has = (takesWords) => makeDoing({ radio, start, findRoom: async () => ({ path: "/x/tlonix-music", takesWords }) });
  assert.match((await has(true).atOnce("make me something dark")).text, /^I asked Klangy/);
  assert.deepEqual(ran.at(-1).slice(-3), ["/x/tlonix-music", "--make", "dark"]);
  ran.length = 0;
  assert.equal(await has(false).atOnce("make me something dark"), null);
  assert.equal(ran.length, 0);
});

test("music, and nothing more said: the World's own, without a window; words go to Klangy", async () => {
  const { makeDoing } = await import("../server/doing.mjs");
  const ran = [];
  const start = (cmd, args) => (ran.push(args), { once: (ev, fn) => ev === "exit" && setImmediate(fn, 0) });
  const radio = { stop() {}, status: () => ({ playing: false }), play: async () => ({ none: "no station" }) };
  const make = (world) => makeDoing({ radio, start, findRoom: async () => ({ path: "/x/tlonix-music", takesWords: true }), findWorld: async () => world });
  const last = () => ran.at(-1).slice(-2).join(" ");
  const d = make("/x/tlonix-world-music");
  assert.match((await d.play("")).said, /World's music/);
  assert.equal(last(), "/x/tlonix-world-music play");
  for (const [said, does] of [["stop", "pause"], ["resume", "play"], ["next", "next"]]) {
    await d.halt(said);
    assert.equal(last(), `/x/tlonix-world-music ${does}`, said);
  }
  // The radio has the room to itself.
  await d.play("jazz");
  assert.equal(last(), "/x/tlonix-world-music pause");
  // Klangy plays what was asked for, and then "music" stays with it.
  await d.play("calm piano");
  assert.deepEqual(ran.at(-1).slice(-3), ["/x/tlonix-music", "--play", "calm piano"]);
  await d.play("");
  assert.deepEqual(ran.at(-1).slice(-3), ["/x/tlonix-music", "--play", ""]);
  // An installation without the small player: Klangy, as before.
  await make(null).play("");
  assert.deepEqual(ran.at(-1).slice(-3), ["/x/tlonix-music", "--play", ""]);
});
