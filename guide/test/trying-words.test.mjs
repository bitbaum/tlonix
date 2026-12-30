// What Virgil reads of `tlonix try` (server/trying.mjs) is what the command
// says: its real sentences, taken from distro/pkgs/cli/try.sh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readTry } from "../server/trying.mjs";

test("the command still says it in these words", async (t) => {
  const sh = await readFile(new URL("../../distro/pkgs/cli/try.sh", import.meta.url), "utf8").catch(() => null);
  if (sh === null) return t.skip("only where the whole repository is");
  const sentences = [...sh.matchAll(/(?:echo|die) "([^"]*)"/g)].map((m) => m[1]);
  /** The sentence that starts like this, with its variables filled in. */
  const line = (start, fill = {}) => {
    const found = sentences.find((s) => s.startsWith(start));
    assert.ok(found, `the script no longer says "${start}"`);
    let out = found;
    for (const [name, value] of Object.entries(fill)) out = out.replaceAll("$" + name, value);
    assert.ok(!out.includes("$"), `a new variable in "${found}"`);
    return out;
  };
  const said = (...lines) => readTry(["steam: A store for games", ...lines].join("\n"));

  const all = "a closed program, something to be built, and 5.1 GiB";
  const asked = said(line("It is a closed program"), line("It is not ready made"), line("To download", { size: "5.1 GiB" }), "tlonix: " + line("nothing was started", { all }));
  assert.deepEqual([asked.about, asked.needs, asked.size, asked.notes.length], ["A store for games", all, "5.1 GiB", 2]);

  const ends = line("It ends when you close it");
  assert.equal(said(ends).open, true);
  assert.equal(said(ends, line("Gone again", { package: "kdePackages.kcalc" })).keep, "kdePackages.kcalc");
  assert.equal(said("tlonix: " + line("say what", { main: "yt-dlp", want: "yt-dlp" })).alone, "yt-dlp");
});
