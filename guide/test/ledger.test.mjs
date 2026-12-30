// Every address Virgil's own code names is in the ledger (distro/README.md,
// "What talks to the network"). distro/tests holds it for the finished system,
// half an hour later; this says so while it is being written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const rules = join(root, "distro/tests/default.nix");

test("no address outside the ledger", { skip: !existsSync(rules) && "the distribution is not beside it here" }, () => {
  const files = ["server", "shared", "shell"].flatMap((d) => readdirSync(join(root, "guide", d), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)));
  const named = new Set();
  for (const f of [...files, join(root, "guide/catalogue.json")]) for (const [a] of readFileSync(f, "utf8").matchAll(/https?:\/\/[^"\s<>`'$]+/g)) named.add(a.replace(/^(https?:\/\/[^/?]+).*/s, "$1"));
  const told = readFileSync(rules, "utf8").split("> guide-hosts")[1].split("> guide-expected")[0].match(/"https?:[^"]+"/g).map((a) => a.slice(1, -1));
  assert.deepEqual([...named].sort(), told.sort());
  const ledger = readFileSync(join(root, "distro/README.md"), "utf8");
  for (const a of told) if (!/127\.0\.0\.1|localhost/.test(a)) assert.ok(ledger.includes(new URL(a).host), `${a} is not explained in distro/README.md`);
});
