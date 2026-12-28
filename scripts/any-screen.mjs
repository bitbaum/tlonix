#!/usr/bin/env node
// Every page on every screen, in a real browser: what sticks out, what is cut,
// what is squashed, and on the app's own screens what is too small to read or
// to press.
//
//   pnpm run build && pnpm run check:screens        the built server (needs Chrome)
//   node scripts/any-screen.mjs --origin http://localhost:3000 /ai /install.html
//                                                   a server that runs already
//   ... --pictures                                  a picture of every look
//
// The pages and who opens them are in lib/screens.mjs. With DATABASE_URL set a
// second server runs with the portal on, over a database made for this run and
// dropped after it, so sign-in, You, Account, the header's menu and the back
// office are looked at too; CI must have it. Pictures of what failed land in
// browser-check/screens/.
import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startBuiltServer } from "./lib/built-server.mjs";
import { openTab, sleep, startChrome } from "./lib/chrome.mjs";
import { faults, FIXTURE, PLANTED } from "./lib/fits.mjs";
import { APP_SCREENS, HEADER_SCREENS, siteScreens } from "./lib/screens.mjs";

const OUT = join(ROOT, "browser-check", "screens");
const started = Date.now();
const args = process.argv.slice(2);
const flag = (name) => args.includes(name) && Boolean(args.splice(args.indexOf(name), 1));
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
const PICTURES = flag("--pictures");
const ORIGIN = option("--origin");
const TABS = Number(option("--tabs") ?? 6);

// A page is loaded once for a finger and once for a mouse (scripts and styles
// ask), then taken through the sizes of each without loading it again: a phone
// from the narrowest there is, one on its side, a tablet both ways; a small
// laptop, a common monitor and the widest. FEW are the sizes between two others
// that a plain page of the site is spared, or the whole would take minutes.
const KINDS = {
  // The narrow ones alone, for the translations.
  phone: [
    [280, 653],
    [320, 568],
    [390, 844],
  ],
  finger: [
    [280, 653],
    [320, 568],
    [390, 844],
    [844, 390],
    [667, 375],
    [768, 1024],
    [1024, 768],
  ],
  mouse: [
    [1280, 720],
    [1920, 1080],
    [3440, 1440],
  ],
};

// What is smaller than the rule and meant so, each with its reason. It may only shrink.
const MEANT = [
  // The composer's own box around it is what is pressed (@bitbaum/chatkit).
  /textarea\.ck-input .* to press/,
];

const FEW = new Set(["320x568", "667x375", "1024x768", "1920x1080"]);
const sizesOf = (screen, kind) =>
  screen.site && !screen.state && kind !== "phone"
    ? KINDS[kind].filter((size) => !FEW.has(size.join("x")))
    : KINDS[kind];

/** The portal's server: a database of its own, one person in it, and their cookie. */
async function openPortal(databaseUrl) {
  const { default: pg } = await import("pg");
  const run = async (url, work) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return await work(client);
    } finally {
      await client.end();
    }
  };
  const name = `tlonix_screens_${process.pid}`;
  const url = new URL(databaseUrl);
  url.pathname = `/${name}`;
  await run(databaseUrl, (db) => db.query(`CREATE DATABASE ${name}`));
  const drop = () => run(databaseUrl, (db) => db.query(`DROP DATABASE ${name} WITH (FORCE)`));

  let server = null;
  try {
    // The longest there is: MAX_NAME letters without a break, a whole local part.
    const person = { id: "screens", name: "W".repeat(80), email: `${"w".repeat(64)}@example.org` };
    const token = randomBytes(24).toString("hex");
    await run(url.href, async (db) => {
      const folder = join(ROOT, "drizzle");
      for (const file of readdirSync(folder)
        .filter((f) => /^\d.*\.sql$/.test(f))
        .sort()) {
        await db.query(readFileSync(join(folder, file), "utf8"));
      }
      await db.query(
        "INSERT INTO users (id, name, email, email_verified) VALUES ($1, $2, $3, true)",
        [person.id, person.name, person.email],
      );
      const works = Object.keys(
        JSON.parse(readFileSync(join(ROOT, "lib", "library-works.generated.json"), "utf8")),
      );
      for (const work of works.slice(0, 12)) {
        await db.query("INSERT INTO library_saved (user_id, work_id) VALUES ($1, $2)", [
          person.id,
          work,
        ]);
      }
      // One computer in each state, with the longest name there is.
      const states = ["current", "ready", "waiting", "failed", "off"];
      for (const [i, update] of states.entries()) {
        await db.query(
          "INSERT INTO computers (id, user_id, name, token_hash, report, seen_at) VALUES ($1, $2, $3, $1, $4, now())",
          [
            `screen${i}`,
            person.id,
            i ? `Laptop ${i}` : "W".repeat(40),
            JSON.stringify({ version: "26.11", update, updatedAt: new Date().toISOString() }),
          ],
        );
      }
      await db.query(
        "INSERT INTO machine_backups (id, user_id, scheme, ciphertext, size_bytes) VALUES ('screens', $1, 'age-scrypt-v1', 'x', 1)",
        [person.id],
      );
      // A sign-in link nobody mailed: the server itself then makes the session.
      await db.query(
        "INSERT INTO verifications (id, identifier, value, expires_at) VALUES ($1, $2, $3, now() + interval '5 minutes')",
        [
          "screens",
          `magic-link:${token}`,
          JSON.stringify({ type: "magic-link", email: person.email }),
        ],
      );
    });
    server = await startBuiltServer({
      env: {
        TLONIX_PORTAL: "on",
        BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
        DATABASE_URL: url.href,
        // Never used: nothing here asks for a mail.
        RESEND_API_KEY: "re_no_mail_is_sent",
        OWNER_EMAILS: person.email,
      },
    });
    const answer = await fetch(`${server.origin}/api/auth/magic-link/verify?token=${token}`, {
      redirect: "manual",
    });
    const cookies = answer.headers.getSetCookie().map((line) => line.split(";")[0]);
    if (!cookies.some((c) => c.includes("session_token="))) {
      throw new Error(
        `the portal gave no session (${answer.status})\n${server.log().slice(-2000)}`,
      );
    }
    const stop = async () => {
      server.stop();
      await drop();
    };
    return { origin: server.origin, cookies, stop };
  } catch (error) {
    server?.stop();
    await drop().catch(() => {});
    throw error;
  }
}

const slug = (screen, width, height) =>
  `${`${screen.as}${screen.path}${screen.state ?? ""}`.replace(/[^a-z0-9]+/gi, "-").slice(0, 70)}--${width}x${height}.webp`;

/** One screen, on every size of one kind. Returns what is wrong. */
async function look(browser, place, screen, kind) {
  const touch = kind !== "mouse";
  const found = [];
  const tab = await openTab(browser, { browserContextId: place.context });
  const resize = (width, height) =>
    tab.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: touch,
    });
  const drawn = () =>
    tab.evaluate(
      "new Promise((done) => { setTimeout(done, 2000, true); requestAnimationFrame(() => requestAnimationFrame(() => done(true))); })",
    );
  try {
    await tab.send("Page.enable");
    await tab.send("Emulation.setTouchEmulationEnabled", { enabled: touch });
    // Nothing moves: the layout is the same, and a look is a look at the end.
    await tab.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await resize(...KINDS[kind][0]);
    await tab.send("Page.navigate", { url: place.origin + screen.path });
    await tab.until(
      "the page to load",
      'location.href !== "about:blank" && document.readyState === "complete"',
      30_000,
      50,
    );
    const [status, landed] = await tab.evaluate(
      "[performance.getEntriesByType('navigation')[0]?.responseStatus, location.pathname]",
    );
    if (status !== (screen.status ?? 200) || landed !== screen.path.split(/[?#]/)[0]) {
      return [{ size: kind, what: `answers ${status} at ${landed}` }];
    }
    await tab.evaluate("document.fonts.ready.then(() => true)");
    if (screen.before)
      await tab.until("the page to be ready", `Boolean(${screen.before})`, 10_000, 50);
    if (screen.act) {
      // Until the app has taken the page over, a press does nothing: press again.
      await tab.until(
        "the press to be answered",
        screen.ready
          ? `Boolean(${screen.ready}) || (${screen.act}, false)`
          : `(${screen.act}, true)`,
        10_000,
        300,
      );
    } else if (screen.ready) await tab.until("the screen", `Boolean(${screen.ready})`, 10_000, 50);
    await sleep(150);
    for (const [width, height] of sizesOf(screen, kind)) {
      await resize(width, height);
      await drawn();
      const wrong = await tab.evaluate(
        `(${faults})(${JSON.stringify({ width, height, touch, letters: !screen.site && !screen.office })})`,
      );
      for (const fault of [...wrong]) {
        if (MEANT.some((meant) => meant.test(fault.what))) wrong.splice(wrong.indexOf(fault), 1);
      }
      if (screen.also) {
        // A frame in the page settles a moment after the page does.
        for (let i = 0; i < 15 && (await tab.evaluate(screen.also)).length; i++) await sleep(200);
        for (const what of await tab.evaluate(screen.also)) wrong.push({ rule: "also", what });
      }
      for (const fault of wrong) found.push({ size: `${width}x${height}`, ...fault });
      if (PICTURES || wrong.length) {
        const { data } = await tab.send("Page.captureScreenshot", { format: "webp", quality: 70 });
        writeFileSync(join(OUT, slug(screen, width, height)), Buffer.from(data, "base64"));
      }
    }
  } catch (error) {
    found.push({ size: kind, rule: "open", what: `could not be looked at: ${error.message}` });
  } finally {
    await tab.close().catch(() => {});
  }
  return found;
}

/** The looking itself is tried first, on a page with one of each fault. */
async function trust(browser) {
  const tab = await openTab(browser);
  await tab.send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 568,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await tab.send("Page.navigate", { url: `data:text/html,${encodeURIComponent(FIXTURE)}` });
  await tab.until("the page of faults", "Boolean(document.querySelector('#last'))");
  const rules = (
    await tab.evaluate(`(${faults})({ width: 320, height: 568, touch: true, letters: true })`)
  ).map((f) => f.rule);
  await tab.close();
  const missed = PLANTED.filter((rule) => !rules.includes(rule));
  if (missed.length) throw new Error(`the check no longer sees: ${missed.join(", ")}`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const failures = new Map();
const closers = [];
let error = null;
let looks = 0;
let screens = [...siteScreens(ROOT), ...APP_SCREENS, ...HEADER_SCREENS];
try {
  const places = {};
  if (ORIGIN) {
    // A server that runs already: only it knows who is signed in, so what is
    // opened by itself is what everybody sees, and the rest when it is named.
    screens = args.length
      ? args.flatMap((path) => {
          const known = screens.filter((s) => s.path === path);
          return known.length ? known : [{ path, as: "guest" }];
        })
      : screens.filter((s) => s.as === "guest");
    places.guest = places.visitor = places.person = { origin: ORIGIN };
  } else {
    const off = await startBuiltServer();
    closers.push(async () => off.stop());
    places.guest = { origin: off.origin };
    if (process.env.DATABASE_URL) {
      const portal = await openPortal(process.env.DATABASE_URL);
      closers.push(portal.stop);
      places.visitor = { origin: portal.origin };
      places.person = { origin: portal.origin, cookies: portal.cookies };
    } else if (process.env.CI) {
      throw new Error("DATABASE_URL is not set, so half the app would go unseen");
    } else {
      screens = screens.filter((s) => s.as === "guest");
      console.info("any-screen: no DATABASE_URL, so the portal's screens are not looked at");
    }
  }
  const chrome = await startChrome();
  closers.push(chrome.stop);
  await trust(chrome.browser);
  // Cookies do not know ports: the signed-in person gets a jar of their own.
  for (const place of new Set(Object.values(places))) {
    const { browserContextId } = await chrome.browser.send("Target.createBrowserContext");
    place.context = browserContextId;
    if (place.cookies) {
      await chrome.browser.send("Storage.setCookies", {
        browserContextId,
        cookies: place.cookies.map((cookie) => ({
          name: cookie.slice(0, cookie.indexOf("=")),
          value: cookie.slice(cookie.indexOf("=") + 1),
          url: place.origin.replace("http:", "https:"),
          secure: true,
          httpOnly: true,
        })),
      });
    }
  }
  const queue = screens.flatMap((screen) =>
    (screen.only ? [screen.only] : ["finger", "mouse"]).map((kind) => ({ screen, kind })),
  );
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { screen, kind } = next;
      for (const { size, what } of await look(chrome.browser, places[screen.as], screen, kind)) {
        // One sentence a fault, however many sizes it is seen at.
        const who = { guest: "", visitor: " (portal on)", person: " (signed in)" }[screen.as];
        const where = `${screen.path}${screen.state ? `, ${screen.state}` : ""}${who}`;
        const key = `${where}: ${what}`;
        failures.set(key, [...(failures.get(key) ?? []), size].filter(Boolean));
      }
      looks += sizesOf(screen, kind).length;
    }
  };
  await Promise.all(Array.from({ length: TABS }, worker));
} catch (caught) {
  error = caught;
} finally {
  for (const close of closers.reverse()) {
    await close().catch((e) => console.error(`any-screen: ${e.message}`));
  }
}

const seconds = Math.round((Date.now() - started) / 1000);
if (error || failures.size) {
  if (error) console.error(`any-screen: ${error.message}`);
  for (const [what, sizes] of [...failures].sort(([a], [b]) => a.localeCompare(b))) {
    console.error(`  FAIL ${what}${sizes.length ? ` [${sizes.join(", ")}]` : ""}`);
  }
  if (failures.size) {
    console.error(
      `any-screen: ${failures.size} things do not fit, in ${looks} looks at ${screens.length} screens (${seconds} s). Pictures: browser-check/screens/`,
    );
  }
  process.exit(1);
}
console.info(
  `any-screen: ${screens.length} screens fit from 280 to 3440 pixels, ${looks} looks in ${seconds} s`,
);
