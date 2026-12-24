// His own desktop: what the hands do, what is in the box, and the one door out of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { box, moves } from "../server/desk.mjs";
import { Door, isPublic } from "../server/door.mjs";

test("only the public web is public", () => {
  for (const ip of ["127.0.0.1", "0.0.0.0", "10.1.2.3", "192.168.1.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "0000:0000:0000:0000:0000:ffff:c0a8:0101", "64:ff9b::7f00:1", "2002:7f00:1::", "localhost", ""]) assert.equal(isPublic(ip), false, ip);
  for (const ip of ["1.1.1.1", "167.233.22.31", "2606:4700:4700::1111"]) assert.equal(isPublic(ip), true, ip);
});

test("the door: public addresses only, looked up once, and the bytes go through", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "door-"));
  const far = createServer((s) => s.on("data", (d) => s.end(`echo ${d}`))).listen(0, "127.0.0.1");
  await new Promise((r) => far.once("listening", r));
  const called = [];
  const names = { "good.example": ["93.184.215.14"], "home.example": ["192.168.1.1"], "both.example": ["10.0.0.1", "93.184.215.14"] };
  const door = new Door({ path: join(dir, "s"), lookup: async (n) => (names[n] ?? []).map((address) => ({ address })), connect: (o) => (called.push(o.host), connect(far.address().port, "127.0.0.1")) });
  await door.open();
  t.after(async () => (door.close(), far.close(), await rm(dir, { recursive: true })));
  const ask = (name, port = 443) =>
    new Promise((r) => {
      const s = connect(join(dir, "s"));
      let got = Buffer.alloc(0);
      s.on("data", (d) => {
        got = Buffer.concat([got, d]);
        if (got.length === 2) s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), Buffer.from(name), Buffer.from([port >> 8, port & 255])]));
        if (got.length === 12 && got[3] === 0) s.write("hi");
      }).on("close", () => r([got[3], got.subarray(12).toString()])).on("error", () => {});
      s.write(Buffer.from([5, 1, 0]));
    });
  assert.deepEqual(await ask("good.example"), [0, "echo hi"]);
  assert.deepEqual(await ask("both.example"), [0, "echo hi"]);
  for (const n of ["home.example", "127.0.0.1", "192.168.1.1"]) assert.deepEqual(await ask(n), [2, ""], n);
  assert.equal((await ask("nowhere.example"))[0], 4);
  assert.equal((await ask("good.example", 22))[0], 2, "the web, and nothing else");
  assert.deepEqual(called, ["93.184.215.14", "93.184.215.14"]);
});

test("the box holds nothing of the person's, and no network", () => {
  const b = box({ bwrap: "bwrap", bus: "bus", python: "py", script: "s", kwin: "k", hands: "h", browser: "b", home: "/home/anna/.local/share/tlonix-guide/desk", door: "/run/user/1000/tlonix-guide/door" });
  assert.ok(b.includes("--unshare-all") && b.includes("--die-with-parent") && b.includes("--clearenv") && !b.includes("--share-net"));
  const bound = b.flatMap((x, i) => (/^--(ro-|dev-)?bind(-try)?$/.test(x) ? [b[i + 1]] : []));
  assert.deepEqual(bound.filter((p) => /^\/(home|run\/user)|^\/$/.test(p)), ["/run/user/1000/tlonix-guide/door", "/home/anna/.local/share/tlonix-guide/desk"]);
});

test("the hands: any letter, keys together, and nothing outside the picture", () => {
  assert.deepEqual(moves({ do: "type", text: "aü€\n" }).filter((m) => m[0] === "keydown").map((m) => m[1]), [0x61, 0xfc, 0x010020ac, 0xff0d]);
  assert.deepEqual(moves({ do: "press", keys: "ctrl+a" }), [["keydown", 0xffe3], ["keydown", 0x61], ["keyup", 0x61], ["keyup", 0xffe3]]);
  assert.equal(moves({ do: "click", x: 5, y: 5, twice: true }).filter((m) => m[0] === "press").length, 2);
  for (const bad of [{ do: "click", x: 5000, y: 5 }, { do: "click" }, { do: "press", keys: "meta+l" }, { do: "type", text: "" }, { do: "dance" }]) assert.throws(() => moves(bad));
});
