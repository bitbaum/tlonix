import { test } from "node:test";
import assert from "node:assert/strict";
import { heldOffer, updateOffer } from "../server/offers.mjs";

const pending = {
  system: "/nix/store/abc-nixos-system-tlonix-26.11",
  changes: ["firefox: 147.0 → 147.0.1", "claude-code: 2.1.356 → 2.1.360", "glibc: 2.42-1 → 2.42-2", "kitty: 0.45.0 → 0.45.1"],
};

test("an update waiting names the most notable change (Claude Code first) and counts the rest", () => {
  const [o] = updateOffer(pending, "/nix/store/old-nixos-system");
  assert.equal(o.text, "An update is ready: Claude Code 2.1.360 and 3 more.");
  assert.equal(o.action, "update");
  assert.equal(o.id, "update:abc-nixos-system-tlonix-26.11");
});

test("Claude Code is named by its name", () => {
  const [o] = updateOffer({ ...pending, changes: ["claude-code: 2.1.356 → 2.1.360"] }, "/nix/store/old");
  assert.equal(o.text, "An update is ready: Claude Code 2.1.360.");
});

test("nothing is offered once the machine runs the update, or with no file", () => {
  assert.deepEqual(updateOffer(pending, pending.system), []);
  assert.deepEqual(updateOffer(null, "/nix/store/old"), []);
  assert.deepEqual(updateOffer({}, "/nix/store/old"), []);
});

test("an update with no readable changes is still offered", () => {
  const [o] = updateOffer({ system: "/nix/store/x-sys", changes: [] }, "/nix/store/old");
  assert.equal(o.text, "An update is ready.");
});

test("updates held by a phone's connection are said after a day, not before, and never from a broken file", () => {
  const since = "2026-12-22T10:00:00+01:00", at = (h) => Date.parse(since) + h * 3600000;
  assert.deepEqual(heldOffer({ since }, at(23)), []);
  assert.match(heldOffer({ since }, at(25))[0].text, /^No updates for a day:/);
  const [o] = heldOffer({ since }, at(73));
  assert.match(o.text, /^No updates for 3 days:/);
  assert.equal(o.action, "fetch");
  assert.equal(o.id, `held:${since}`);
  for (const bad of [null, {}, { since: "soon" }]) assert.deepEqual(heldOffer(bad), []);
});
