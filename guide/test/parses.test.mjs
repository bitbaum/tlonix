// Every file Virgil runs is read by Node once, here: a name declared twice in
// the server ends him at start, and no other test opens that file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const guide = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(guide, "server"), { recursive: true })
  .filter((f) => f.endsWith(".mjs"))
  .map((f) => join(guide, "server", f));

test("every file of the server parses", () => {
  assert.ok(files.length > 10);
  for (const file of files) {
    const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(r.status, 0, `${file}\n${r.stderr}`);
  }
});
