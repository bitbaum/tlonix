// Ask or act, Stop, and the speak shortcut's entry path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { choicesFromApps, decide, undoWish } from "../shared/decide.mjs";
import { searchApps, withChoices } from "../server/apps.mjs";
import { transcribe, voiceReady } from "../server/voice.mjs";

const soundcloud = choicesFromApps(withChoices(searchApps("SoundCloud", { limit: 3 })));

test("undo the last thing is an act, by typing or by voice", () => {
  assert.equal(undoWish("undo the last thing"), true);
  assert.equal(undoWish("Undo that"), false);
  assert.equal(decide("undo the last thing").kind, "act");
  assert.equal(decide("undo the last thing").action, "undo");
});

test("play and stop act at once", () => {
  assert.equal(decide("play some jazz").kind, "act");
  assert.equal(decide("stop the music").action, "stop");
});

test("download SoundCloud asks, with real ways and something else", () => {
  const d = decide("download SoundCloud", { choices: soundcloud, here: false });
  assert.equal(d.kind, "ask");
  assert.ok(d.options.length >= 3 && d.options.length <= 5);
  assert.ok(d.options.some((o) => /SoundCloud/.test(o.label)));
  assert.ok(d.options.some((o) => o.label === "Nuclear"));
  assert.equal(d.options.at(-1).label, "Something else");
  assert.match(d.line, /Asking/);
});

test("open SoundCloud acts when it is already here", () => {
  const d = decide("open SoundCloud", { choices: soundcloud, here: true });
  assert.equal(d.kind, "act");
  assert.equal(d.action, "open");
});

test("installing one named app asks, because it needs a password", () => {
  const telegram = choicesFromApps(searchApps("Telegram", { limit: 1 }));
  const d = decide("install Telegram", { choices: telegram });
  assert.equal(d.kind, "ask");
  assert.match(d.question, /password/);
});

test("a setting in plain words is left to the fast path", () => {
  assert.equal(decide("bigger text").kind, "pass");
});

test("the speak shortcut is Meta+Alt+Space, and typing stays Meta+Space", () => {
  const kwin = readFileSync(new URL("../shell/kwin-guide.js", import.meta.url), "utf8");
  const main = readFileSync(new URL("../server/main.mjs", import.meta.url), "utf8");
  const nix = readFileSync(new URL("../../distro/modules/tlonix.nix", import.meta.url), "utf8");
  assert.match(kwin, /Listen/);
  assert.match(main, /Meta\+Alt\+Space/);
  assert.match(main, /\/api\/listen/);
  assert.match(nix, /listenShortcut/);
  assert.match(nix, /Meta\+Space/);
});

test("Stop cancels a transcription and a listen", async () => {
  const main = readFileSync(new URL("../server/main.mjs", import.meta.url), "utf8");
  assert.match(main, /hear\?\.abort/);
  assert.match(main, /listenWanted = false/);
  await assert.rejects(() => transcribe(Buffer.from("x"), { model: null, workDir: "/tmp", env: {} }), /no speech model/);
});

test("speech stays on this machine unless a cloud address and key are both set", () => {
  assert.equal(voiceReady({}), false);
  assert.equal(voiceReady({ TLONIX_GUIDE_WHISPER_MODEL: "/m.bin" }), true);
  assert.equal(voiceReady({ TLONIX_GUIDE_VOICE_CLOUD_URL: "https://example.invalid", TLONIX_GUIDE_VOICE_CLOUD_KEY: "k" }), true);
  assert.equal(voiceReady({ TLONIX_GUIDE_VOICE_CLOUD_URL: "https://example.invalid" }), false);
});
