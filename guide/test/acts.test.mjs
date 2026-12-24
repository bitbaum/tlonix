// The record of what Virgil did: whatever happens in between (a change by
// hand, a crash at any moment, Undo), it says what is so, and nobody's own
// change is ever overwritten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, appendFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Acts, fileStore } from "../server/acts.mjs";

/** A computer of five values. crash: fall at the n-th step from now. */
function computer() {
  const is = { a: 0, b: 0, c: 0, d: 0, e: 0 };
  const c = { is, crash: 0, dead: false };
  const step = async () => {
    await null;
    if (c.dead) return new Promise(() => {}); // the service is gone: nothing goes on
    if (c.crash && --c.crash === 0) {
      c.dead = true;
      c.fell();
      return new Promise(() => {});
    }
  };
  c.hands = () => ({
    set: {
      lane: (p) => p.do.id,
      see: async (p) => (await step(), is[p.do.id]),
      now: async (p) => (await step(), is[p.do.id]),
      aim: (p) => p.do.to,
      go: async (p) => {
        await step();
        is[p.do.id] = p.do.to;
        await step();
      },
      back: async (p) => {
        await step();
        is[p.do.id] = p.was;
        await step();
      },
    },
  });
  c.store = () => {
    const lines = (c.lines ??= []);
    return {
      load: async () => [...new Map(lines.map((l) => JSON.parse(l)).map((a) => [a.id, a])).values()],
      write: async (a) => {
        await step();
        lines.push(JSON.stringify(a));
        await step();
      },
    };
  };
  c.start = () => ((c.dead = false), new Acts({ hands: c.hands(), store: c.store() }).open());
  return c;
}

function dice(seed) {
  let s = seed + 1;
  return (n) => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)), ((s ^= s >>> 16) >>> 0) % n);
}

test("1,000 random runs: the record is the computer, and no change by hand is overwritten", async () => {
  let crashes = 0;
  let undone = 0;
  let stayed = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const d = dice(seed * 7919);
    const c = computer();
    let acts = await c.start();
    let fresh = 1; // values are never used twice, so a coincidence cannot hide a fault
    const mine = {}; // id -> what the person set by hand, until Virgil is asked to change it
    const ids = Object.keys(c.is);
    const check = (what) => {
      const seen = new Set();
      for (const a of [...acts.list].reverse())
        for (const p of [...a.parts].reverse()) {
          if (seen.has(p.do.id) || !["done", "back", "same"].includes(p.state)) continue;
          seen.add(p.do.id);
          assert.ok(p.state !== "doing" && p.state !== "undoing", `run ${seed}: nothing is left open`);
          if (p.state === "done" && !(p.do.id in mine)) assert.equal(c.is[p.do.id], p.now, `run ${seed}, ${what}: ${p.do.id}`);
        }
      for (const [id, v] of Object.entries(mine)) assert.equal(c.is[id], v, `run ${seed}, ${what}: the person's own ${id}`);
    };
    for (let n = 0; n < 30; n++) {
      const roll = d(10);
      if (roll === 0) {
        const id = ids[d(5)];
        c.is[id] = mine[id] = `hand${fresh++}`;
        continue;
      }
      const crash = d(6) === 0;
      let work;
      if (roll < 7) {
        const parts = [...new Set([ids[d(5)], ids[d(5)], ids[d(5)]].slice(0, 1 + d(3)))].map((id) => ({ hand: "set", do: { id, to: `v${fresh++}` } }));
        work = () => {
          for (const p of parts) delete mine[p.do.id];
          return acts.do({ take: `t${n >> 2}`, parts });
        };
        if (crash) {
          // Cut off half way: whichever of the two it is, the record has to know.
          const before = Object.fromEntries(parts.map((p) => [p.do.id, c.is[p.do.id]]));
          const hands = { ...mine };
          await fall(c, 1 + d(14), work);
          for (const p of parts) if (c.is[p.do.id] === before[p.do.id] && p.do.id in hands) mine[p.do.id] = hands[p.do.id];
          crashes++;
          acts = await c.start();
          check("after a crash");
          continue;
        }
      } else work = () => acts.undo(roll === 9 ? { take: `t${n >> 2}` } : {}).then((r) => ((undone += r.act ? 1 : (r.acts?.length ?? 0)), (stayed += r.left?.length ?? 0)));
      if (crash) {
        await fall(c, 1 + d(8), work);
        crashes++;
        acts = await c.start();
      } else await work();
      check(roll < 7 ? "an act" : "an undo");
    }
  }
  assert.ok(crashes > 3000 && undone > 5000 && stayed > 300, `the runs were worth something: ${crashes} crashes, ${undone} undone, ${stayed} left alone`);
});

/** Run something until it is over or the service falls. */
async function fall(c, at, work) {
  c.crash = at;
  await Promise.race([new Promise((r) => (c.fell = r)), work()]);
  c.crash = 0;
  c.dead = true;
  await null;
}

test("without a change by hand, undoing everything leads to where it began", async () => {
  const c = computer();
  const acts = await c.start();
  for (let i = 1; i <= 40; i++) await acts.do({ parts: [{ hand: "set", do: { id: "abcde"[i % 5], to: i } }, { hand: "set", do: { id: "abcde"[(i * 3) % 5], to: -i } }].slice(0, i % 5 === (i * 3) % 5 ? 1 : 2) });
  while ((await acts.undo()).act);
  assert.deepEqual(c.is, { a: 0, b: 0, c: 0, d: 0, e: 0 });
});

test("undo is always the newest thing, and says when it has no way back", async () => {
  const c = computer();
  const hands = { ...c.hands(), sent: { see: async () => null, now: async () => "sent", go: async () => {} } };
  const acts = await new Acts({ hands, store: c.store() }).open();
  await acts.do({ text: "louder", parts: [{ hand: "set", do: { id: "a", to: 5 } }] });
  await acts.do({ text: "lock", parts: [{ hand: "sent", do: {} }] });
  const r = await acts.undo();
  assert.equal(r.cannot.text, "lock");
  assert.equal(r.before.text, "louder");
  assert.equal(c.is.a, 5); // no older one was taken silently
  await acts.letGo(r.cannot);
  assert.equal((await acts.undo()).act.text, "louder");
  assert.equal(c.is.a, 0);
  assert.deepEqual(await acts.undo(), {});
});

test("what changed nothing is not in the way of Undo, and what failed is put back", async () => {
  const c = computer();
  const hands = c.hands();
  const go = hands.set.go;
  hands.set.go = async (p) => {
    if (p.do.to === "half") {
      c.is[p.do.id] = "broken";
      throw new Error("no such thing");
    }
    return go(p);
  };
  const acts = await new Acts({ hands, store: c.store() }).open();
  await acts.do({ text: "one", parts: [{ hand: "set", do: { id: "a", to: 1 } }] });
  assert.equal((await acts.do({ parts: [{ hand: "set", do: { id: "a", to: 1 } }] })).parts[0].state, "same");
  const f = await acts.do({ parts: [{ hand: "set", do: { id: "b", to: "half" } }, { hand: "set", do: { id: "c", to: 3 } }] });
  assert.deepEqual(f.parts.map((p) => [p.state, p.error]), [["failed", "no such thing"], ["done", undefined]]);
  assert.deepEqual([c.is.b, c.is.c], [0, 3]);
  await acts.undo();
  assert.equal((await acts.undo()).act.text, "one");
});

test("the file survives a line cut off by the power, and stays short", async () => {
  const dir = await mkdtemp(join(tmpdir(), "acts-"));
  try {
    const path = join(dir, "state", "acts.jsonl");
    const c = computer();
    let acts = await new Acts({ hands: c.hands(), store: fileStore(path) }).open();
    for (let i = 1; i < 6; i++) await acts.do({ text: `t${i}`, parts: [{ hand: "set", do: { id: "a", to: i } }] });
    await appendFile(path, '{"id":"cut","par');
    acts = await new Acts({ hands: c.hands(), store: fileStore(path) }).open();
    assert.equal(acts.newest().text, "t5");
    await acts.undo();
    assert.equal(c.is.a, 4);
    acts = await new Acts({ hands: c.hands(), store: fileStore(path) }).open();
    assert.equal(acts.newest().text, "t4"); // the undo was written, on a line of its own
  } finally {
    await rm(dir, { recursive: true });
  }
});
