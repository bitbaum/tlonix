// What is installed has the packages of `dependencies` and nothing else. The
// other tests run in the folder, where every package is there, so a service
// that cannot start once installed passed them all (2026-12-25).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), "utf8");
const scripts = (dir) => readdirSync(at(dir), { recursive: true }).filter((f) => f.endsWith(".mjs")).map((f) => `${dir}/${f}`);
const packagesOf = (path) =>
  [...read(path).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([@a-z][\w@./:-]*)["']/g)]
    .map((m) => m[1])
    .filter((name) => !name.startsWith("node:"))
    .map((name) => name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/"));

const installed = Object.keys(JSON.parse(read("package.json")).dependencies);
const bundled = read("nix/package.nix").match(/for f in ([^;]+); do\s+npx esbuild shared/)[1].trim().split(/\s+/).map((f) => `shared/${f}.mjs`);

test("the service asks only for packages that are installed with it", () => {
  assert.ok(packagesOf("server/account.mjs").includes("@bitbaum/ai-kit"), "the test reads the imports");
  const missing = [...scripts("server"), ...scripts("shared")]
    .filter((path) => !bundled.includes(path))
    .flatMap((path) => packagesOf(path).filter((name) => !installed.includes(name)).map((name) => `${path}: ${name}`));
  assert.deepEqual(missing, [], "re-export it from shared/ and name that file in nix/package.nix");
});

test("every file that is bundled exists", () => {
  for (const path of bundled) assert.ok(read(path).includes("@bitbaum/chatkit"), path);
});
