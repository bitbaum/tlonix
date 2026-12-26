// How finely the Worlds are drawn, as the desktops of one shell agree on it
// (distro/pkgs/sky/package/contents/ui/desks.js).
//   node levels.mjs <desks.js>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(process.argv[2], "utf8").replace(/^\.pragma library$/m, "");
const names = ["LEVELS", "calmTier", "setCalmTier", "mayBeFiner", "refused", "learnt", "remember", "size", "largest", "leave", "manages", "managedBy"];
const shell = () => new Function(`${source}\nreturn { ${names.join(", ")} };`)();
const HOUR = 3600000;

{
  const d = shell();
  assert.ok(d.LEVELS.every((l, i) => i === 0 || (l.pixels > d.LEVELS[i - 1].pixels && l.work >= d.LEVELS[i - 1].work)), "each level is finer than the one before");
  // One step, and every screen has it.
  assert.equal(d.calmTier("lake", 2), 2);
  d.setCalmTier("lake", 1, 0);
  assert.equal(d.calmTier("lake", 2), 1);
  assert.equal(d.calmTier("babel", 1), 1, "another World is another matter");
  // What was too much is not asked for again within the hour, so that nothing goes to and fro.
  assert.equal(d.mayBeFiner("lake", 2, HOUR / 2), false);
  assert.equal(d.mayBeFiner("lake", 2, HOUR * 1.1), true);
  d.refused("babel", 3, 0);
  assert.equal(d.calmTier("babel", 1), 2, "refused at 3 means that 2 stands");
  // The next start begins where this one ended; nonsense is not believed.
  const next = shell();
  next.remember(d.learnt());
  assert.equal(next.calmTier("lake", 2), 1);
  for (const nonsense of ["", "{", '{"lake":{"tier":9}}', '{"lake":{}}', "null", "[]"]) {
    const s = shell();
    s.remember(nonsense);
    assert.equal(s.calmTier("lake", 2), 2, nonsense);
  }
}
{
  // The largest screen asks for all: what it can do, the others can.
  const d = shell();
  d.size("desk 1", "lake", 1000);
  d.size("desk 2", "lake", 3000);
  d.size("desk 3", "babel", 9000);
  assert.deepEqual(["desk 1", "desk 2", "desk 3"].map(d.largest), [false, true, true]);
  d.leave("desk 2");
  assert.equal(d.largest("desk 1"), true, "a screen that was unplugged asks for nobody");
}
{
  // One bad moment does not outvote a screen that has just managed the same.
  const d = shell();
  d.size("desk 1", "lake", 1000);
  d.size("desk 2", "lake", 2000);
  assert.equal(d.managedBy("desk 1", "lake", 1, 0), false, "nobody has measured yet");
  d.manages("desk 2", "lake", 1, 0);
  assert.equal(d.managedBy("desk 1", "lake", 1, 60000), true);
  assert.equal(d.managedBy("desk 1", "lake", 2, 60000), false, "a finer tier is another question");
  assert.equal(d.managedBy("desk 1", "babel", 1, 60000), false, "and so is another World");
  assert.equal(d.managedBy("desk 2", "lake", 1, 60000), false, "nobody vouches for himself");
  assert.equal(d.managedBy("desk 1", "lake", 1, 130000), false, "long ago");
  d.manages("desk 1", "lake", 1, 60000);
  assert.equal(d.managedBy("desk 2", "lake", 1, 61000), false, "a smaller screen cannot vouch for a larger one");
}
console.log("levels: ok");
