// A computer joins Loki: `tlonix-loki` and the real agent, against a small
// stand-in for Loki on this machine, with stand-ins for systemctl, a graphics
// card's own program and an AI tool.
//
//   cli=<tlonix-loki> agent=<loki-agent> shell=<bash> node distro/tests/loki.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const KEY = "ck_good0123456789abcdef";
const work = fs.mkdtempSync(path.join(os.tmpdir(), "tlonix-loki-"));
const home = path.join(work, "home");
const bin = path.join(work, "bin");
const asked = path.join(work, "asked");
fs.mkdirSync(home);
fs.mkdirSync(bin);
const standIn = (name, body) =>
  fs.writeFileSync(path.join(bin, name), `#!${process.env.shell}\n${body}\n`, { mode: 0o755 });
standIn("systemctl", `echo "$*" >> ${asked}`);
standIn("nvidia-smi", "echo 'NVIDIA GeForce RTX 4070, 12282'");
standIn("claude", "echo '2.1.0 (Claude Code)'");

const env = { PATH: `${bin}:${process.env.PATH}`, HOME: home, SHELL: process.env.shell };
const keyFile = path.join(home, ".config/loki/fleet-runner-token");

// Every program's command line, as anybody on the computer can read it.
const shownToOthers = () =>
  fs.readdirSync("/proc").some((pid) => {
    if (!/^\d+$/.test(pid)) return false;
    try {
      return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(KEY);
    } catch {
      return false;
    }
  });

let shown = false;
let known = true;
let pairing = "over"; // what Loki answers about the code
let claims = 0;
const seen = [];
const server = http.createServer(async (req, res) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  const url = new URL(req.url, "http://x");
  shown ||= shownToOthers();
  const json = (status, value) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (url.pathname === "/api/agent/pair") {
    assert.ok(JSON.parse(text).name, "it says which computer asks");
    return json(200, { code: "BCDF-2345", secret: "pair_x", everySeconds: 0.2, forSeconds: 20 });
  }
  if (url.pathname === "/api/agent/pair/claim") {
    assert.deepEqual(JSON.parse(text), { secret: "pair_x" });
    if (++claims % 2) return json(200, { state: "waiting" });
    return json(200, pairing === "added" ? { state: "added", token: KEY } : { state: "over" });
  }
  if (!known || req.headers.authorization !== `Bearer ${KEY}`) return json(401, {});
  if (url.pathname === "/api/agent/register") return json(200, { ok: true, user: { name: "Anna" } });
  seen.push({ path: url.pathname, query: url.searchParams, body: text ? JSON.parse(text) : {} });
  json(200, { ok: true, command: null });
});
await new Promise((done) => server.listen(8799, "127.0.0.1", done));

const loki = (args, input = "") =>
  new Promise((done) => {
    const child = spawn(process.env.cli, args, { env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => done({ code, out }));
    child.stdin.on("error", () => {}); // (it may end without reading)
    child.stdin.end(input);
  });
// The kept key and who may read it, from one open file; null when there is none.
const kept = () => {
  let fd;
  try {
    fd = fs.openSync(keyFile, "r");
  } catch {
    return null;
  }
  const found = { key: fs.readFileSync(fd, "utf8"), mode: fs.fstatSync(fd).mode & 0o777 };
  fs.closeSync(fd);
  return found;
};
const ok = (what) => console.log(`ok    ${what}`);

let child;
try {
  let r = await loki(["status"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Not signed in/);

  for (const [bad, why] of [
    ["", /not a key/],
    ["hello\n", /not a key/],
    ["ck_unknown\n", /does not know this key/],
  ]) {
    r = await loki(["sign-in", "--key"], bad);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, why);
    assert.equal(kept(), null, "a refused key is not kept");
  }
  ok("a wrong key is refused and not kept");

  r = await loki(["sign-in"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /BCDF-2345[\s\S]*add=code[\s\S]*code is over/);
  assert.equal(kept(), null);
  pairing = "added";
  r = await loki(["sign-in"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Signed in as Anna/);
  assert.ok(!/ck_|pair_/.test(r.out), "neither the key nor the secret is shown");
  assert.deepEqual(kept(), { key: KEY, mode: 0o600 });
  fs.rmSync(keyFile);
  ok("a code typed in Loki signs this computer in, and one nobody answers changes nothing");

  r = await loki(["sign-in", "--key"], `  ${KEY}\n`);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Signed in as Anna/);
  assert.ok(!r.out.includes(KEY), "the key is not repeated on the screen");
  assert.deepEqual(kept(), { key: KEY, mode: 0o600 });
  assert.deepEqual(fs.readdirSync(path.dirname(keyFile)), [path.basename(keyFile)]);
  assert.match(fs.readFileSync(asked, "utf8"), /--user restart loki-agent\.service/);
  ok("the key is kept in one file that only its person can read, and the agent is started");

  // The agent, as the service starts it.
  const began = Date.now();
  let log = "";
  child = spawn(process.env.agent, [], {
    env: { ...env, LOKI_RUNNER_AS: "server", LOKI_WEB_URL: "http://127.0.0.1:8799" },
  });
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  const beat = () => seen.find((s) => s.path === "/api/control/runtime-state")?.body;
  const poll = () => seen.find((s) => s.path === "/api/control/commands")?.query;
  while (Date.now() - began < 90_000 && !(beat() && poll()) && child.exitCode === null)
    await new Promise((r) => setTimeout(r, 200));
  assert.ok(beat() && poll(), `the agent reports and asks for work:\n${log.slice(-3000)}`);
  const seconds = ((Date.now() - began) / 1000).toFixed(1);
  assert.equal(beat().role, "server");
  assert.equal(poll().get("role"), "server");
  assert.equal(poll().get("machine"), beat().machineId);
  assert.deepEqual(beat().machine.gpus, [{ name: "NVIDIA GeForce RTX 4070", memoryMb: 12282 }]);
  assert.equal(beat().providerInventory.find((p) => p.id === "claude")?.installed, true);
  ok(`the agent reports this computer, its graphics card and its AI tool (after ${seconds} s)`);
  assert.ok(!log.includes(KEY), "the key is not in the log");
  assert.equal(shown, false, "the key is on nobody's command line");
  ok("the key is in no log and on no command line");

  r = await loki(["status"]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /the account of Anna/);
  known = false;
  r = await loki(["status"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no longer accepts/);
  ok("status says whether Loki still knows this computer");

  r = await loki(["sign-out"]);
  assert.equal(r.code, 0, r.out);
  assert.equal(kept(), null);
  assert.match(fs.readFileSync(asked, "utf8"), /--user stop loki-agent\.service/);
  ok("signing out stops the agent and removes the key");
} finally {
  child?.kill("SIGKILL");
  server.close();
  server.closeAllConnections();
}
