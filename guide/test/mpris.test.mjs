// The desktop's own control and the media keys work for what Virgil plays.
// On a bus of its own: the person's desktop hears nothing of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { PassThrough } from "node:stream";
import dbus from "dbus-next";
import { call, getProp } from "../server/dbus.mjs";
import { announce, NAME } from "../server/mpris.mjs";
import { Radio } from "../server/radio.mjs";

const none = spawnSync("dbus-daemon", ["--version"]).error ? "no dbus-daemon here" : false;
test("title, artist, pause where it was, next and back, over the bus", { skip: none }, async (t) => {
  const daemon = spawn("dbus-daemon", ["--session", "--nofork", "--print-address"], { stdio: ["ignore", "pipe", "ignore"] });
  const address = String((await once(daemon.stdout, "data"))[0]).trim();
  const [mine, theirs] = [0, 1].map(() => dbus.sessionBus({ busAddress: address }));
  t.after(() => (mine.disconnect(), theirs.disconnect(), daemon.kill()));

  const asked = [];
  let heard; // the player of the sound: its end is the track's end
  const start = (cmd, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough(), kill: () => {} });
    if (cmd === "pw-cat") heard = p;
    if (cmd === "ffmpeg") (asked.push(args), setImmediate(() => p.stdout.write("sound")));
    return p;
  };
  const events = new EventEmitter();
  const radio = new Radio({ events, start, sure: 1, own: async () => ["One", "Two", "Three"].map((name) => ({ name, by: "Somebody", path: `/m/${name}.flac` })) });
  let raised = 0;
  announce(radio, events, { bus: () => mine, raise: () => raised++, log: (m) => assert.fail(m) });

  const P = [NAME, "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2.Player"];
  const get = (p) => getProp(...P, p, theirs);
  const until = async (status, title) => {
    for (let i = 0; i < 100; i++) {
      if ((await get("PlaybackStatus")) === status && (await get("Metadata"))["xesam:title"].value === title) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(`never ${status} ${title}`);
  };
  const press = (key) => call(...P, key, "", [], theirs);

  await radio.play("somebody");
  for (let i = 0; i < 100 && !(await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", "s", [NAME], theirs))[0]; i++) await new Promise((r) => setTimeout(r, 10));
  await until("Playing", "One");
  assert.deepEqual((await get("Metadata"))["xesam:artist"].value, ["Somebody"]);
  await press("Next");
  await until("Playing", "Two");
  await press("Previous");
  await until("Playing", "One");
  radio.began -= 42_000; // it has played for 42 seconds
  await press("PlayPause");
  await until("Paused", "One");
  await press("Pause"); // twice does no harm
  await press("PlayPause");
  await until("Playing", "One");
  const at = Number(asked.at(-1)[asked.at(-1).indexOf("-ss") + 1]);
  assert.ok(at >= 42 && at < 44, `goes on at ${at}`);
  await press("Next");
  await until("Playing", "Two");
  assert.ok(!asked.at(-1).includes("-ss"), "the next one starts at its beginning");
  // Paused, then Next: the new one from its beginning, also after another pause of nothing.
  radio.began -= 30_000;
  await press("PlayPause");
  await until("Paused", "Two");
  await press("Next");
  await until("Playing", "Three");
  assert.ok(!asked.at(-1).includes("-ss"), "Three starts at its beginning");
  // Each reaches its end by itself: the next one, and after the last one, silence.
  await press("Next");
  await until("Playing", "One");
  for (const [status, title] of [["Playing", "Two"], ["Playing", "Three"], ["Stopped", "Three"]]) {
    heard.emit("exit", 0);
    await until(status, title);
  }
  await press("Play");
  await until("Playing", "Three");
  assert.ok(!asked.at(-1).includes("-ss"), "what was heard to its end starts anew");
  await call(NAME, P[1], "org.mpris.MediaPlayer2", "Raise", "", [], theirs);
  assert.equal(raised, 1);
});
