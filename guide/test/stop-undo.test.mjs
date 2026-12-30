// Taking things back: "undo that", and a build that is stopped half way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { undoWish } from "../shared/play.mjs";
import { SystemChanges } from "../server/system.mjs";

test("the words that take back the last change, and words that only look like them", () => {
  for (const t of ["undo", "Undo that", "undo the last thing", "please undo my last change", "take that back", "put it back."]) assert.ok(undoWish(t), t);
  for (const t of ["undo send in Thunderbird", "how do I undo a commit?", "put the panel back at the top", "take a picture", ""]) assert.ok(!undoWish(t), t);
});

test("a build can be stopped: the file is as it was and nothing waits for a password", async () => {
  const dir = await mkdtemp(join(tmpdir(), "guide-stop-"));
  const path = process.env.PATH;
  try {
    const bin = join(dir, "bin");
    const flake = join(dir, "flake");
    await mkdir(bin);
    await mkdir(flake);
    // A nix that builds until it is told to stop.
    await writeFile(join(bin, "nix"), "#!/bin/sh\n[ \"$1\" = build ] || exit 0\necho building >&2\nexec sleep 20\n");
    await chmod(join(bin, "nix"), 0o755);
    process.env.PATH = `${bin}:${path}`;
    await writeFile(join(flake, "flake.nix"), "{ }\n");
    const file = join(flake, "a.nix");
    await writeFile(file, "before\n");
    execFileSync("git", ["init", "-q", flake]);
    const system = new SystemChanges({ state: {}, flakeDir: flake, host: "test", workDir: join(dir, "work"), events: new EventEmitter() });
    const p = { id: "12345678-stop", kind: "edit", status: "proposed", sentence: "", lines: "", files: [{ path: file, rel: "a.nix", before: "before\n", after: "after\n" }], file: "a.nix" };
    system.proposals.set(p.id, p);
    const built = system.build(p.id);
    for (let i = 0; i < 100 && !p.child; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(await readFile(file, "utf8"), "after\n");
    await system.cancel(p.id);
    await built;
    assert.equal(p.status, "cancelled");
    assert.equal(await readFile(file, "utf8"), "before\n");
    assert.equal(system.proposals.has(p.id), false);
  } finally {
    process.env.PATH = path;
    await rm(dir, { recursive: true, force: true });
  }
});
