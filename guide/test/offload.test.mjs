import test from "node:test";
import assert from "node:assert/strict";
import { localPressure, offloadSuggestion, pickPeerTarget } from "../server/offload.mjs";

const GB = 1e9;

test("localPressure detects tight memory, disk, and high CPU load", () => {
  assert.equal(localPressure({ memory: { total: 32 * GB, free: 12 * GB }, disk: { total: 500 * GB, free: 200 * GB } }), null);
  assert.equal(localPressure({ memory: { total: 16 * GB, free: 1.5 * GB }, disk: { total: 500 * GB, free: 200 * GB } })?.kind, "memory");
  assert.equal(localPressure({ memory: { total: 32 * GB, free: 12 * GB }, disk: { total: 200 * GB, free: 8 * GB } })?.kind, "disk");
  assert.equal(
    localPressure({ memory: { total: 32 * GB, free: 12 * GB }, disk: { total: 500 * GB, free: 200 * GB } }, { load1: 8.5, cpus: 4 })?.kind,
    "load",
  );
});

test("pickPeerTarget prefers healthy always-on servers over busy or offline machines", () => {
  const devices = [
    { id: "self", name: "tlonix-laptop", kind: "laptop", online: true, alwaysOn: false, memFreeGb: 1.2, tools: [] },
    { id: "off", name: "sleeping-server", kind: "server", online: false, alwaysOn: true, memFreeGb: 32, tools: [] },
    { id: "busy-srv", name: "tight-server", kind: "server", online: true, alwaysOn: true, memFreeGb: 1, offload: { summary: "tight" }, tools: [] },
    { id: "hetzner", name: "bitbaum", kind: "server", online: true, alwaysOn: true, memFreeGb: 16, tools: [{ id: "gemini", label: "Antigravity", ready: true }] },
    { id: "laptop2", name: "other-laptop", kind: "laptop", online: true, alwaysOn: false, memFreeGb: 12, tools: [{ id: "codex", label: "Codex", ready: true }] },
  ];
  const picked = pickPeerTarget(devices, "tlonix-laptop");
  assert.equal(picked?.id, "hetzner");
});

test("offloadSuggestion returns an actionable offer when local capacity is tight", () => {
  const health = { memory: { total: 16 * GB, free: 1.4 * GB }, disk: { total: 250 * GB, free: 120 * GB } };
  const devices = [
    { id: "hetzner", name: "bitbaum", kind: "server", online: true, alwaysOn: true, memFreeGb: 14, tools: [{ id: "gemini", label: "Antigravity", ready: true }] },
  ];
  const advice = offloadSuggestion(health, devices, { hostname: "tlonix-laptop" });
  assert.ok(advice);
  assert.match(advice.body, /bitbaum/);
  assert.match(advice.offer.text, /always-on server/);
});
