// A real browser for the checks that need one (browser-check.mjs,
// any-screen.mjs). Chrome is driven over its own debugging protocol (a
// WebSocket; Node has the client built in), so this needs no dependency.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME_BIN || "google-chrome";
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  const waiting = new Map();
  const listeners = new Set();
  let next = 0;
  socket.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (data.id) {
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) call?.reject(new Error(data.error.message));
      else call?.resolve(data.result);
    } else for (const listener of listeners) listener(data);
  });
  // A browser that dies answers nothing: say so instead of waiting for ever.
  socket.addEventListener("close", () => {
    for (const call of waiting.values()) call.reject(new Error("the browser is gone"));
    waiting.clear();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", () => reject(new Error("cannot reach the browser")));
  });
  return {
    send(method, params = {}, sessionId) {
      const id = ++next;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      });
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => socket.close(),
  };
}

/** Starts Chrome with a profile of its own. `stop()` ends it and removes the profile. */
export async function startChrome() {
  const profile = mkdtempSync(join(tmpdir(), "tlonix-chrome-"));
  const child = spawn(
    CHROME,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"], detached: true },
  );
  let browser = null;
  // The whole group: where Chrome is started through a wrapper, ending the
  // wrapper leaves the browser running.
  const end = () => {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  };
  // A script that is stopped (a time limit, Ctrl+C) or that dies takes its
  // browser along: two left behind ran for three hours on 2026-12-26.
  const signals = { SIGTERM: 143, SIGINT: 130, SIGHUP: 129 };
  const quit = (signal) => process.exit(signals[signal]);
  const leave = () => {
    end();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // the profile stays in the temporary folder; the browser does not
    }
  };
  process.once("exit", leave);
  for (const signal of Object.keys(signals)) process.once(signal, quit);
  const stop = async () => {
    browser?.close();
    end();
    process.off("exit", leave);
    for (const signal of Object.keys(signals)) process.off(signal, quit);
    await sleep(200);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let seen = "";
      // A minute: on a busy GitHub machine it once needed more than twenty
      // seconds, and a finished change stood still for it (2026-12-31).
      const timer = setTimeout(() => reject(new Error(`Chrome did not start\n${seen}`)), 60_000);
      child.once("error", (error) => reject(new Error(`cannot run ${CHROME}: ${error.message}`)));
      child.stderr.on("data", (chunk) => {
        seen += chunk;
        const match = /DevTools listening on (ws:\/\/\S+)/.exec(seen);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
    });
    browser = await connect(endpoint);
  } catch (error) {
    await stop();
    throw error;
  }
  return { browser, stop };
}

/**
 * One tab. With a `browserContextId`, one that shares no cookie with the others.
 * In a window of its own, with the focus: Chrome draws a tab that lies behind
 * another only now and then, and what waits for a resize or a frame waits along.
 */
export async function openTab(browser, { browserContextId } = {}) {
  const { targetId } = await browser.send("Target.createTarget", {
    url: "about:blank",
    newWindow: true,
    ...(browserContextId ? { browserContextId } : {}),
  });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  }
  async function until(what, expression, ms = 20_000, every = 200) {
    const end = Date.now() + ms;
    for (;;) {
      const value = await evaluate(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(every);
    }
  }
  return {
    send,
    evaluate,
    until,
    on: (listener) => browser.on((event) => event.sessionId === sessionId && listener(event)),
    close: () => browser.send("Target.closeTarget", { targetId }),
  };
}
