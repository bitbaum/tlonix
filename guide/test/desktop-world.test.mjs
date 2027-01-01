import test from "node:test";
import assert from "node:assert/strict";
import { commonWorld } from "../server/drivers.mjs";

test("one selected World must describe every display", () => {
  const sky = { plugin: "sky", world: "lake", day: 0 };
  const read = (...desktops) => commonWorld(desktops, ["sky"]);
  assert.equal(read(), null);
  assert.equal(read(sky, { plugin: "image" }), null);
  assert.equal(read(sky, { ...sky, world: "forest" }), null);
  assert.equal(read(sky, { ...sky, world: "lake " }), "lake");
  assert.equal(read({ ...sky, world: "none" }), "drawn");
  assert.equal(read({ ...sky, day: 1 }), "auto");
});
