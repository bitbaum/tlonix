// This computer on the person's page at tlonix.com: looked up, and joined from
// the window. The real command is tried in distro/tests/account.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { inWords, TlonixHere, tlonixWish } from "../server/tlonixhere.mjs";
import { makeDoing } from "../server/doing.mjs";
import { runTool } from "../server/model/tools.mjs";

function stand({ linked = false, says = "\nYour browser opens with this code filled in:\n\n    BCDF-2345\n\nPress the button there.\nPicture: data:image/svg+xml;base64,PHN2Zz4=\nIt is good for 10 minutes.\n" } = {}) {
  const s = { linked, started: [], told: [] };
  s.tlonix = new TlonixHere({
    patience: 200,
    changed: (v) => s.told.push(v),
    find: async () => "/bin/tlonix",
    run: async () => JSON.stringify({ linked: s.linked, ...(s.linked ? { name: "Laptop" } : {}) }),
    start: (cmd, args) => {
      s.started.push(args.join(" "));
      const p = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: () => p.emit("close", null) });
      s.end = (code) => p.emit("close", code);
      setImmediate(() => (says ? p.stdout.emit("data", says) : p.emit("close", 1)));
      return p;
    },
  });
  return s;
}

test("the page opens with the code, asking twice starts nothing twice, and the yes there is noticed", async () => {
  const s = stand();
  assert.match(inWords(await s.tlonix.view()), /not on your account/);
  const first = await s.tlonix.connect();
  assert.match(first.said, /BCDF-2345/);
  assert.equal(first.picture, undefined, "a picture is for the window, not for a model");
  assert.match(s.told.at(-1).picture, /^data:image\/svg/);
  assert.match((await s.tlonix.connect()).said, /BCDF-2345/);
  assert.deepEqual(s.started, ["account link --window"]);
  s.linked = true;
  s.end(0);
  assert.match(inWords(await s.tlonix.view()), /is on your account at tlonix\.com, as "Laptop"/);
});

test("on the account already: nothing is started; no code: said as it is, and it can be tried again", async () => {
  const on = stand({ linked: true });
  assert.match((await on.tlonix.connect()).said, /nothing more to do/);
  assert.deepEqual(on.started, []);
  const off = stand({ says: "" });
  await assert.rejects(() => off.tlonix.connect(), /nothing was linked/);
  assert.equal((await off.tlonix.view()).code, undefined);
});

test("plain words are acted on at once; Loki's are not ours, and questions about how are a model's", async () => {
  for (const w of ["link this computer", "link this computer to my account", "Hey Virgil, can you link my laptop to my Tlonix account?", "connect this computer to tlonix.com"]) assert.equal(tlonixWish(w), "connect", w);
  assert.equal(tlonixWish("is this computer linked to my account?"), "ask");
  for (const w of ["link this computer to my loki account", "don't link this computer to my account", "how do I link this computer to my account"]) assert.equal(tlonixWish(w), null, w);
  const s = stand();
  assert.match((await makeDoing({ radio: {}, tlonix: s.tlonix }).atOnce("link this computer to my account")).text, /BCDF-2345/);
});

test("for another program, or after strange text was read, the person says yes first", async () => {
  const s = stand();
  const go = (more) => runTool("tlonix_here", { action: "connect" }, { tlonix: s.tlonix, confirm: async () => false, ...more });
  await assert.rejects(() => go({ outside: () => true }), /did not say yes/);
  await assert.rejects(() => go({ reading: { gate() {}, strange: true } }), /did not say yes/);
  assert.deepEqual(s.started, []);
  assert.match((await go({})).said, /BCDF-2345/);
});
