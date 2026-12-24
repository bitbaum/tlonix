// What suits a computer, for computers of every kind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { facts, inWords, setupOffer, suggest, systemPart } from "../server/setup.mjs";
import { SystemChanges } from "../server/system.mjs";

const models = [{ id: "english", name: "English", download: 186e6, disk: 508e6 }];
const hears = (best = "english", more = {}) => ({ now: null, job: null, best, models, ...more });
const pc = (more = {}) => ({ memory: 16.1e9, threads: 8, free: 80e9, metered: false, chargeLimit: null, ...more });
const mind = (p) => ({ best: p.memory > 7e9 ? "small" : null, job: null, models: [{ id: "small", download: 1e9, disk: 1.1e9, here: false, right: 11, of: 16 }] });
const ids = (p, have = {}) => suggest(p, { speech: hears(), settings: {}, think: mind(p), thinking: false, ...have }).map((i) => i.id);

test("each kind of computer gets what suits it", () => {
  const table = [
    ["a laptop with 16 GB", pc({ chargeLimit: 100 }), {}, ["speech", "think", "chargeLimit"]],
    ["a desktop: no battery", pc(), {}, ["speech", "think"]],
    ["an old laptop, 4 GB", pc({ memory: 4.1e9, threads: 4 }), {}, ["light", "speech"]],
    ["two threads", pc({ threads: 2 }), {}, ["light", "speech"]],
    ["a full disk", pc({ free: 1e9 }), { speech: hears("online") }, ["online"]],
    ["the battery is limited already", pc({ chargeLimit: 80 }), {}, ["speech", "think"]],
    ["it hears and thinks already", pc(), { speech: hears("english", { now: "english" }), thinking: true }, []],
    ["speech is on its way", pc(), { speech: hears("english", { job: { id: "english" } }), thinking: true }, []],
    ["a model is on its way", pc(), { think: { ...mind(pc()), job: { id: "small" } } }, ["speech"]],
    ["Virgil may not change the system", pc({ memory: 2e9, chargeLimit: 100 }), { settings: null }, ["speech"]],
    ["the person chose 100% themselves", pc({ chargeLimit: 100 }), { settings: { chargeLimit: 100 }, thinking: true }, ["speech"]],
  ];
  for (const [what, p, have, want] of table) assert.deepEqual(ids(p, have), want, what);
});

test("nothing is downloaded over a phone without a tick, and online is never ticked", () => {
  const phone = suggest(pc({ metered: true }), { speech: hears(), settings: {}, think: mind(pc()), thinking: false });
  assert.deepEqual(phone.map((i) => i.on), [false, false]);
  assert.equal(suggest(pc(), { speech: hears("online"), settings: null, thinking: true })[0].on, false);
});

test("a model that is mostly wrong is offered, not ticked", () => {
  const one = (right) => suggest(pc(), { speech: null, settings: null, think: { best: "a", job: null, models: [{ id: "a", download: 1e9, disk: 1e9, here: false, right, of: 16 }] }, thinking: false })[0];
  assert.deepEqual([one(4).on, one(11).on], [false, true]);
  assert.match(one(4).why, /4 of 16/);
});

test("said once for the same suggestions, and not for going online", () => {
  const offer = setupOffer([{ id: "light" }, { id: "speech" }]);
  assert.equal(offer[0].id, "setup:light+speech");
  assert.match(offer[0].text, /2 things/);
  assert.deepEqual(setupOffer([{ id: "online", open: "speech" }]), []);
  assert.equal(systemPart(["speech"]), null);
});

test("the machine is read from the machine, and said as it is sold", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guide-setup-"));
  try {
    await mkdir(join(dir, "BAT0"));
    await writeFile(join(dir, "BAT0/charge_control_end_threshold"), "100\n");
    const got = await facts({ dir, sysfs: dir });
    assert.equal(got.chargeLimit, 100);
    assert.ok(got.threads > 0 && got.memory > 0 && got.free > 0);
    assert.equal((await facts({ dir, sysfs: join(dir, "none") })).chargeLimit, null);
    assert.match(inWords(pc({ memory: 16124166144 })), /^16 GB/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("one yes is one change to the system, and keeps what was there", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guide-setup-"));
  try {
    await writeFile(join(dir, "flake.nix"), "{ systemSettings = ./tlonix.json; }\n");
    await writeFile(join(dir, "tlonix.json"), JSON.stringify({ packages: ["krita"] }));
    const state = { setting: () => ({ id: "chargeLimit", type: "number", min: 60, max: 100, step: 5 }) };
    const system = new SystemChanges({ state, flakeDir: dir, host: "test", workDir: join(dir, "work"), systemFile: "tlonix.json", localModel: "small" });
    const p = await system.proposeSetup(systemPart(["light", "speech", "localModel", "chargeLimit"]));
    assert.deepEqual(JSON.parse(p.after), { packages: ["krita"], light: true, ai: { local: true }, chargeLimit: 80 });
    assert.match(p.sentence, /lighter desktop, run a small AI model .* and stop charging the battery at 80%/);
    assert.equal(await readFile(join(dir, "tlonix.json"), "utf8"), JSON.stringify({ packages: ["krita"] }));
    await assert.rejects(() => system.proposeSetup({}), /already the setup/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
