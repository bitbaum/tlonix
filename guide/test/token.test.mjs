// The service's token opens every door it has. It may stand in files and
// environments, which are private to the person, and never on a command line,
// which everyone on the computer can read. The real service is started, with
// stand-ins for its window and for Claude Code that note how they were called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const until = async (what, get) => {
  for (let i = 0; i < 200; i++) {
    const v = get();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`waited ten seconds for ${what}`);
};

test("the token is on no command line, and what needs it still gets it", { timeout: 40_000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guide-argv-"));
  const run = join(dir, "run");
  mkdirSync(run, { mode: 0o700 });
  const standIn = (name) => {
    const file = join(dir, name);
    writeFileSync(file, `#!${process.execPath}\nrequire("node:fs").writeFileSync(${JSON.stringify(`${file}.called`)}, JSON.stringify({ argv: process.argv, url: process.env.TLONIX_GUIDE_URL }));\nprocess.stdin.resume();\n`);
    chmodSync(file, 0o755);
    return file;
  };
  const window = standIn("window");
  const claude = standIn("claude");
  const service = spawn(process.execPath, [new URL("../server/main.mjs", import.meta.url).pathname, "serve"], {
    stdio: "ignore",
    // Nobody's desktop: no bus, no programs, a home of its own.
    env: { HOME: dir, PATH: dir, XDG_RUNTIME_DIR: run, DBUS_SESSION_BUS_ADDRESS: "unix:path=/nonexistent", TLONIX_GUIDE_PORT: String(20000 + (process.pid % 20000)), TLONIX_GUIDE_SHELL: window, TLONIX_GUIDE_CLAUDE: claude, TLONIX_GUIDE_PROVIDER: "claude-cli" },
  });
  t.after(() => (service.kill("SIGKILL"), rmSync(dir, { recursive: true, force: true })));

  const socketPath = join(run, "tlonix-guide", "guide.sock");
  await until("the service", () => existsSync(socketPath));
  const token = readFileSync(join(run, "tlonix-guide", "token"), "utf8").trim();
  const post = (path, body) =>
    new Promise((done, fail) => {
      const req = request({ socketPath, path, method: "POST", headers: { host: "localhost", "content-type": "application/json", "x-guide-token": token } }, (res) => {
        let all = "";
        res.on("data", (d) => (all += d)).on("end", () => done(all));
      });
      req.on("error", fail);
      req.end(JSON.stringify(body));
    });
  await post("/api/toggle", { open: true });
  const called = async (file) => {
    await until(file, () => existsSync(`${file}.called`) && readFileSync(`${file}.called`, "utf8"));
    return JSON.parse(readFileSync(`${file}.called`, "utf8"));
  };
  const w = await called(window);
  const c = await called(claude);
  for (const x of [w, c]) assert.ok(!x.argv.join(" ").includes(token), `the token is on the command line of ${x.argv[1]}`);
  assert.ok(w.url.endsWith(`#t=${token}`), "the window is told its address");
  const mcp = JSON.parse(c.argv[c.argv.indexOf("--mcp-config") + 1]).mcpServers.virgil;
  assert.equal(readFileSync(mcp.env.TLONIX_GUIDE_TOKEN_FILE, "utf8").trim(), token, "the tools find the token in its file");

  // "Ask Virgil" on a file: the window fetches it once, and only what is well formed.
  const file = { kind: "text", name: "rent.txt", content: "1480 francs" };
  await post("/api/say", { attachments: [file, { kind: "program", name: "x" }] });
  assert.deepEqual(JSON.parse(await post("/api/said", {})), { text: "", attachments: [file] });
  assert.deepEqual(JSON.parse(await post("/api/said", {})), { text: "", attachments: [] });
  await post("/api/say", { text: " what is the rent? ", attachments: [file] });
  assert.deepEqual(JSON.parse(await post("/api/said", {})), { text: "what is the rent?", attachments: [file] });
});
