// "Let me try Blender": opened without being installed, a yes before anything large.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTry, Trying, tryWish } from "../server/trying.mjs";

test("a program of the catalogue is meant, and nothing else", () => {
  for (const s of ["let me try Blender", "Can I try out Blender first?", "Virgil, I want to try Blender without installing it", "try Blender without installing it", "ich möchte Blender ausprobieren", "lass mich Blender mal testen", "je voudrais essayer Blender", "quiero probar Blender", "quero experimentar Blender"]) assert.equal(tryWish(s)?.attr, "blender", s);
  for (const s of ["try again", "let me try again", "try the lake", "let me try another World", "ich möchte Blender", "install Blender", "try", "let me try something calmer"]) assert.equal(tryWish(s), null, s);
});

const HEAD = "blender: 3D Creation/Animation/Publishing System\n";
test("what the command says is read, and what the program itself says is not", () => {
  assert.deepEqual({ ...readTry(`${HEAD}To download: 1.3 GiB.\ntlonix: nothing was started: that is 1.3 GiB. Pass --yes to say yes to it.\n`) }, { open: false, about: "3D Creation/Animation/Publishing System", size: "1.3 GiB", notes: [], needs: "1.3 GiB", alone: undefined, error: "", keep: undefined });
  const open = readTry(`${HEAD}Everything it needs is here already.\nIt ends when you close it.\ntlonix: nothing was started: that is a trick. Pass --yes\n`);
  assert.equal(open.open, true);
  assert.equal(open.needs, undefined);
  assert.match(readTry("tlonix: there is no program called 'x' in nixpkgs.").error, /^there is no program/);
  assert.equal(readTry("tlonix: say what yt-dlp should do: tlonix try yt-dlp -- …").alone, "yt-dlp");
  assert.equal(readTry(`${HEAD}It ends when you close it.\nGone again. To keep it: tlonix virgil install kdePackages.kcalc\n`).keep, "kdePackages.kcalc");
});

/** `tlonix try` played by the test: each start gets the next of these texts, and ends when told. */
async function stand(t, texts) {
  const dir = await mkdtemp(join(tmpdir(), "trying-"));
  t.after(() => rm(dir, { recursive: true }));
  const calls = [];
  const start = (cmd, args) => {
    const p = Object.assign(new EventEmitter(), { cmd, args });
    calls.push(p);
    if (cmd === "systemd-run") void writeFile(args.find((a) => a.startsWith("StandardError=")).replace(/^StandardError=truncate:/, ""), texts.shift());
    return p;
  };
  const trying = new Trying({ start, dir, has: async () => true, every: 5 });
  const until = async (status) => {
    for (let i = 0; i < 200; i++) {
      if (trying.list()[0]?.status === status) return trying.list()[0];
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.fail(`never ${status}: ${JSON.stringify(trying.list())}`);
  };
  return { trying, calls, until, dir };
}

test("large: nothing until the yes; then it opens, ends, and can be kept", async (t) => {
  const { trying, calls, until, dir } = await stand(t, [`${HEAD}To download: 1.3 GiB.\ntlonix: nothing was started: that is 1.3 GiB. Pass --yes to say yes to it.\n`, `${HEAD}To download: 1.3 GiB.\nIt ends when you close it.\n`]);
  const r = await trying.begin("Blender");
  assert.match(r.line, /nothing is installed/);
  await until("loading");
  assert.ok(!calls[0].args.includes("--yes"));
  calls[0].emit("exit", 1);
  assert.equal((await until("asks")).line, "1.3 GiB");
  assert.match((await trying.begin("blender")).line, /waits for your yes/);
  assert.equal(calls.length, 1);
  trying.answer(r.id, true);
  await until("open");
  assert.equal(calls[1].args.at(-1), "--yes");
  assert.throws(() => trying.answer(r.id, true), /already/);
  calls[1].emit("exit", 0);
  assert.equal((await until("over")).attr, "blender");
  trying.close(r.id);
  assert.deepEqual(trying.list(), []);
  await new Promise((x) => setTimeout(x, 30));
  assert.deepEqual(await readdir(dir), []);
});

test("no: nothing starts. Stop: what is being fetched stops, an open window stays", async (t) => {
  const { trying, calls, until } = await stand(t, [`${HEAD}To download: 20 MiB.\n`, `${HEAD}It ends when you close it.\n`]);
  const a = await trying.begin("blender");
  await until("loading");
  trying.close(a.id);
  assert.deepEqual([calls[1].cmd, ...calls[1].args], ["systemctl", "--user", "stop", `tlonix-try-${a.id}`]);
  calls[0].emit("exit", 1);
  const b = await trying.begin("blender");
  await until("open");
  trying.close(b.id);
  assert.equal(calls.length, 3);
  calls[2].emit("exit", 0);
  await assert.rejects(trying.begin("--yes"), /not the name/);
  await assert.rejects(new Trying({ has: async () => null }).begin("blender"), /tlonix command/);
});
