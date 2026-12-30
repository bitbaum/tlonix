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
  const first = s.line.rec;
  assert.ok(first.open);
  s.mic.p.say(quiet, 21);
  await s.settle();
  assert.ok(s.line.rec !== first, "that take is over, and the next one has begun");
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

// ── a conversation: tapped, he answers and listens on ───────────────────────
function talkStand({ heard, answers = [], took = (w) => ({ text: "", rest: w }) }) {
  const mics = [];
  const now = {};
  const s = { mics, now, asked: [], handed: [], other: [], talks: [], quits: 0, took: [] };
  s.line = new Line({
    draw: (d) => void Object.assign(now, d),
    hear: async () => heard.shift() ?? "",
    take: async (w) => (s.took.push(w), took(w)),
    hand: async (w) => void s.handed.push(w),
    hush: { down: () => s.other.push("down"), up: () => s.other.push("up") },
    record: (o) => {
      const m = microphone();
      mics.push(m);
      return new Recording({ ...o, start: m.start, now: m.now });
    },
    ask: async (w) => (s.asked.push(w), await answers.shift()),
    quit: () => s.quits++,
    talk: (on) => s.talks.push(on),
  });
  s.settle = () => new Promise((r) => setTimeout(r, 20));
  s.say = async () => {
    mics.at(-1).p.say(loud, 5);
    mics.at(-1).p.say(quiet, 21);
    await s.settle();
  };
  s.tap = () => (s.line.press(), s.line.tap());
  return s;
}

test("a conversation: he answers on the line, listens again, and that is all ends it", async () => {
  const s = talkStand({ heard: ["which is the longest river", "and the second", "that's all, thanks"], answers: [{ text: "The Nile." }, { text: "The Amazon." }] });
  s.tap();
  await s.say();
  assert.deepEqual([s.now.words, s.now.note, s.now.show, s.mics.length], ["which is the longest river", "The Nile.", true, 2]);
  assert.ok(s.mics[0].p.killed && !s.mics[1].p.killed, "one microphone at a time");
  // The answer stands there until somebody speaks.
  s.mics[1].p.say(quiet, 5);
  assert.equal(s.now.note, "The Nile.");
  s.mics[1].p.say(loud, 5);
  assert.equal(s.now.note, "");
  s.mics[1].p.say(quiet, 21);
  await s.settle();
  assert.equal(s.now.note, "The Amazon.");
  await s.say();
  assert.deepEqual([s.asked.length, s.line.talk, s.line.rec, s.now.show, s.talks], [2, null, null, false, [true, false]]);
  assert.ok(s.mics.every((m) => m.p.killed), "no microphone stays open");
  assert.equal(s.other.at(-1), "up");
});

test("the last wish and the farewell in one sentence: done, and then over", async () => {
  const s = talkStand({ heard: ["darker, that is all"], took: () => ({ text: "Colours: light → dark.", done: true, rest: "" }) });
  s.tap();
  await s.say();
  assert.deepEqual([s.took, s.now.tone, s.line.rec, s.line.talk, s.mics.length], [["darker"], "gold", null, null, 1]);
  s.line.cancel();
});

test("the key ends it: at once while he listens, after the sentence while somebody speaks", async () => {
  const a = talkStand({ heard: ["hello"], answers: [{ text: "Hello." }] });
  a.tap();
  await a.say();
  a.line.press();
  await a.settle();
  assert.deepEqual([a.now.show, a.line.rec, a.mics[1].p.killed], [false, null, true]);
  const b = talkStand({ heard: ["darker"], took: () => ({ text: "Dark.", done: true, rest: "" }) });
  b.tap();
  b.mics[0].p.say(loud, 5);
  b.line.press();
  await b.settle();
  assert.deepEqual([b.took, b.now.note, b.line.rec, b.mics.length], [["darker"], "Dark.", null, 1]);
  b.line.cancel();
});

test("the key while he thinks: the answer is stopped and never shown", async () => {
  let come;
  const s = talkStand({ heard: ["a long question"], answers: [new Promise((r) => (come = r))] });
  s.tap();
  await s.say();
  assert.equal(s.now.thinking, true);
  s.line.press();
  assert.equal(s.quits, 1);
  come({ text: "Too late." });
  await s.settle();
  assert.notEqual(s.now.note, "Too late.");
  assert.deepEqual([s.line.rec, s.mics.length, s.now.show], [null, 1, false]);
});

test("a film in the room: three times nothing for him, and the microphone closes", async () => {
  const s = talkStand({ heard: ["where were you last night", "", "at the harbour"], answers: [{ aside: true }, { aside: true }] });
  s.tap();
  await s.say();
  assert.equal(s.now.words, "");
  await s.say();
  await s.say();
  assert.deepEqual([s.line.rec, s.line.talk, s.mics.length], [null, null, 3]);
  s.line.cancel();
});

test("nobody speaks: the microphone closes by itself", async () => {
  const m = microphone();
  let ended = 0;
  const r = new Recording({ start: m.start, now: m.now, patience: 30, ended: () => ended++ });
  m.p.say(quiet, 3);
  await new Promise((x) => setTimeout(x, 60));
  assert.deepEqual([ended, r.open, m.p.killed], [1, false, true]);
  const n = microphone();
  const spoken = new Recording({ start: n.start, now: n.now, patience: 30 });
  n.p.say(loud, 5);
  await new Promise((x) => setTimeout(x, 60));
  assert.equal(spoken.open, true);
  spoken.stop();
});

test("an error does not end the conversation, and a page opens the window", async () => {
  const s = talkStand({ heard: ["one", "two"], answers: [Promise.reject(new Error("offline"))], took: (w) => (w === "two" ? { text: "", page: { page: "models" }, rest: "" } : { text: "", rest: w }) });
  s.tap();
  await s.say();
  assert.deepEqual([s.now.note, s.mics.length], ["That did not work.", 2]);
  await s.say();
  assert.deepEqual([s.handed, s.mics.length], [["two"], 3]);
  s.line.cancel();
});

test("the key ends it while his words are at work: no model is asked, nothing opens", async () => {
  let come;
  const s = talkStand({ heard: ["remove Kdenlive and tell me a joke"], took: () => new Promise((r) => (come = r)) });
  s.tap();
  await s.say();
  s.line.press();
  come({ text: "", rest: "tell me a joke", yes: true });
  await s.settle();
  assert.deepEqual([s.asked, s.handed, s.line.talk], [[], [], null]);
});

test("locked: he says so and the microphone stays closed", async () => {
  const s = talkStand({ heard: ["lock the screen"], took: () => ({ text: "Locked.", done: true, away: true, rest: "" }) });
  s.tap();
  await s.say();
  assert.deepEqual([s.now.note, s.mics.length, s.line.talk, s.talks], ["Locked.", 1, null, [true, false]]);
});

test("a sentence that began to act and is ended goes back whole", async () => {
  const s = talkStand({ heard: [] });
  s.tap();
  let dropped = 0;
  s.line.early = { drop: async () => dropped++ };
  s.line.over();
  await s.settle();
  assert.equal(dropped, 1);
});
