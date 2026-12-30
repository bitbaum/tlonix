// Starts the built server the way the box does: the standalone server.js with
// the static chunks and public/ beside it (what loki's deploy.sh ships), on a
// free port, with no database and no keys unless the caller gives them. Shared
// by the checks that need the real thing running (smoke.mjs, browser-check.mjs,
// any-screen.mjs).
import { spawn } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STANDALONE = join(ROOT, ".next", "standalone");

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

// Once, however many servers are started: the first is already serving them.
let laidOut = false;
function layOut() {
  if (laidOut) return;
  if (!existsSync(join(STANDALONE, "server.js"))) {
    throw new Error("no .next/standalone/server.js (run the build first)");
  }
  for (const [from, to] of [
    [join(ROOT, ".next", "static"), join(STANDALONE, ".next", "static")],
    [join(ROOT, "public"), join(STANDALONE, "public")],
  ]) {
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, { recursive: true });
  }
  laidOut = true;
}

export async function startBuiltServer({ env = {} } = {}) {
  layOut();
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  // A clean environment: the server must serve the site with none of its own,
  // and what a check adds is written in that check.
  const child = spawn(process.execPath, ["server.js"], {
    cwd: STANDALONE,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (chunk) => (log += chunk));
  child.stderr.on("data", (chunk) => (log += chunk));

  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw new Error(`server exited (${child.exitCode})\n${log}`);
    try {
      if ((await fetch(`${origin}/api/health`)).ok) break;
    } catch {
      /* not listening yet */
    }
    if (i >= 100) {
      child.kill("SIGTERM");
      throw new Error(`server did not answer within 15 s\n${log}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return { origin, log: () => log, stop: () => child.kill("SIGTERM") };
}
