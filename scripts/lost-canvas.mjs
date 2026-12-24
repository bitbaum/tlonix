#!/usr/bin/env node
// What a visitor sees when the graphics context is taken away: the page, never
// a white one.
//
//   pnpm run build && pnpm run check:canvas        (needs Chrome)
//   node scripts/lost-canvas.mjs --origin URL      a server that runs already
//
// A phone short of memory, or a graphics driver that restarts, ends a canvas's
// context, and Chrome paints such a canvas opaque white with a small sad face.
// On 2026-12-24 that covered the first screen of the site on a phone. So real
// pages are opened by night, the graphics process under them is crashed, and
// then their WebGL contexts are taken for good; each time the picture on the
// screen is measured for white. Pictures land in browser-check/lost-canvas/.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startBuiltServer } from "./lib/built-server.mjs";
import { openTab, sleep, startChrome } from "./lib/chrome.mjs";

const OUT = join(ROOT, "browser-check", "lost-canvas");
const ORIGIN = process.argv.includes("--origin")
  ? process.argv[process.argv.indexOf("--origin") + 1]
  : null;
const PHONE = [360, 640];
// By night the page is nearly black, so white is a fault and not the look.
const NIGHT = "?at=2026-12-24T20:41:00Z";
const PAGES = [
  { name: "home", path: "/", world: ".home-world" },
  { name: "worlds", path: "/worlds.html", hash: "#w-lake", world: ".world-land.on" },
  { name: "sky", path: "/sky.html" },
  { name: "orbis", path: "/orbis.html" },
];
// The page with the fault itself: if it is not seen here, it would not be seen there.
const FAULT = `data:text/html,${encodeURIComponent(
  `<body style="margin:0;background:#040405"><canvas style="width:100vw;height:100vh"></canvas><script>document.querySelector("canvas").getContext("webgl2").clear(16384)</script>`,
)}`;
const MOST_WHITE = 0.1; // words and one button; a lost canvas is more than half

const started = Date.now();
const failures = [];
const expect = (what, ok, detail = "") => {
  console.info(
    `  ${ok ? "ok  " : "FAIL"} ${Math.round((Date.now() - started) / 1000)} s  ${what}${detail === "" ? "" : ` (${detail})`}`,
  );
  if (!ok) failures.push(what);
};

async function run(origin, browser) {
  const eye = await openTab(browser);
  /** The share of the screen that is pure white. */
  async function white(tab, name) {
    // A canvas that is already dead is painted white only when it is painted again, as when a
    // phone's address bar slides away: another width each time.
    await tab.evaluate(
      `document.querySelectorAll("canvas").forEach((c) => { c.style.maxWidth = c.style.maxWidth === "99%" ? "98%" : "99%"; }); true`,
    );
    await sleep(300);
    const { data } = await tab.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, "base64"));
    return eye.evaluate(`(async () => {
      const image = new Image(); image.src = "data:image/png;base64,${data}"; await image.decode();
      const cv = document.createElement("canvas"); cv.width = image.width; cv.height = image.height;
      const c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(image, 0, 0);
      const px = c.getImageData(0, 0, cv.width, cv.height).data; let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] > 250 && px[i + 1] > 250 && px[i + 2] > 250) n++;
      return Math.round((n / (px.length / 4)) * 1000) / 1000;
    })()`);
  }
  async function open(url) {
    const tab = await openTab(browser);
    await tab.send("Page.enable");
    await tab.send("Emulation.setDeviceMetricsOverride", {
      width: PHONE[0],
      height: PHONE[1],
      deviceScaleFactor: 1,
      mobile: true,
    });
    // Nothing moves: here the processor plays the graphics chip, and four moving pages would starve it.
    await tab.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await tab.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__ready = 0; document.addEventListener("world:ready", () => window.__ready++, true);`,
    });
    await tab.send("Page.navigate", { url });
    await tab.until("the page to load", 'document.readyState === "complete"', 30_000);
    return tab;
  }

  const fault = await open(FAULT);
  const tabs = [];
  for (const page of PAGES)
    tabs.push({ ...page, tab: await open(origin + page.path + NIGHT + (page.hash ?? "")) });
  const worlds = tabs.filter((t) => t.world);
  for (const { name, tab } of worlds)
    await tab.until(`the World of ${name}`, "window.__ready > 0", 120_000);
  for (const { name, tab } of tabs) {
    const share = await white(tab, `${name}-1-before`);
    expect(`${name}: dark to begin with`, share < MOST_WHITE, share);
  }

  // ---- the graphics process dies under all of them at once
  await browser.send("Browser.crashGpuProcess");
  await sleep(1500);
  const seen = await white(fault, "fault");
  if (seen < 0.9) throw new Error(`the check no longer sees a lost canvas (${seen} white)`);
  for (const { name, tab } of tabs) {
    const share = await white(tab, `${name}-2-crashed`);
    expect(`${name}: no white after the graphics process crashed`, share < MOST_WHITE, share);
  }
  for (const { name, tab } of tabs) {
    const back = await tab
      .until(
        "the canvases",
        `!document.querySelector("canvas[data-lost], canvas[data-still]")`,
        120_000,
      )
      .catch(() => false);
    expect(`${name}: every canvas came back`, Boolean(back));
    // Drawn again, not merely there: an empty canvas has one colour.
    const colours = await tab.evaluate(`(() => {
      const far = document.querySelector(".sky-layer canvas"); if (!far) return 99;
      const cv = document.createElement("canvas"); cv.width = cv.height = 64;
      const c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(far, 0, 0, 64, 64);
      return new Set(new Uint32Array(c.getImageData(0, 0, 64, 64).data.buffer)).size;
    })()`);
    expect(`${name}: its sky is drawn again`, colours > 8, `${colours} colours`);
    const share = await white(tab, `${name}-3-back`);
    expect(`${name}: no white once back`, share < MOST_WHITE, share);
  }

  // ---- the context is taken and never given back: the World's still picture stands in
  for (const { name, tab, world } of worlds) {
    await tab.evaluate(
      `document.querySelector("${world}").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); true`,
    );
    const still = await tab
      .until(
        "the still picture",
        `(() => { const s = document.querySelector("${world} + .world-still"); return s && getComputedStyle(s).opacity > 0.95 && s.width > 300; })()`,
      )
      .catch(() => false);
    expect(`${name}: the World's still picture stands in`, Boolean(still));
    const share = await white(tab, `${name}-4-taken`);
    expect(`${name}: no white with the context gone`, share < MOST_WHITE, share);
  }
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let server = null;
let chrome = null;
try {
  if (!ORIGIN) server = await startBuiltServer();
  chrome = await startChrome({ webgl: true });
  await run(ORIGIN ?? server.origin, chrome.browser);
} catch (error) {
  failures.push(error.message);
} finally {
  await chrome?.stop();
  server?.stop();
}
if (failures.length) {
  for (const failure of failures) console.error(`lost-canvas: FAIL ${failure}`);
  process.exit(1);
}
console.info("lost-canvas: no page turns white when its canvases die");
