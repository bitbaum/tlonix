// This computer on the person's Loki account: looked up, joined and left in the
// window. Joining runs the real `tlonix-loki` against a stand-in for Loki.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, chmod, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inWords, LokiHere, lokiWish } from "../server/lokihere.mjs";
import { makeDoing } from "../server/doing.mjs";
import { runTool } from "../server/model/tools.mjs";

const KEY = "ck_good0123456789abcdef";

async function stand(t, { joined = false, says = "added" } = {}) {
  const s = { known: true, says, opened: [], told: [], unit: "active", asked: [] };
  const server = createServer(async (req, res) => {
    for await (const _ of req);
    const json = (code, v) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(v));
    if (req.url === "/api/agent/pair") return json(200, { code: "BCDF-2345", secret: "pair_x", everySeconds: 0.2, forSeconds: 20 });
    if (req.url === "/api/agent/pair/claim") return json(200, s.opened.length && s.says === "added" ? { state: "added", token: KEY } : { state: s.says === "over" ? "over" : "waiting" });
    return s.known && req.headers.authorization === `Bearer ${KEY}` ? json(200, { user: { name: "Anna" } }) : json(401, {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => (server.closeAllConnections(), server.close()));
  s.url = `http://127.0.0.1:${server.address().port}`;
  const dir = await mkdtemp(join(tmpdir(), "lokihere-"));
  s.home = join(dir, "home");
  s.key = join(s.home, ".config/loki/fleet-runner-token");
  await mkdir(join(s.home, ".config/loki"), { recursive: true });
  if (joined) await writeFile(s.key, KEY);
  // The script as it is, with the address its package gives it.
  const bin = join(dir, "bin");
  await mkdir(bin);
  const script = await readFile(new URL("../../distro/pkgs/loki/tlonix-loki.sh", import.meta.url), "utf8");
  await writeFile(join(bin, "tlonix-loki"), `#!/usr/bin/env bash\nset -euo pipefail\nLOKI_URL=${s.url}\n${script}`);
  await writeFile(join(bin, "systemctl"), "#!/bin/sh\nexit 0\n");
  for (const f of ["tlonix-loki", "systemctl"]) await chmod(join(bin, f), 0o755);
  const env = { PATH: `${bin}:${process.env.PATH}`, HOME: s.home };
  s.loki = new LokiHere({
    home: s.home,
    open: async (page) => void s.opened.push(page),
    changed: (v) => s.told.push(v),
    find: async () => (s.missing ? null : join(bin, "tlonix-loki")),
    start: (cmd, args, o) => spawn(cmd, args, { ...o, env }),
    run: async (cmd, args) => {
      s.asked.push([cmd.split("/").pop(), ...args].join(" "));
      if (args.includes("show")) return `LoadState=${s.missing ? "not-found" : "loaded"}\nActiveState=${s.unit}\nEnvironment=PATH=/x LOKI_WEB_URL=${s.url}\n`;
      if (args[0] === "restart" || args[1] === "restart") s.unit = "active";
      if (args[0] === "sign-out") await import("node:fs/promises").then((fs) => fs.rm(s.key, { force: true }));
      return "";
    },
  });
  return s;
}
const until = async (yes) => {
  for (let i = 0; i < 100 && !(await yes()); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(await yes());
};

test("a computer that is on the account is said to be, and is not joined a second time", async (t) => {
  const s = await stand(t, { joined: true });
  const v = await s.loki.connect();
  assert.match(v.said, /is on your Loki account \(Anna\) and ready for work/);
  assert.deepEqual(s.opened, [], "no page and no code for something that is done");
  s.known = false;
  assert.match(inWords(await s.loki.view()), /no longer accepts it/);
  assert.doesNotMatch(JSON.stringify([v, s.told]), /ck_/, "the key is never shown");
});

test("Loki out of reach is said as it is, not as 'not connected'", async (t) => {
  const s = await stand(t, { joined: true });
  s.loki.fetch = async () => { throw new Error("no network"); };
  const v = await s.loki.view();
  assert.equal(v.known, null);
  assert.match(inWords(v), /does not answer just now/);
});

test("joining: the code stands in the window, and the computer notices the yes by itself", async (t) => {
  const s = await stand(t);
  assert.match(inWords(await s.loki.view()), /not on your Loki account/);
  const v = await s.loki.connect();
  assert.match(v.said, /BCDF-2345/);
  assert.deepEqual(s.opened, [`${s.url}/compute?add=code#BCDF-2345`]);
  await until(() => s.told.at(-1)?.known === true);
  assert.equal(s.told.at(-1).code, undefined, "the code is gone when it is done");
  assert.equal((await stat(s.key)).mode & 0o777, 0o600);
  assert.doesNotMatch(JSON.stringify([v, s.told]), /ck_|pair_/);
  assert.match((await s.loki.disconnect()).said, /not on your Loki account/);
  await assert.rejects(access(s.key));
});

test("a code nobody used is over, and that is said; stopping it says nothing", async (t) => {
  const s = await stand(t, { says: "over" });
  await s.loki.connect();
  await until(() => s.told.at(-1)?.trouble);
  assert.match(inWords(s.told.at(-1)), /not connected[\s\S]*Try again/);
  s.says = "waiting";
  await s.loki.connect();
  s.loki.stop();
  await until(() => s.told.at(-1) && !s.told.at(-1).code);
  assert.equal(s.told.at(-1).trouble, undefined);
});

test("only stopped: started again, not joined anew", async (t) => {
  const s = await stand(t, { joined: true });
  s.unit = "inactive";
  assert.match((await s.loki.connect()).said, /ready for work/);
  assert.ok(s.asked.includes("systemctl --user restart loki-agent.service"));
  assert.deepEqual(s.opened, []);
});

test("plain words are acted on at once, without a model; questions about how are not", async (t) => {
  for (const w of ["connect this computer to my loki", "Hey Virgil, can you please connect my laptop to Loki?", "add this computer to my Loki account"]) assert.equal(lokiWish(w), "connect", w);
  assert.equal(lokiWish("is this computer connected to Loki?"), "ask");
  for (const w of ["don't connect this computer to loki", "how do I connect this computer to loki", "connect this computer to the wifi", "what happens if I connect this computer to my loki"]) assert.equal(lokiWish(w), null, w);
  const s = await stand(t, { joined: true });
  const doing = makeDoing({ radio: {}, loki: s.loki });
  assert.match((await doing.atOnce("connect this computer to my loki")).text, /ready for work/);
  s.missing = true;
  await import("node:fs/promises").then((fs) => fs.rm(s.key));
  assert.equal(await doing.atOnce("connect this computer to my loki"), null, "what is not installed is a model's to propose");
});

test("taking it off waits for their yes, and so does joining for another program or after reading strange text", async () => {
  const did = [];
  const loki = { view: async () => ({ key: true, known: true, running: true, name: "" }), connect: async () => (did.push("on"), { said: "x" }), disconnect: async () => (did.push("off"), { said: "x" }) };
  const go = (action, yes, more = {}) => runTool("loki_here", { action }, { loki, confirm: async () => yes, ...more });
  await assert.rejects(() => go("disconnect", false), /did not say yes/);
  await assert.rejects(() => go("connect", false, { outside: () => true }), /did not say yes/);
  await assert.rejects(() => go("connect", false, { reading: { gate() {}, strange: true } }), /did not say yes/);
  assert.deepEqual(did, []);
  await go("connect", false);
  await go("disconnect", true);
  assert.deepEqual(did, ["on", "off"]);
  assert.match((await go("status", false)).said, /ready for work/);
});
