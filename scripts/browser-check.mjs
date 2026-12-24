#!/usr/bin/env node
// The Ask panel in a real browser, against the built server.
//
//   pnpm run build && node scripts/browser-check.mjs      (needs Chrome)
//
// What no other check can see: that a page of the site can load the loader,
// open the panel, and get an answer through it. The loader frames /ask/embed,
// the frame hydrates, takes the page's colours, asks /api/ask and renders the
// stream; a link in the answer opens in the page; Close closes. It runs with
// no key, so the answer is the guide resting, which is the whole path short
// of a model. Screenshots at phone and desktop width land in browser-check/.
//
// Chrome is driven over its own debugging protocol (a WebSocket; Node has the
// client built in), so this needs no dependency.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT, startBuiltServer } from "./lib/built-server.mjs";

const CHROME = process.env.CHROME_BIN || "google-chrome";
const OUT = join(ROOT, "browser-check");
const QUESTION = "What happens when an update breaks something?";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const failures = [];
let checks = 0;
function expect(what, ok, detail = "") {
  checks++;
  if (!ok) failures.push(detail ? `${what}: ${detail}` : what);
}

function launchChrome(profile) {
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
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const endpoint = new Promise((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => reject(new Error(`Chrome did not start\n${seen}`)), 20_000);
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
  return { child, endpoint };
}

async function connect(url) {
  const socket = new WebSocket(url);
  const waiting = new Map();
  const listeners = [];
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
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", () => reject(new Error("cannot reach the browser")));
  });
  return {
    send(method, params = {}, sessionId) {
      const id = ++next;
      socket.send(JSON.stringify({ id, method, params, sessionId }));
      return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
    },
    on: (listener) => listeners.push(listener),
    close: () => socket.close(),
  };
}

// Only what the app's own code says: the site's pages are not this check's.
const OURS = /\/ask\/|\/_next\/|\/api\/|Content Security Policy|Permissions policy/i;

async function run(origin, browser) {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params) => browser.send(method, params, sessionId);

  const problems = [];
  const notes = [];
  browser.on((event) => {
    if (event.sessionId !== sessionId) return;
    let said = null;
    if (event.method === "Runtime.exceptionThrown") {
      const details = event.params.exceptionDetails;
      said = `${details.exception?.description ?? details.text} (${details.url ?? ""})`;
    } else if (event.method === "Log.entryAdded" && event.params.entry.level === "error") {
      said = `${event.params.entry.text} (${event.params.entry.url ?? ""})`;
    } else if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") {
      const frames = event.params.stackTrace?.callFrames ?? [];
      said = `${event.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ")} (${frames[0]?.url ?? ""})`;
    }
    if (said) (OURS.test(said) ? problems : notes).push(said.slice(0, 500));
  });
  await page("Page.enable");
  await page("Runtime.enable");
  await page("Log.enable");

  async function evaluate(expression) {
    const { result, exceptionDetails } = await page("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  }
  async function until(what, expression, ms = 20_000) {
    const end = Date.now() + ms;
    for (;;) {
      const value = await evaluate(expression).catch(() => null);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(200);
    }
  }
  const size = (width, height, mobile) =>
    page("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
  async function shot(name) {
    const { data } = await page("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, name), Buffer.from(data, "base64"));
  }
  const go = async (path) => {
    await page("Page.navigate", { url: origin + path });
    await until(`${path} to load`, 'document.readyState === "complete"');
  };
  const FRAME = 'document.querySelector("#ask-root iframe")?.contentDocument';

  // ---- on a page of the site, at phone width
  await size(390, 844, true);
  await go("/");
  await evaluate(`new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "ask/loader.js";
    s.onload = () => resolve(true);
    s.onerror = () => reject(new Error("the loader did not load"));
    document.head.append(s);
  })`);
  expect(
    "the loader defines the panel",
    await evaluate('typeof window.tlonixAskPanel === "function"'),
  );
  await evaluate(`window.tlonixAskPanel(${JSON.stringify(QUESTION)}); true`);
  await until("the answer", `(${FRAME})?.body?.innerText.includes("is resting")`);
  await sleep(400); // let the last words and the scroll settle

  const seen = await evaluate(`(() => {
    const frame = document.querySelector("#ask-root iframe");
    const d = frame.contentDocument;
    const box = frame.parentElement.getBoundingClientRect();
    const field = d.querySelector("textarea");
    return {
      text: d.body.innerText,
      field: Boolean(field),
      fieldFont: field ? parseFloat(getComputedStyle(field).fontSize) : 0,
      buttons: [...d.querySelectorAll("button")].map(
        (b) => b.getAttribute("aria-label") || b.getAttribute("title") || b.textContent.trim(),
      ),
      links: [...d.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
      panel: [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)],
      viewport: [innerWidth, innerHeight],
      theme: d.documentElement.dataset.theme,
      phase: document.documentElement.dataset.phase,
      ground: [
        getComputedStyle(document.documentElement).getPropertyValue("--ground").trim(),
        getComputedStyle(d.documentElement).getPropertyValue("--ground").trim(),
      ],
      open: document.documentElement.classList.contains("ask-open"),
      sideways: d.documentElement.scrollWidth > d.documentElement.clientWidth,
      title: frame.title,
    };
  })()`);
  console.info(`panel at 390: ${JSON.stringify({ ...seen, text: seen.text.slice(0, 400) })}`);
  expect("the question is shown", seen.text.includes(QUESTION));
  expect("the guide says it is resting", seen.text.includes("is resting"));
  expect(
    "the resting answer links into the site",
    seen.links.some((href) => /^\/[a-z-]+\.html#/.test(href)) &&
      seen.links.includes("/manual.html"),
    seen.links.join(" "),
  );
  expect("there is a box to type in", seen.field);
  expect(
    "its text is at least 16px, so a phone does not zoom",
    seen.fieldFont >= 16,
    String(seen.fieldFont),
  );
  expect(
    "there is a microphone",
    seen.buttons.some((label) => /dictat|microphone|speak|voice|record/i.test(label)),
    seen.buttons.join(" | "),
  );
  expect("there is a way to close", seen.buttons.includes("Close"));
  expect(
    "on a phone the panel is the whole screen",
    seen.panel[0] === 0 &&
      seen.panel[2] === seen.viewport[0] &&
      seen.panel[3] >= seen.viewport[1] - 1,
    `${seen.panel} in ${seen.viewport}`,
  );
  expect(
    "the panel wears the page's hour",
    seen.theme === (seen.phase === "day" ? "day" : "night"),
    `${seen.theme} for ${seen.phase}`,
  );
  expect(
    "the panel stands on the page's ground",
    seen.ground[0] !== "" && seen.ground[0] === seen.ground[1],
    seen.ground.join(" vs "),
  );
  expect("the page knows the panel is open", seen.open);
  expect("nothing scrolls sideways", !seen.sideways);
  await shot("ask-390.png");

  // ---- Close closes
  await evaluate(
    `[...(${FRAME}).querySelectorAll("button")].find((b) => b.textContent.trim() === "Close").click(); true`,
  );
  await until("the panel to close", 'document.querySelector(".ask-panel").hidden === true');
  expect(
    "closing tells the page",
    await evaluate('!document.documentElement.classList.contains("ask-open")'),
  );

  // ---- at desktop width it is a panel in the corner, and it kept the conversation
  await size(1280, 800, false);
  await evaluate("window.tlonixAskPanel(); true");
  await until("the panel to open again", 'document.querySelector(".ask-panel").hidden === false');
  await sleep(300);
  const wide = await evaluate(`(() => {
    const box = document.querySelector(".ask-panel").getBoundingClientRect();
    return {
      box: [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)],
      kept: (${FRAME}).body.innerText.includes(${JSON.stringify(QUESTION)}),
    };
  })()`);
  expect(
    "on a desktop the panel sits in the corner",
    wide.box[2] < 500 && wide.box[0] > 640 && wide.box[3] < 800,
    String(wide.box),
  );
  expect("reopening keeps the conversation", wide.kept);
  await shot("ask-1280.png");

  // ---- a link in the answer opens in the page, not in the frame
  const href = seen.links.find((link) => /^\/[a-z-]+\.html#/.test(link));
  if (href) {
    await evaluate(
      `[...(${FRAME}).querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === ${JSON.stringify(href)}).click(); true`,
    );
    const path = href.split("#")[0];
    const arrived = await until(
      "the page to follow the link",
      `location.pathname === ${JSON.stringify(path)} || location.pathname + ".html" === ${JSON.stringify(path)}`,
      8_000,
    ).catch(() => false);
    expect("a link in an answer opens in the page", Boolean(arrived), href);
  }

  // ---- alone, by day, on a phone
  await size(390, 844, true);
  await go("/ask/embed?theme=day");
  await until("the chat", 'Boolean(document.querySelector("textarea"))');
  await sleep(300);
  const alone = await evaluate(`({
    theme: document.documentElement.dataset.theme,
    text: document.body.innerText,
    close: [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Close"),
    ground: getComputedStyle(document.body).backgroundColor,
  })`);
  expect("alone, ?theme=day is day", alone.theme === "day", alone.theme);
  expect("day is a pale ground", alone.ground === "rgb(238, 242, 247)", alone.ground);
  expect(
    "it offers questions to start with",
    alone.text.includes("What is Tlonix, in plain words?"),
  );
  expect("alone there is nothing to close", !alone.close);
  await shot("embed-day-390.png");

  // ---- the two sign-up pages
  await go(`/signup/confirm?token=${"A".repeat(43)}`);
  expect(
    "the confirm page has its one button",
    await evaluate(
      'document.querySelector("form button")?.textContent.includes("this address is mine")',
    ),
  );
  await shot("confirm-390.png");

  // ---- preventive multi-device mobile & portal layout gate (360px & 390px)
  for (const [mw, mh] of [
    [360, 780],
    [390, 844],
  ]) {
    await size(mw, mh, true);
    // A person's own screens (components/portal/shell.tsx): on a phone they are
    // an app. Nothing scrolls sideways, the screens are a bar at the bottom
    // under the thumb, and every choice is big enough for a finger.
    for (const [path, title] of [
      ["/ai", "Models"],
      ["/machine", "Machine"],
    ]) {
      await go(path);
      await until(`${path} heading`, 'Boolean(document.querySelector(".tx-app-title"))');
      await sleep(300);
      const screen = await evaluate(`(() => {
        const tabs = document.querySelector(".tx-app-tabs");
        const box = tabs?.getBoundingClientRect();
        const touch = [...document.querySelectorAll(".tx-app-tab, .tx-option, .tx-switch, .tx-btn, .tx-links a")];
        return {
          vw: window.innerWidth,
          vh: window.innerHeight,
          sw: document.documentElement.scrollWidth,
          h1: document.querySelector(".tx-app-title")?.textContent?.trim() || "",
          tabsFixed: tabs ? getComputedStyle(tabs).position === "fixed" : false,
          tabsBottom: box ? Math.round(box.bottom) : -1,
          current: document.querySelector('.tx-app-tab[aria-current="page"]')?.textContent?.trim() || "",
          small: touch.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent.trim().slice(0, 30)),
          text: document.body.innerText,
        };
      })()`);
      expect(`${path} at ${mw}px is the ${title} screen`, screen.h1 === title, screen.h1);
      expect(
        `${path} at ${mw}px does not scroll sideways`,
        screen.vw === mw && screen.sw <= mw,
        `vw=${screen.vw} sw=${screen.sw}`,
      );
      expect(
        `${path} at ${mw}px has its screens in a bar at the bottom`,
        screen.tabsFixed && Math.abs(screen.tabsBottom - screen.vh) <= 1,
        `fixed=${screen.tabsFixed} bottom=${screen.tabsBottom} of ${screen.vh}`,
      );
      expect(
        `${path} at ${mw}px marks ${title} in the bar`,
        screen.current === title,
        screen.current,
      );
      expect(
        `${path} at ${mw}px: everything to touch is 44px or more`,
        screen.small.length === 0,
        screen.small.join(", "),
      );
      expect(
        `${path} names no option the system lacks`,
        !/baseUrl|backup|sent directly/i.test(screen.text),
      );
      if (mw === 390) await shot(`${title.toLowerCase()}-390.png`);
    }

    // On /machine a choice changes the lines at once.
    await go("/machine");
    await until("/machine lines", 'Boolean(document.querySelector("[data-testid=machine-lines]"))');
    const lines = () =>
      evaluate('document.querySelector("[data-testid=machine-lines]").textContent');
    const before = await lines();
    expect(
      "the lines start with what Tlonix needs",
      before.includes("tlonix.enable = true;"),
      before,
    );
    expect(
      "nothing is written that was not chosen",
      !/sky\.look|light|ai\.local/.test(before),
      before,
    );
    await evaluate(`(() => {
      for (const label of document.querySelectorAll(".tx-option, .tx-switch")) {
        if (/^Still|A model on this computer/.test(label.textContent.trim())) label.querySelector("input").click();
      }
    })()`);
    await sleep(200);
    const after = await lines();
    expect("choosing Still writes the look", after.includes('tlonix.sky.look = "still";'), after);
    expect(
      "choosing a local model writes it",
      after.includes("tlonix.ai.local.enable = true;"),
      after,
    );
    if (mw === 390) {
      await evaluate(
        'document.querySelector("[data-testid=machine-lines]").scrollIntoView({ block: "center" })',
      );
      await sleep(200);
      await shot("machine-lines-390.png");
    }
    await evaluate('localStorage.removeItem("tlonix-machine-v1")');

    await go("/");
    await until("home mobile chrome", 'Boolean(document.querySelector(".menu-btn"))');
    await sleep(300);
    const homeMobile = await evaluate(`(() => {
      const vw = window.innerWidth;
      const sw = document.documentElement.scrollWidth;
      const fab = document.querySelector(".ask-fab");
      const kbd = fab?.querySelector("kbd");
      const skyReal = document.querySelector(".sky-real");
      const menuBtn = document.querySelector(".menu-btn");
      const r = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
      };
      const overlaps = (a, b) =>
        Boolean(a && b && a.w > 0 && b.w > 0 && !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t));
      const rf = r(fab);
      const rs = r(skyReal);
      const rm = r(menuBtn);
      return {
        vw,
        sw,
        kbdWidth: kbd ? Math.round(kbd.getBoundingClientRect().width) : 0,
        fabOverlapsSky: overlaps(rf, rs),
        menuClipped: rm ? rm.r > vw + 1 : true,
      };
    })()`);
    expect(
      `home at ${mw}px has zero horizontal overflow`,
      homeMobile.vw === mw && homeMobile.sw <= mw,
      `vw=${homeMobile.vw} sw=${homeMobile.sw}`,
    );
    expect(
      `home at ${mw}px hides desktop Ctrl+. kbd inside .ask-fab`,
      homeMobile.kbdWidth === 0,
      `kbdWidth=${homeMobile.kbdWidth}`,
    );
    expect(`home at ${mw}px keeps .ask-fab clear of .sky-real caption`, !homeMobile.fabOverlapsSky);
    expect(`home at ${mw}px keeps Menu button inside viewport`, !homeMobile.menuClipped);

    // Open mobile menu and verify top clearance below header + hidden .ask-fab
    await evaluate('document.querySelector(".menu-btn")?.click(); true');
    await until("mobile menu open", 'document.documentElement.classList.contains("menu-open")');
    await sleep(250);
    const menuCheck = await evaluate(`(() => {
      const hdr = document.querySelector(".top > .wrap")?.getBoundingClientRect();
      const firstLabel = document.querySelector("#menu .mm-col .label")?.getBoundingClientRect();
      const fab = document.querySelector(".ask-fab");
      const fabOpacity = fab ? parseFloat(getComputedStyle(fab).opacity) : 0;
      return {
        hdrBottom: hdr ? Math.round(hdr.bottom) : 0,
        labelTop: firstLabel ? Math.round(firstLabel.top) : 0,
        fabOpacity,
      };
    })()`);
    expect(
      `mobile menu at ${mw}px starts cleanly below the fixed header`,
      menuCheck.labelTop >= menuCheck.hdrBottom,
      `labelTop=${menuCheck.labelTop} hdrBottom=${menuCheck.hdrBottom}`,
    );
    expect(
      `mobile menu at ${mw}px hides floating .ask-fab while open`,
      menuCheck.fabOpacity < 0.05,
      `fabOpacity=${menuCheck.fabOpacity}`,
    );
    if (mw === 390) await shot("menu-390.png");
    await evaluate('document.querySelector(".menu-btn")?.click(); true');
  }

  // ---- the same screens on a computer: the site's links in the bar, the
  // screens as tabs under it, and no bar at the bottom.
  await size(1280, 800, false);
  for (const [path, title] of [
    ["/ai", "Models"],
    ["/machine", "Machine"],
  ]) {
    await go(path);
    await until(`${path} heading, wide`, 'Boolean(document.querySelector(".tx-app-title"))');
    await sleep(300);
    const wide = await evaluate(`({
      tabs: getComputedStyle(document.querySelector(".tx-app-tabs")).position,
      site: getComputedStyle(document.querySelector(".tx-app-site")).display,
      sw: document.documentElement.scrollWidth,
    })`);
    expect(
      `${path} on a computer has its screens as tabs in the page`,
      wide.tabs === "static",
      wide.tabs,
    );
    expect(`${path} on a computer shows the site's links`, wide.site === "flex", wide.site);
    expect(`${path} on a computer does not scroll sideways`, wide.sw <= 1280, String(wide.sw));
    await shot(`${title.toLowerCase()}-1280.png`);
  }

  for (const note of notes) console.info(`note (not the app's): ${note.slice(0, 200)}`);
  for (const problem of problems) expect("no error in the browser's console", false, problem);
  expect("the app's own code logged no error", problems.length === 0);
}

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "tlonix-chrome-"));
let server = null;
let chrome = null;
let browser = null;
let error = null;
try {
  server = await startBuiltServer();
  chrome = launchChrome(profile);
  browser = await connect(await chrome.endpoint);
  await run(server.origin, browser);
} catch (caught) {
  error = caught;
} finally {
  browser?.close();
  chrome?.child.kill("SIGKILL");
  server?.stop();
  await sleep(200);
  rmSync(profile, { recursive: true, force: true });
}

if (error || failures.length) {
  if (error) console.error(`browser-check: ${error.message}`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  if (server) console.error(`--- server output ---\n${server.log().slice(-3000)}`);
  process.exit(1);
}
console.info(`browser-check: ${checks} checks passed in a real browser`);
