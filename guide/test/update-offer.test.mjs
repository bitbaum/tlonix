import { test } from "node:test";
import assert from "node:assert/strict";
import { updateOffer } from "../server/offers.mjs";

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
