// What any-screen.mjs opens: every page of the site and every screen of the
// app, each as the person who sees it. any-screen.test.ts fails when a page
// exists that is not here.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TOKEN = "A".repeat(43);

/** Clicks what matches, by its words where given. */
const press = (selector, words = "") =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.includes(${JSON.stringify(words)})).click()`;

/**
 * as     guest    nobody is signed in, the portal is off (how the box starts)
 *        visitor  nobody is signed in, the portal is on
 *        person   signed in, with the longest name and address there can be;
 *                 they also run Tlonix, so the back office opens
 * ready  what must be there before anything is measured
 * act    what is done first: a sheet or a menu opened
 * office the back office: its letters and buttons are @bitbaum/adminkit's, and
 *        checked there; here only that it fits
 * also   more to look at on this screen; returns sentences, none when all is well
 */
export const APP_SCREENS = [
  { path: "/ask/embed", as: "guest", ready: "document.querySelector('textarea')" },
  {
    path: "/ask/embed?theme=day&route=/technology.html",
    as: "guest",
    ready: "document.querySelector('.tx-ask-ctx')",
  },
  { path: "/ai", as: "guest" },
  {
    path: "/ai",
    state: "a key being entered",
    // A server without a secret keeps no key, and offers none.
    as: "visitor",
    act: press("button", "Add a key"),
    ready: "document.querySelector('#ck-model-key')?.checkVisibility()",
  },
  {
    path: "/ai",
    state: "every model unfolded",
    as: "guest",
    act: `document.querySelectorAll("details.tx-fold").forEach((one) => (one.open = true))`,
    ready: "document.querySelector('.tx-fold[open] .tx-option')?.checkVisibility()",
  },
  {
    path: "/ai?connected=no",
    state: "OpenRouter did not connect",
    as: "guest",
    ready: "document.querySelector('.tx-card-note[role=alert]')",
  },
  { path: "/machine", as: "guest" },
  { path: `/signup/confirm?token=${TOKEN}`, as: "guest" },
  { path: `/signup/unsubscribe?token=${TOKEN}`, as: "guest" },
  { path: "/no-such-page", as: "guest", status: 404 },

  { path: "/sign-in", as: "visitor" },
  { path: "/sign-in?deleted=1", as: "visitor" },
  { path: "/account/menu", as: "visitor" },
  { path: "/machine", as: "visitor" },

  { path: "/me", as: "person" },
  { path: "/me/security", as: "person" },
  { path: "/me/saved", as: "person" },
  { path: "/me/computers", as: "person" },
  {
    path: "/me/computers",
    state: "a computer about to be unlinked",
    as: "person",
    act: press(".tx-computers button", "Unlink"),
    ready: "document.querySelector('.tx-computer-edit')",
  },
  { path: "/link", as: "person" },
  {
    path: "/link?from=computer#ABCD-1234:laptop",
    state: "the code filled in by the computer",
    as: "person",
  },
  { path: "/ai", as: "person" },
  { path: "/manage", as: "person", office: true },
  { path: "/manage/inbox", as: "person", office: true },
  { path: "/manage/people", as: "person", office: true },
  { path: "/manage/health", as: "person", office: true },
  { path: "/manage/money", as: "person", office: true },
  { path: "/manage/numbers", as: "person", office: true },
  { path: "/manage/join?t=none", as: "person", office: true },
];

/** What the app puts on a page of the site: the account control, and Virgil. */
const CONTROL = "document.querySelector('.tlx-account iframe')?.contentDocument";
const VIRGIL = "document.querySelector('.ask-panel iframe')?.contentDocument";
export const HEADER_SCREENS = [
  {
    path: "/",
    state: "Virgil open, after an answer",
    as: "guest",
    site: true,
    before: "typeof window.tlonixAskPanel === 'function'",
    // The longest a model is called, so the header has the least room there is.
    act: `(() => {
      if (window.asked) return;
      window.asked = true;
      localStorage.setItem("tlonix-model-v1", JSON.stringify({ freePick: "maker/a-model-with-a-very-long-name-of-its-own" }));
      window.tlonixAskPanel("How do I install Tlonix?");
    })()`,
    ready: `[...(${VIRGIL}?.querySelectorAll(".tx-ask-btn") ?? [])].some((b) => b.textContent === "New")`,
    also: `(() => {
      const panel = document.querySelector(".ask-panel").getBoundingClientRect();
      const d = ${VIRGIL};
      const said = [];
      if ((innerWidth <= 640 || innerHeight <= 480) && (panel.width < innerWidth - 1 || panel.height < innerHeight - 1)) said.push("Virgil's panel is not the whole of a small screen");
      const name = d.querySelector(".tx-ask-name");
      if (name.scrollWidth > name.clientWidth + 1) said.push("Virgil's name is cut");
      const row = [".tx-ask-name", ".tx-ask-ctx", ".tx-ask-model-chip", ".tx-ask-btn", ".tx-ask-close"]
        .map((s) => d.querySelector(s)).filter((el) => el?.checkVisibility()).map((el) => el.getBoundingClientRect());
      if (row.some((r, i) => i && r.left < row[i - 1].right - 0.5)) said.push("things in Virgil's header lie on each other");
      if (row.at(-1).right > panel.width) said.push("Virgil's Close leaves the screen");
      const room = d.querySelector(".ck-screen-dock").getBoundingClientRect().top - d.querySelector(".ck-screen-header").getBoundingClientRect().bottom;
      if (room < 120) said.push("Virgil's answer has only " + Math.round(room) + "px of height");
      const thread = d.querySelector(".ck-thread");
      thread.scrollTop = thread.scrollHeight;
      const card = [...d.querySelectorAll(".tx-screen-card")].at(-1);
      if (!card) said.push("Virgil suggests no page after an answer");
      else if (card.getBoundingClientRect().bottom > d.querySelector(".ck-composer").getBoundingClientRect().top) said.push("the pages Virgil suggests lie under the box to type in");
      return said;
    })()`,
  },
  {
    path: "/",
    state: "Sign in in the header",
    as: "visitor",
    site: true,
    ready: `${CONTROL}?.querySelector('.acct-signin')`,
  },
  {
    path: "/",
    state: "the account menu open",
    as: "person",
    site: true,
    before: `${CONTROL}?.querySelector('.acct-trigger')`,
    act: `${CONTROL}.querySelector('.acct-trigger').click()`,
    ready: `${CONTROL}?.querySelector('.acct-panel')`,
    also: `(() => {
      const frame = document.querySelector(".tlx-account iframe").getBoundingClientRect();
      const box = ${CONTROL}.querySelector(".acct-panel").getBoundingClientRect();
      const left = frame.left + box.left, right = frame.left + box.right;
      const said = [];
      if (left < 0 || right > innerWidth + 0.5) said.push("the account menu leaves the screen (" + Math.round(left) + " to " + Math.round(right) + ")");
      if (box.width < Math.min(260, innerWidth - 50)) said.push("the account menu is only " + Math.round(box.width) + "px wide");
      return said;
    })()`,
  },
];

/**
 * The site's pages, read from site/. English is opened on every kind of
 * screen. The translations are the same pages with longer words, so each page
 * is opened in one other language, in turn, on the narrow phones, where words are cut.
 */
export function siteScreens(root) {
  const site = join(root, "site");
  const address = (dir, file) => (file === "index.html" ? dir || "/" : `${dir}/${file}`);
  const pages = readdirSync(site).filter((file) => file.endsWith(".html"));
  const languages = JSON.parse(readFileSync(join(site, "i18n", "locales.json"), "utf8"))
    .map((l) => l.code)
    .filter((code) => code !== "en");
  return [
    ...pages.map((file) => ({ path: address("", file), as: "guest", site: true })),
    ...pages.flatMap((file, i) => {
      const code = languages[i % languages.length];
      return existsSync(join(site, code, file))
        ? [{ path: address(`/${code}`, file), as: "guest", site: true, only: "phone" }]
        : [];
    }),
  ];
}
