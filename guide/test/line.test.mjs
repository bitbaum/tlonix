// The line, over a stand-in microphone and stand-in ears: what is shown when,
// and that a take always ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Line, stays } from "../server/line.mjs";
import { loudness, Recording, wav } from "../server/listen.mjs";

const loud = Buffer.alloc(3200, Buffer.from([0, 32, 0, 224])); // 100 ms, a tone
const quiet = Buffer.alloc(3200);

function microphone() {
  let t = 0;
  const p = new EventEmitter();
  p.stdout = new EventEmitter();
  p.kill = () => ((p.killed = true), p.emit("close", 0));
  p.say = (piece, times) => {
    for (let i = 0; i < times; i++) ((t += 100), p.stdout.emit("data", piece));
  };
  return { p, start: () => p, now: () => t };
}

function stand({ along = false, begin, heard = "darker", took = { text: "Colours: light → dark.", done: true, rest: "" }, where = { id: "w" } } = {}) {
  const mic = microphone();
  const now = {};
  const seen = [];
  const s = { mic, now, seen, handed: [], other: [], sounds: [] };
  s.line = new Line({
    draw: (d) => (Object.assign(now, d), seen.push(d)),
    hear: async (sound) => (s.sounds.push(sound), typeof heard === "function" ? heard() : heard),
    take: async (words, o) => ((s.took = [words, o]), took),
    hand: async (w) => void s.handed.push(w),
    front: async () => where,
    along: () => along,
    begin: () => begin ?? null,
    hush: { down: () => s.other.push("down"), up: () => s.other.push("up") },
    record: (o) => new Recording({ ...o, start: mic.start, now: mic.now }),
  });
  s.settle = () => new Promise((r) => setTimeout(r, 20));
  return s;
}

test("held, spoken, let go: gold, with what is now so", async () => {
  const s = stand();
  s.line.press();
  assert.equal(s.now.tone, "wait");
  await s.settle();
  assert.equal(s.now.hold, true);
  s.mic.p.say(loud, 5);
  assert.ok(s.now.level > 0);
  s.line.release();
  await s.settle();
  assert.ok(s.mic.p.killed, "the microphone is closed");
  assert.equal(s.sounds[0].toString("latin1", 0, 4), "RIFF");
  assert.equal(s.sounds[0].length, 44 + 5 * 3200);
  assert.deepEqual([s.now.words, s.now.tone, s.now.note, s.now.hold, s.now.thinking], ["darker", "gold", "Colours: light → dark.", false, false]);
  assert.deepEqual(s.took, ["darker", { front: { id: "w" }, take: undefined }]);
  assert.deepEqual(s.handed, []);
  s.line.cancel();
});

test("tapped: it ends when the talking does, and not in a short pause", async () => {
  const s = stand();
  s.line.press();
  s.line.tap();
  await s.settle();
  assert.equal(s.now.hold, false, "the keyboard is not kept");
  s.mic.p.say(loud, 5);
  s.mic.p.say(quiet, 10);
  s.mic.p.say(loud, 5);
  assert.ok(s.line.rec);
  s.mic.p.say(quiet, 21);
  await s.settle();
  assert.equal(s.line.rec, null);
  assert.equal(s.now.tone, "gold");
  s.line.cancel();
});

test("silence is not read, a dead microphone is said, Esc throws away", async () => {
  const a = stand();
  a.line.press();
  a.mic.p.say(quiet, 10);
  a.line.release();
  await a.settle();
  assert.deepEqual([a.now.words, a.sounds.length], ["I heard nothing.", 0]);
  const b = stand();
  b.line.press();
  b.mic.p.emit("error", new Error("ENOENT"));
  await b.settle();
  assert.equal(b.now.words, "No microphone gives any sound.");
  const c = stand();
  c.line.press();
  c.mic.p.say(loud, 5);
  c.line.cancel();
  await c.settle();
  assert.deepEqual([c.now.show, c.sounds.length, c.mic.p.killed], [false, 0, true]);
  a.line.cancel();
  b.line.cancel();
});

test("what is not plain goes to the window; a full screen keeps its keyboard", async () => {
  const s = stand({ heard: "who was Virgil", took: { text: "", rest: "who was Virgil" }, where: { id: "f", full: true } });
  s.line.press();
  await s.settle();
  assert.ok(!s.seen.some((d) => d.hold === true));
  s.mic.p.say(loud, 5);
  s.line.release();
  await s.settle();
  assert.deepEqual([s.now.tone, s.handed], ["white", ["who was Virgil"]]);
  s.line.cancel();
});

test("the words stand there while they are being said, only shown, and only if the ears can", async () => {
  const s = stand({ along: true });
  s.line.press();
  s.mic.p.say(loud, 5);
  await new Promise((r) => setTimeout(r, 160));
  assert.deepEqual([s.now.words, s.now.tone, s.took], ["darker", "grey", undefined]);
  const read = s.sounds.length;
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(s.sounds.length, read, "nothing new was said: nothing is read again");
  s.line.release();
  await s.settle();
  assert.deepEqual([s.now.tone, s.sounds.length], ["gold", read + 1]);
  s.line.cancel();
  const online = stand();
  online.line.press();
  online.mic.p.say(loud, 5);
  await new Promise((r) => setTimeout(r, 160));
  assert.equal(online.sounds.length, 0);
  online.line.cancel();
});

test("what is so already turns gold on the way; Esc takes it back, after the reading at work", async () => {
  const did = [];
  const s = stand({ along: true, begin: { take: "x", along: async () => (did.push("along"), 4), drop: async () => void did.push("drop") } });
  s.line.press();
  s.mic.p.say(loud, 5);
  await new Promise((r) => setTimeout(r, 160));
  assert.equal(s.now.so, 4);
  s.line.cancel();
  await new Promise((r) => setTimeout(r, 160));
  assert.deepEqual(did, ["along", "drop"]);
});

test("other sound goes down for a real take, not for a short press, and always comes back", async () => {
  const s = stand();
  s.line.press();
  s.line.release();
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(s.other, ["up"]);
  s.line.press();
  await new Promise((r) => setTimeout(r, 400));
  s.line.cancel();
  assert.deepEqual(s.other, ["up", "down", "up"]);
});

test("what could not be done is told, and is not gold", async () => {
  const s = stand({ took: { text: "The window: there is only one screen.", done: false, rest: "" } });
  s.line.press();
  s.mic.p.say(loud, 5);
  s.line.release();
  await s.settle();
  assert.deepEqual([s.now.tone, s.now.note], ["white", "The window: there is only one screen."]);
  s.line.cancel();
});

test("a late answer does not draw over the next take", async () => {
  let answer;
  const s = stand({ heard: () => new Promise((r) => (answer = r)) });
  s.line.press();
  s.mic.p.say(loud, 5);
  s.line.release();
  await s.settle();
  s.line.press();
  answer("darker");
  await s.settle();
  assert.deepEqual([s.now.words, s.now.tone], ["", "wait"]);
  s.line.cancel();
});

test("sound as a file, its loudness, and how long words stay", () => {
  assert.equal(wav(quiet).readUInt32LE(40), 3200);
  assert.ok(loudness(loud) > 0.2 && loudness(quiet) === 0);
  assert.equal(stays("x".repeat(500)), 7000);
});
