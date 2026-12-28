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
// Whether every page fits every screen is any-screen.mjs, the other half of
// `pnpm run check:browser`.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startBuiltServer } from "./lib/built-server.mjs";
import { openTab, sleep, startChrome } from "./lib/chrome.mjs";

const OUT = join(ROOT, "browser-check");
const QUESTION = "What happens when an update breaks something?";

const failures = [];
let checks = 0;
function expect(what, ok, detail = "") {
  checks++;
  if (!ok) failures.push(detail ? `${what}: ${detail}` : what);
}

// Only what the app's own code says: the site's pages are not this check's.
const OURS = /\/ask\/|\/_next\/|\/api\/|Content Security Policy|Permissions policy/i;

async function run(origin, browser) {
  const { send: page, evaluate, until, on } = await openTab(browser);

  const problems = [];
  const notes = [];
  on((event) => {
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

  // ---- so does a tap on the page that shows above the sheet
  await evaluate("window.tlonixAskPanel(); true");
  await evaluate("document.elementFromPoint(195, 20).click(); true");
  expect(
    "a tap above the sheet puts it away",
    await evaluate('document.querySelector(".ask-panel").hidden'),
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

  // ---- a link the chat package writes itself is handed to the page too: those
  // pages refuse to be framed, and the panel would be lost
  const handed = await evaluate(`new Promise((resolve) => {
    const said = (event) => {
      event.stopImmediatePropagation();
      resolve(event.data.href);
    };
    window.addEventListener("message", said, { capture: true, once: true });
    setTimeout(() => {
      window.removeEventListener("message", said, true);
      resolve("nothing");
    }, 3000);
    const link = (${FRAME}).createElement("a");
    link.href = "/manual.html";
    (${FRAME}).body.append(link);
    link.click();
    link.remove();
  })`);
  expect("a plain link in the panel is for the page", handed === "/manual.html", String(handed));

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

  // ---- the questions fit the page: the Library's own, and the Frontier's papers
  await size(390, 844, true);
  for (const [page, wanted] of [
    ["/library.html", '"Girard"'],
    [
      "/frontier.html",
      'document.querySelector(".fr-entry h3, .fr-entry h2").textContent.trim().slice(0, 30)',
    ],
  ]) {
    await go(page);
    const offered = await until(
      `the questions on ${page}`,
      `(() => {
        if (typeof window.tlonixAskPanel !== "function") return false;
        if (page.startsWith("/frontier") && !document.querySelector(".fr-entry")) return false;
        if (!document.querySelector(".ask-panel")) window.tlonixAskPanel();
        const chat = document.querySelector(".ask-panel iframe")?.contentDocument?.body;
        return Boolean(chat?.innerText.includes(${wanted}));
      })()`.replace("page.startsWith", `${JSON.stringify(page)}.startsWith`),
      15_000,
    ).catch(() => false);
    expect(`the guide offers questions about ${page}`, Boolean(offered));
  }
  await evaluate(
    `[...document.querySelector(".ask-panel iframe").contentDocument.querySelectorAll("button")].find((b) => b.textContent.includes("Explain “")).click()`,
  );
  const about = await until(
    "the paper that was picked",
    `document.querySelector(".ask-panel iframe").contentDocument.querySelector(".tx-ask-paper-t")?.textContent`,
    8_000,
  ).catch(() => "");
  expect("a paper picked from the questions is the one asked about", Boolean(about), about);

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
    // A person's own screens (components/portal/shell.tsx) are pages of this
    // site like any other: the same header, menu and footer, the screens as a
    // row under the title. Nothing scrolls sideways, and every choice is big
    // enough for a finger.
    for (const [path, title] of [
      ["/ai", "AI"],
      ["/machine", "Set up a computer"],
    ]) {
      await go(path);
      await until(`${path} heading`, 'Boolean(document.querySelector(".tx-app-title"))');
      await sleep(300);
      const screen = await evaluate(`(() => {
        const tabs = document.querySelector(".tx-set-nav");
        const touch = [...document.querySelectorAll(".tx-set-link, .tx-option, .tx-switch, .tx-btn, .tx-links a")];
        return {
          vw: window.innerWidth,
          vh: window.innerHeight,
          sw: document.documentElement.scrollWidth,
          h1: document.querySelector(".tx-app-title")?.textContent?.trim() || "",
          tabsFixed: tabs ? getComputedStyle(tabs).position === "fixed" : true,
          header: Boolean(document.querySelector(".top .brand")?.checkVisibility() && document.querySelector(".menu-btn")?.checkVisibility()),
          footer: Boolean(document.querySelector("footer a")),
          current: document.querySelector('.tx-set-link[aria-current="page"]')?.textContent?.trim() || "",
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
        `${path} at ${mw}px has the site's header, menu and footer, and its screens in the page`,
        screen.header && screen.footer && !screen.tabsFixed,
        `header=${screen.header} footer=${screen.footer} fixed=${screen.tabsFixed}`,
      );
      expect(
        `${path} at ${mw}px marks ${title} among the screens`,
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

    // On a page to read, Ask Virgil stands in the bar along the bottom, on nothing the page says
    await go("/library.html");
    await until("the Ask button", 'Boolean(document.querySelector(".ask-fab"))');
    await sleep(300);
    const askBar = await evaluate(`(() => {
      const b = document.querySelector(".ask-fab").getBoundingClientRect();
      return { top: Math.round(innerHeight - b.top), pad: parseFloat(getComputedStyle(document.body).paddingBottom) };
    })()`);
    expect(
      `library at ${mw}px keeps .ask-fab inside the bottom bar, which the page ends above`,
      askBar.top > 0 && askBar.top <= askBar.pad,
      `top=${askBar.top} pad=${askBar.pad}`,
    );
    await go("/");
    await until("home again", 'Boolean(document.querySelector(".menu-btn"))');
    await sleep(300);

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

  // ---- the same screens on a computer: the site's own header, and the
  // sections in a list beside the page.
  await size(1280, 800, false);
  for (const [path, title] of [
    ["/ai", "AI"],
    ["/machine", "Set up a computer"],
  ]) {
    await go(path);
    await until(`${path} heading, wide`, 'Boolean(document.querySelector(".tx-app-title"))');
    await sleep(300);
    const wide = await evaluate(`({
      tabs: getComputedStyle(document.querySelector(".tx-set-nav")).position,
      site: Boolean(document.querySelector(".top .nav-g")?.checkVisibility()),
      sw: document.documentElement.scrollWidth,
    })`);
    expect(
      `${path} on a computer has its sections in a list beside the page`,
      wide.tabs === "sticky",
      wide.tabs,
    );
    expect(`${path} on a computer shows the site's links`, wide.site, String(wide.site));
    expect(`${path} on a computer does not scroll sideways`, wide.sw <= 1280, String(wide.sw));
    await shot(`${title.toLowerCase()}-1280.png`);
  }

  for (const note of notes) console.info(`note (not the app's): ${note.slice(0, 200)}`);
  for (const problem of problems) expect("no error in the browser's console", false, problem);
  expect("the app's own code logged no error", problems.length === 0);
}

mkdirSync(OUT, { recursive: true });
let server = null;
let chrome = null;
let error = null;
try {
  server = await startBuiltServer();
  chrome = await startChrome();
  await run(server.origin, chrome.browser);
} catch (caught) {
  error = caught;
} finally {
  await chrome?.stop();
  server?.stop();
}

if (error || failures.length) {
  if (error) console.error(`browser-check: ${error.message}`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  if (server) console.error(`--- server output ---\n${server.log().slice(-3000)}`);
  process.exit(1);
}
console.info(`browser-check: ${checks} checks passed in a real browser`);
