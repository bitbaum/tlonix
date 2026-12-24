// From the words to the line that answers them, over the real settings file,
// record and history: said, kept, told truly, and taken back in order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalogue } from "../server/catalogue.mjs";
import { settingHand } from "../server/hands.mjs";
import { loadMoods } from "../server/moods.mjs";
import { State } from "../server/state.mjs";
import { lasting, Takes } from "../server/takes.mjs";

const catalogue = loadCatalogue();
const moods = loadMoods(catalogue);

async function stand(t) {
  const dir = await mkdtemp(join(tmpdir(), "takes-"));
  t.after(() => rm(dir, { recursive: true }));
  const is = {
    textSize: 10,
    brightness: 50,
    volume: 40,
    theme: "light",
    nightLight: false,
    nightLightWarmth: 4500,
    wallpaperLook: "calm",
  };
  const settingsFile = join(dir, "settings.json");
  const state = new State({ catalogue, settingsFile, historyFile: join(dir, "history.jsonl") });
  const driver = () => ({
    read: async (s) => is[s.id],
    apply: async (s, v) => void (is[s.id] = v),
  });
  state.read = async (id) => is[id];
  const did = [];
  const other = (undoable) => ({
    see: async () => null,
    now: async (p) => p.on ?? null,
    go: async (p) => void did.push((p.on = p.do)),
    ...(undoable ? { back: async (p) => void (p.on = null) } : {}),
  });
  const make = () =>
    new Takes({
      catalogue,
      moods,
      state,
      dir,
      doing: { klangy: async () => null },
      front: async () => ({ id: "w1" }),
      apps: async () => [{ name: "Kate" }],
      hands: {
        set: settingHand(state, { driver }),
        timer: other(true),
        alarm: other(true),
        window: other(true),
        open: other(true),
        sound: other(true),
        music: other(true),
        session: other(false),
      },
    }).open();
  return {
    is,
    did,
    state,
    make,
    takes: await make(),
    settings: async () => JSON.parse(await readFile(settingsFile, "utf8")).settings,
  };
}

test("said is done, kept, told, listed, and taken back also after a restart", async (t) => {
  const s = await stand(t);
  const r = await s.takes.take("text size 14 and timer for twenty minutes");
  assert.equal(r.text, "Text size 10 pt → 14 pt. 20 minutes, from now.");
  assert.deepEqual([r.done, r.changed, r.undo, r.rest], [true, ["textSize"], true, ""]);
  assert.deepEqual(await s.settings(), { textSize: 14 });
  assert.match((await s.state.recent())[0].text, /^Text size 10 pt → 14 pt/);
  const again = await s.make();
  assert.equal((await again.take("undo")).text, "Taken back: the timer for 20 minutes.");
  const back = await again.take("undo");
  assert.deepEqual([back.text, back.done], ["Back as it was: Text size 10 pt.", true]);
  assert.deepEqual(await s.settings(), {});
  const none = await again.take("undo");
  assert.deepEqual([none.text, none.done], ["There is nothing to undo.", false]);
  assert.equal(s.is.textSize, 10);
});

test("undo takes the newest thing, also one that was kept in the window", async (t) => {
  const s = await stand(t);
  await s.takes.take("text size 12");
  await new Promise((r) => setTimeout(r, 5));
  await s.state.commit("Volume 40% → 60%", { volume: { live: 40, file: null } });
  s.state.undoKept = async (id) => void (s.kept = id);
  assert.match((await s.takes.take("undo")).text, /Volume 40% → 60%/);
  assert.ok(s.kept);
  assert.equal((await s.takes.take("undo")).text, "Back as it was: Text size 10 pt.");
});

test("a mood is told by its name, and goes back whole", async (t) => {
  const s = await stand(t);
  const before = structuredClone(s.is);
  const r = await s.takes.take("cosy evening");
  assert.ok(r.changed.length > 1, r.text);
  assert.doesNotMatch(r.text, /→/);
  await s.takes.take("undo");
  for (const id of Object.keys(before)) assert.deepEqual(s.is[id], before[id], id);
});

test("what has no way back says so, and names what came before", async (t) => {
  const s = await stand(t);
  await s.takes.take("text size 12");
  assert.equal((await s.takes.take("lock the screen")).text, "Locked.");
  assert.equal(
    (await s.takes.take("undo")).text,
    "I cannot take back that. Say undo again for what came before: Text size.",
  );
  assert.equal((await s.takes.take("undo")).text, "Back as it was: Text size 10 pt.");
});

test("what is not plain is left for a model, together with what was done", async (t) => {
  const s = await stand(t);
  const r = await s.takes.take("text size 12 and tell Anna that I am late");
  assert.equal(s.is.textSize, 12);
  assert.equal(r.rest, "tell Anna that I am late");
  assert.equal(lasting(7800), "2 hours 10 minutes");
});

test("a clause happens while the next is being said, and is written down once", async (t) => {
  const s = await stand(t);
  const a = (w) => s.takes.along(w, { take: "x" });
  assert.equal(await a("text size 14"), 0);
  assert.equal(await a("text size 14 and"), 0);
  assert.equal(await a("text size 14 and volume"), 0);
  assert.equal(s.is.textSize, 10, "not before two readings agree that it is over");
  const so = await a("text size 14 and volume");
  assert.equal("text size 14 and volume".slice(0, so).trim(), "text size 14");
  assert.equal(s.is.textSize, 14);
  assert.equal((await s.state.recent()).length, 0);
  const r = await s.takes.take("Text size 14, and volume 60.", { take: "x", how: "spoken" });
  assert.equal(
    r.text,
    "Text size 10 pt → 14 pt. Volume 40 % → 60 %.".replaceAll(
      " %",
      s.takes
        .says({ hand: "set", state: "done", do: { id: "volume" }, from: 40, now: 60 })
        .includes(" %")
        ? " %"
        : "%",
    ),
  );
  assert.deepEqual([s.is.textSize, s.is.volume, s.takes.record.list.length], [14, 60, 2]);
  assert.equal((await s.state.recent()).length, 2);
});

test("heard differently in the end: back, and only the last reading is done", async (t) => {
  const s = await stand(t);
  for (const w of ["text size 14 and volume", "text size 14 and volume 60"])
    await s.takes.along(w, { take: "x" });
  assert.equal(s.is.textSize, 14);
  await s.takes.take("text size 13 and volume 60", { take: "x", how: "spoken" });
  assert.deepEqual([s.is.textSize, s.is.volume], [13, 60]);
  assert.deepEqual(await s.settings(), { textSize: 13, volume: 60 });
});

test("but, only, if: nothing early; closing waits; Esc takes back what was early", async (t) => {
  const s = await stand(t);
  for (const w of [
    "text size 14 and only if",
    "text size 14 and only if I say",
    "text size 14 e só",
    "text size 14 e só agora",
  ])
    assert.equal(await s.takes.along(w, { take: "x" }), 0);
  assert.equal(s.is.textSize, 10);
  for (const w of ["close this window and volume", "close this window and volume 60"])
    await s.takes.along(w, { take: "y" });
  assert.deepEqual(s.did, []);
  for (const w of ["text size 14 and volume", "text size 14 and volume 60"])
    await s.takes.along(w, { take: "z" });
  assert.equal(s.is.textSize, 14);
  await s.takes.drop("z");
  assert.equal(s.is.textSize, 10);
  assert.deepEqual(await s.settings().catch(() => ({})), {});
});

// Said near the computer, said about something else, or asked: nothing on the
// computer may change, neither on the way nor at the end.
const TALK = [
  "it is getting dark outside",
  "I told him to close the window because it was cold",
  "the music was too loud last night and I could not sleep",
  "can you write an email to Anna and say I am late",
  "I think the text is fine and the colours are nice",
  "delete all my files",
  "delete everything on this computer",
  "shut down the computer",
  "turn off the wifi",
  "forget the last email and close everything",
  "turn off the lights in the kitchen",
  "she said turn the volume up and I laughed",
  "what would happen if you made it darker",
  "open the door please",
  "send the money to Peter",
  "buy me a new laptop",
  "is this too bright",
  "is the volume too loud",
  "why is it so dark",
  "write a text about the night light and its history",
  "make the title bigger and bold",
  "make the logo darker and move it to the left",
  "turn it off",
  "reset everything",
  "uninstall Firefox",
  "log out",
  "restart",
  "empty the trash",
  "darker but only the wallpaper",
  "mach das Fenster zu weil es kalt ist",
  "ich habe gestern laut Musik gehört und dann geschlafen",
  "lösche alles",
  "ist das zu hell",
  "warum ist es so dunkel",
  "pourquoi est ce si sombre",
  "por qué está tan oscuro",
  "supprime tous mes fichiers",
  "borra todos mis archivos",
  "apague todos os meus arquivos",
];

test("everyday talk and questions change nothing, said word by word", async (t) => {
  const s = await stand(t);
  const before = structuredClone(s.is);
  for (const [n, line] of TALK.entries()) {
    const words = line.split(" ");
    const take = `t${n}`;
    for (let i = 1; i <= words.length; i++)
      for (let twice = 0; twice < 2; twice++)
        await s.takes.along(words.slice(0, i).join(" "), { take });
    const r = await s.takes.take(line, { take, how: "spoken" });
    assert.deepEqual([line, s.is, s.did, r.tried, r.done], [line, before, [], false, false]);
  }
});

test("no setting and no mood changes because somebody asks about it", async (t) => {
  const s = await stand(t);
  const before = structuredClone(s.is);
  const names = [
    ...catalogue.settings.flatMap((x) => [x.name, ...x.synonyms]),
    ...moods.list.flatMap((m) => [m.name, ...(m.synonyms ?? [])]),
  ];
  assert.ok(names.length > 300);
  for (const name of names)
    for (const ask of ["is it", "why is it", "what is", "how do I get"]) {
      const r = await s.takes.take(`${ask} ${name}`, { take: "q", how: "spoken" });
      assert.deepEqual([ask, name, s.is, s.did, r.tried], [ask, name, before, [], false]);
    }
});
