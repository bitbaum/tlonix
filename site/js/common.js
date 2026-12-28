// Everything every page shares: the header, the footer, the section index, reveal on scroll,
// copyable commands, and images that fail quietly. The header and footer are written here once,
// so nine pages cannot drift apart.
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

// Words a script writes go through t(). On a page in another language, <locale>/messages.js has set self.MSG
// (English -> translation; tools/i18n/build.py writes it from i18n/<locale>.json, and lists every t("...") in en.json).
// t() is the fleet's ICU formatter (@bitbaum/langkit, js/vendor/langkit-format.js): {name}, plurals, select and
// numbers, the same answers next-intl gives, e.g. t("{n, plural, one {# try} other {# tries}}", { n }).
// A language is a whole page load (soft navigation never crosses one), so self.MSG is fixed for the page.
const LANG = document.documentElement.lang || "en";
const t = langkit.createFormatter({ locale: LANG, messages: self.MSG });

// A page the server renders (signing in, a person's own screens; components/site-frame.tsx): the same header and footer,
// but its <main> is not swapped for a file's, and it has no translated files to switch to yet.
const OWN = document.documentElement.dataset.own != null;

const REPO = "https://github.com/bitbaum/tlonix";
// Loki's feedback widget, off until a token is set here. Turning it on is the site's one request to another
// origin, so the server's CSP must allow it first (script-src and connect-src https://loki.orangecat.ch,
// and microphone=(self) for Talk). The token is public by design: write-only, bound to this site's origin.
const FEEDBACK = { token: "", src: "https://loki.orangecat.ch/widget.js" };
// Ask (the guide answers questions about the site) and early-access sign-up: off until their endpoints exist
// on this site's server (/api/ask, /api/signup). Turning one on is one word here.
const FLAGS = { ask: true, signup: true, issues: false }; // issues: the tracker has issues worth pointing at

// A page's own scripts run once per page: at load, and again each time soft navigation brings the next page in.
// onPage(fn) runs fn now and after every navigation, with an AbortSignal that ends with that page: pass it to
// listeners on window and document, and disconnect observers and stop timers when it aborts.
const page = { ctl: new AbortController(), inits: [] };
function onPage(fn) {
  page.inits.push(fn);
  try { fn(page.ctl.signal); } catch (e) { window.reportError?.(e); }
}
// The menu: three groups, each item a page, a line, and a small drawn sign.
const GLYPH = {
  worlds: '<circle cx="10" cy="10" r="6.5"/><path d="M3.5 11.5c3-1.6 10-1.6 13 0"/>',
  sky: '<circle cx="10" cy="11.5" r="3"/><path d="M2.5 15.5h15M10 3.5v2.5M4.3 6l1.7 1.7M15.7 6 14 7.7"/>',
  ahead: '<path d="M4 16 16 4M8.5 4H16v7.5"/>',
  books: '<path d="M4 3.5h3.5v13H4zM7.5 3.5H11v13H7.5zM11.8 4.6l3-.8 3 12-3 .8z"/>',
  guide: '<path d="M10 3.5c.6 3.6 2.9 5.9 6.5 6.5-3.6.6-5.9 2.9-6.5 6.5-.6-3.6-2.9-5.9-6.5-6.5 3.6-.6 5.9-2.9 6.5-6.5z"/>',
  hardware: '<rect x="5" y="5" width="10" height="10" rx="1.5"/><path d="M8 2.5v2.5M12 2.5v2.5M8 15v2.5M12 15v2.5M2.5 8H5M2.5 12H5M15 8h2.5M15 12h2.5"/>',
  orbis: '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5c-2.6 2.2-2.6 10.8 0 13M10 3.5c2.6 2.2 2.6 10.8 0 13M3.5 10h13"/>',
  layers: '<path d="M10 3.5 17 7l-7 3.5L3 7zM3 10.5 10 14l7-3.5M3 14l7 3.5 7-3.5"/>',
  paper: '<path d="M5.5 2.5h6l3 3v12h-9zM11.5 2.5v3h3M8 9.5h4.5M8 12.5h4.5"/>',
  manual: '<path d="M4 4.5c2.5-1 4.5-1 6 .5 1.5-1.5 3.5-1.5 6-.5v11c-2.5-1-4.5-1-6 .5-1.5-1.5-3.5-1.5-6-.5zM10 5v11"/>',
  mission: '<path d="M10 17V4M10 4.5h6l-1.5 2.5L16 9.5h-6"/>',
  code: '<path d="M7.5 6 3.5 10l4 4M12.5 6l4 4-4 4"/>',
  road: '<path d="M4 17c0-5 12-3 12-8 0-3-3-5.5-6-5.5"/><circle cx="10" cy="3.5" r="1"/>',
  hand: '<path d="M10 4v12M4 10h12"/>',
  log: '<path d="M4 4.5h12M4 8.5h12M4 12.5h8M4 16.5h5"/>',
  frontier: '<path d="M3 16.5h14M5 16.5c0-6 3-10 7-12M9 16.5c0-4 2-7 5-8.5M13 16.5c0-2 1-3.5 3-4.5"/>',
  install: '<path d="M10 3v9.5M6 8.5l4 4 4-4M4 16.5h12"/>',
  spiral: '<circle cx="10" cy="10" r="6.5"/><circle cx="11.4" cy="9.3" r="4.3"/><circle cx="12.3" cy="9.4" r="2.2"/>',
  music: '<path d="M8.5 15V5.5l8-1.5V13.5"/><circle cx="6.5" cy="15" r="2"/><circle cx="14.5" cy="13.5" r="2"/>',
  shield: '<path d="M10 3l6 2.5V10c0 3.6-2.5 6.2-6 7.5-3.5-1.3-6-3.9-6-7.5V5.5z"/>',
  apps: '<rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1"/><rect x="11" y="3.5" width="5.5" height="5.5" rx="1"/><rect x="3.5" y="11" width="5.5" height="5.5" rx="1"/><rect x="11" y="11" width="5.5" height="5.5" rx="1"/>',
};
const MENU = [
  { name: t("See it"), items: [
    { href: "sky.html", label: t("The sky"), line: t("Yours, now, computed, not painted"), g: "sky" },
    { href: "worlds.html", label: t("Worlds"), line: t("A description becomes a place, one a day"), g: "worlds" },
    { href: "music.html", label: t("Music"), line: t("Klangy: say what you feel, hear it, mix it, change it"), g: "music" },
    { href: "spiral.html", label: t("The spiral"), line: t("Where the sign comes from"), g: "spiral" },
  ] },
  { name: t("Use it"), items: [
    { href: "start.html", label: t("Getting started"), line: t("Download, try, install, first change, go back"), g: "road" },
    { href: "install.html", label: t("Install"), line: t("Try it, then install it"), g: "install" },
    { href: "apps.html", label: t("Apps & switching"), line: t("Kitty + Zellij, Photoshop, Office, games — free or paid"), g: "apps" },
    { href: "guide.html", label: t("Virgil, the guide"), line: t("Meta+Space: say it, keep it or undo it"), g: "guide" },
    { href: "manual.html", label: t("Manual"), line: t("Every setting and command, and the glossary"), g: "manual" },
    { href: "hardware.html", label: t("Hardware"), line: t("Open machines it runs on"), g: "hardware" },
  ] },
  { name: t("Why"), items: [
    { href: "mission.html", label: t("Mission and roadmap"), line: t("Why, in what order, what comes next"), g: "mission" },
    { href: "technology.html", label: t("How it works"), line: t("Layers, generations, the store"), g: "layers" },
    { href: "sovereignty.html", label: t("Technologies of freedom"), line: t("Data resilience, open AI, private networks, robotics and energy"), g: "shield" },
    { href: "thesis.html", label: t("Where this is going"), line: t("Claims, and what would prove them wrong"), g: "ahead" },
    { href: "orbis.html", label: t("The Orbis"), line: t("Machines that check each other's work"), g: "orbis" },
    { href: "library.html", label: t("Library"), line: t("Works that help understand it, and the arguments against"), g: "books" },
    { href: "frontier.html", label: t("Frontier"), line: t("New research, as it is published"), g: "frontier" },
    { href: "whitepaper.html", label: t("White paper"), line: t("Architecture, trust model, threat model"), g: "paper" },
  ] },
  { name: t("Join"), items: [
    { href: "contribute.html", label: t("Contribute"), line: t("Code, art, music, testing, ideas"), g: "hand" },
    { href: "log.html", label: t("Log"), line: t("What changed, and when; a feed to follow"), g: "log" },
    { href: REPO, label: t("GitHub"), line: t("Read the code; star it to follow"), g: "code" },
  ] },
];
const here = location.pathname.split("/").pop() || "index.html";
// The languages of the site (i18n/locales.json; tools/i18n/build.py --check keeps the two equal). English is the root;
// every other language is a folder one level down whose pages carry <base href="../">, so shared files are found
// from either. A link this script writes to a page is pointed into the reader's language with local().
const LOCALES = [["en","English"],["de","Deutsch"],["fr","Français"],["es","Español"],["pt-BR","Português"],["ru","Русский"],["ja","日本語"],["zh","中文"],["ko","한국어"]];
const LOC = document.documentElement.dataset.locale || "";
const local = (href) => (LOC && /^[\w.-]+\.html(#.*)?$/.test(href) ? `${LOC}/${href}` : href);

// The logo, inline so it takes the page's ink and accent (img/brand/*.svg are the same drawings).
const WORDMARK = `<svg class="wordmark" aria-hidden="true" viewBox="-75 -877 4905 952" fill="currentColor"><path data-word="TLÖNIX" d="M199.0 -605C268.0 -605 281.0 -599 281.0 -544V-81C281.0 -23 266.0 -12 187.0 -12C183.0 -12 183.0 0 187.0 0C224.0 0 269.0 -2 320.0 -2C373.0 -2 417.0 0 454.0 0C457.0 0 457.0 -12 454.0 -12C373.0 -12 361.0 -23 361.0 -81V-542C361.0 -597 372.0 -605 442.0 -605C528.0 -605 571.0 -565 580.0 -461C580.0 -458 591.0 -457 591.0 -461C591.0 -493 596.0 -608 601.0 -650C601.0 -655 590.0 -655 589.0 -650C582.0 -629 559.0 -625 513.0 -625C461.0 -625 413.0 -622 320.0 -622C245.0 -622 176.0 -623 119.0 -625C100.0 -625 64.0 -627 64.0 -647C64.0 -654 52.0 -653 52.0 -647C52.0 -601 43.0 -496 38.0 -461C38.0 -457 50.0 -458 50.0 -460C73.0 -562 116.0 -605 199.0 -605ZM1051.0 -85V-543C1051.0 -600 1062.0 -613 1132.0 -613C1135.0 -613 1135.0 -625 1132.0 -625C1099.0 -625 1058.0 -622 1011.0 -622C965.0 -622 922.0 -625 890.0 -625C887.0 -625 887.0 -613 890.0 -613C960.0 -613 972.0 -601 972.0 -544V-81C972.0 -23 960.0 -12 890.0 -12C887.0 -12 887.0 0 890.0 0H1356.0C1367.0 0 1371.0 -4 1371.0 -15C1371.0 -61 1376.0 -122 1380.0 -161C1380.0 -165 1369.0 -165 1369.0 -162C1352.0 -79 1295.0 -23 1209.0 -23H1124.0C1062.0 -23 1051.0 -32 1051.0 -85ZM1980.0 12C2170.0 12 2331.0 -133 2331.0 -319C2331.0 -480 2212.0 -636 2015.0 -636C1853.0 -636 1663.0 -529 1663.0 -312C1663.0 -136 1788.0 12 1980.0 12ZM2015.0 -10C1861.0 -10 1754.0 -156 1754.0 -347C1754.0 -511 1834.0 -612 1974.0 -612C2137.0 -612 2240.0 -477 2240.0 -291C2240.0 -110 2142.0 -10 2015.0 -10ZM1913.0 -712C1940.0 -712 1958.0 -729 1958.0 -758C1958.0 -785 1941.0 -802 1913.0 -802C1885.0 -802 1867.0 -786 1867.0 -758C1867.0 -730 1884.0 -712 1913.0 -712ZM2088.0 -712C2115.0 -712 2133.0 -729 2133.0 -758C2133.0 -785 2116.0 -802 2088.0 -802C2060.0 -802 2042.0 -786 2042.0 -758C2042.0 -730 2059.0 -712 2088.0 -712ZM2722.0 -114C2722.0 -45 2696.0 -12 2638.0 -12C2635.0 -12 2635.0 0 2638.0 0L2736.0 -2C2771.0 -2 2800.0 0 2827.0 0C2830.0 0 2830.0 -12 2827.0 -12C2773.0 -12 2748.0 -45 2748.0 -114V-541L3217.0 15C3218.0 16 3228.0 16 3228.0 13V-510C3228.0 -579 3255.0 -613 3310.0 -613C3313.0 -613 3313.0 -625 3310.0 -625C3283.0 -625 3249.0 -622 3216.0 -622C3181.0 -622 3152.0 -625 3125.0 -625C3122.0 -625 3122.0 -613 3125.0 -613C3179.0 -613 3203.0 -579 3203.0 -510V-123L2830.0 -573C2798.0 -612 2799.0 -625 2782.0 -625C2768.0 -625 2740.0 -623 2708.0 -623L2635.0 -625C2632.0 -625 2632.0 -613 2635.0 -613C2662.0 -613 2688.0 -603 2722.0 -569ZM3758.0 -81V-542C3758.0 -599 3769.0 -613 3839.0 -613C3842.0 -613 3842.0 -625 3839.0 -625C3806.0 -625 3766.0 -622 3717.0 -622C3671.0 -622 3629.0 -625 3595.0 -625C3592.0 -625 3592.0 -613 3595.0 -613C3665.0 -613 3678.0 -601 3678.0 -544V-81C3678.0 -23 3665.0 -12 3595.0 -12C3592.0 -12 3592.0 0 3595.0 0C3629.0 0 3671.0 -2 3717.0 -2C3766.0 -2 3805.0 0 3839.0 0C3842.0 0 3842.0 -12 3839.0 -12C3768.0 -12 3758.0 -23 3758.0 -81ZM4515.0 0C4550.0 0 4590.0 -2 4644.0 -2L4743.0 0C4746.0 0 4746.0 -12 4743.0 -12C4691.0 -12 4658.0 -32 4624.0 -83L4456.0 -339L4576.0 -503C4631.0 -578 4684.0 -613 4726.0 -613C4730.0 -613 4730.0 -625 4726.0 -625C4695.0 -625 4679.0 -622 4644.0 -622C4590.0 -622 4563.0 -625 4527.0 -625C4523.0 -625 4523.0 -613 4527.0 -613C4591.0 -613 4598.0 -573 4551.0 -506L4445.0 -355L4302.0 -573C4282.0 -604 4297.0 -613 4339.0 -613C4343.0 -613 4343.0 -625 4339.0 -625C4304.0 -625 4257.0 -622 4202.0 -622C4177.0 -622 4148.0 -625 4123.0 -625C4120.0 -625 4120.0 -613 4123.0 -613C4166.0 -613 4197.0 -593 4233.0 -538L4394.0 -292L4265.0 -116C4213.0 -45 4160.0 -12 4118.0 -12C4114.0 -12 4114.0 0 4118.0 0C4150.0 0 4165.0 -2 4201.0 -2C4255.0 -2 4281.0 0 4318.0 0C4322.0 0 4322.0 -12 4318.0 -12C4254.0 -12 4244.0 -49 4290.0 -114L4405.0 -276L4552.0 -51C4573.0 -20 4557.0 -12 4515.0 -12C4512.0 -12 4512.0 0 4515.0 0Z"/></svg>`;
const EMBLEM = `<svg class="emblem" aria-hidden="true" viewBox="0 0 100 100" fill="currentColor"><path fill-rule="evenodd" d="M3.000 50.000a47.000 47.000 0 1 0 94.000 0a47.000 47.000 0 1 0 -94.000 0ZM19.382 45.223a37.600 37.600 0 1 0 75.200 0a37.600 37.600 0 1 0 -75.200 0ZM33.669 45.358a30.080 30.080 0 1 0 60.160 0a30.080 30.080 0 1 0 -60.160 0ZM44.028 48.592a24.064 24.064 0 1 0 48.128 0a24.064 24.064 0 1 0 -48.128 0ZM50.165 52.716a19.251 19.251 0 1 0 38.502 0a19.251 19.251 0 1 0 -38.502 0ZM52.961 56.017a15.401 15.401 0 1 0 30.802 0a15.401 15.401 0 1 0 -30.802 0ZM53.820 57.676a12.321 12.321 0 1 0 24.642 0a12.321 12.321 0 1 0 -24.642 0ZM54.067 57.724a9.857 9.857 0 1 0 19.713 0a9.857 9.857 0 1 0 -19.713 0ZM54.573 56.724a7.885 7.885 0 1 0 15.771 0a7.885 7.885 0 1 0 -15.771 0ZM55.660 55.392a6.308 6.308 0 1 0 12.616 0a6.308 6.308 0 1 0 -12.616 0ZM57.222 54.297a5.047 5.047 0 1 0 10.093 0a5.047 5.047 0 1 0 -10.093 0ZM58.936 53.724a4.037 4.037 0 1 0 8.075 0a4.037 4.037 0 1 0 -8.075 0Z"/><path fill="var(--star, currentColor)" d="M62.97 46.46 C64.43 52.27 64.43 52.27 70.24 53.72 C64.43 55.18 64.43 55.18 62.97 60.99 C61.52 55.18 61.52 55.18 55.71 53.72 C61.52 52.27 61.52 52.27 62.97 46.46Z"/></svg>`;
const MARK = `<svg class="mark" aria-hidden="true" viewBox="0 0 100 100" fill="currentColor"><path fill-rule="evenodd" d="M3.000 50.000a47.000 47.000 0 1 0 94.000 0a47.000 47.000 0 1 0 -94.000 0ZM25.501 43.610a33.840 33.840 0 1 0 67.680 0a33.840 33.840 0 1 0 -67.680 0ZM43.084 44.423a24.365 24.365 0 1 0 48.730 0a24.365 24.365 0 1 0 -48.730 0ZM53.994 48.632a17.543 17.543 0 1 0 35.085 0a17.543 17.543 0 1 0 -35.085 0ZM59.204 52.846a12.631 12.631 0 1 0 25.261 0a12.631 12.631 0 1 0 -25.261 0ZM60.951 55.305a9.094 9.094 0 1 0 18.188 0a9.094 9.094 0 1 0 -18.188 0ZM61.371 55.829a6.548 6.548 0 1 0 13.096 0a6.548 6.548 0 1 0 -13.096 0ZM61.791 55.131a4.714 4.714 0 1 0 9.429 0a4.714 4.714 0 1 0 -9.429 0Z"/><path fill="var(--star, currentColor)" d="M66.51 46.64 C68.20 53.43 68.20 53.43 74.99 55.13 C68.20 56.83 68.20 56.83 66.51 63.62 C64.81 56.83 64.81 56.83 58.02 55.13 C64.81 53.43 64.81 53.43 66.51 46.64Z"/></svg>`;
const PLAYER = `<div class="player mini" data-player data-fc-avoid hidden>
  <button type="button" class="pl-play" aria-pressed="false"><svg class="pl-glyph" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z"/></svg><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="pl-name">${t("Music")}</span></button>
  <button type="button" class="pl-next" aria-label="${t("next piece")}" title="${t("next piece")}"><svg class="pl-glyph" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5v9l7-4.5zM11.5 3.5h1.6v9h-1.6z"/></svg></button>
  <p class="pl-credit"></p>
</div>`;

/* ------------------------------------------------------------------ the header, its menu, and the footer */
(function chrome() {
  const cur = (href) => (href === here ? ' aria-current="page"' : "");
  const groups = MENU.map((g, i) => `<div class="mm-col" data-group="${i}"><span class="label">${esc(g.name)}</span><ul>${g.items.map((it) => `<li><a href="${it.href}"${cur(it.href)}><svg class="glyph" viewBox="0 0 20 20" aria-hidden="true">${GLYPH[it.g]}</svg><span><b>${esc(it.label)}</b><small>${esc(it.line)}</small></span></a></li>`).join("")}</ul></div>`).join("");
  document.body.insertAdjacentHTML("afterbegin", `
<a class="skip" href="#main">${esc(t("Skip to content"))}</a>
<div class="progress" aria-hidden="true"></div>
<header class="top">
  <div class="wrap">
    <a class="brand" href="index.html"><span class="sr" data-os></span>${MARK}${WORDMARK}</a>
    <nav class="nav" aria-label="${esc(t("Sections"))}">${MENU.map((g, i) => `<button type="button" class="nav-g" data-open="${i}" aria-expanded="false" aria-controls="menu">${esc(g.name)}</button>`).join("")}</nav>
    <span class="top-links"><a href="${REPO}" rel="noopener">${esc(t("GitHub"))}</a></span>
    <details class="top-lang"><summary aria-label="${esc(t("Language"))}">${esc((LOC || "en").slice(0, 2).toUpperCase())}</summary></details>
    <span data-account-slot></span>
    <button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu"><span class="bars" aria-hidden="true"><i></i><i></i></span><span class="menu-label">${esc(t("Menu"))}</span></button>
  </div>
  <nav class="menu" id="menu" aria-label="${esc(t("All pages"))}" hidden><div class="wrap mm">${groups}</div></nav>
</header>
<nav class="index" aria-label="${esc(t("On this page"))}"></nav>`);
  // TODO(portal): when accounts open, the footer's "no trackers, no cookies" becomes
  // "no trackers; no cookies unless you sign in" (and its four translations). Not before.
  document.body.insertAdjacentHTML("beforeend", `
<footer>
  <div class="wrap">
    <div class="foot-top">
      <div class="foot-brand"><a class="foot-logo" href="index.html" aria-label="${esc(t("Tlonix, home"))}"><span class="emblem-wrap turning">${EMBLEM}</span>${WORDMARK}</a><p class="foot-line">${esc(t("Every version of you can come back."))}</p><p class="foot-name">${esc(t("The name comes from a story by Borges."))} <a href="mission.html#name">${esc(t("Why?"))}</a></p>${PLAYER}</div>
      <nav class="foot-cols" aria-label="${esc(t("Footer"))}">${MENU.map((g) => `<div><span class="label">${esc(g.name)}</span><ul>${g.items.map((it) => `<li><a href="${it.href}">${esc(it.label)}</a></li>`).join("")}</ul></div>`).join("")}</nav>
    </div>
    <div class="foot-small">
      <span>${esc(t("Built on NixOS and KDE Plasma; not affiliated with either."))}</span>
      <span>${esc(t("Fonts, pictures and music are served from this site · no trackers, no cookies · rev. {rev}", { rev: "2026-12-19" }))}</span>
      <span>${esc(t("Drawings and the night sky: made by this page, in your browser. Desktop stills: rendered by the wallpaper's own preview tool."))}</span>
      <details class="foot-music"><summary><span>${t("Music: {count} recordings, free to share", { count: "<span data-music-count>34</span>" })}</span></summary><ul data-music-credits></ul><p>${t("Details in {file}.", { file: '<a href="audio/CREDITS.txt">audio/CREDITS.txt</a>' })}</p></details>
      <span>${t("{privacy}: reading this site stores nothing about you.", { privacy: `<a href="privacy.html">${esc(t("Privacy"))}</a>` })}</span>
      <span><a href="glossary.html">${esc(t("Glossary"))}</a></span>
      <span class="quiet">${esc(t("Privacy is necessary for an open society in the electronic age."))}</span>
      <span class="quiet">height 0 · 2009-01-03 18:15:05 UTC</span>
    </div>
  </div>
</footer>`);
  window.applyBrandText?.();
  // in another language, the links written above lead to that language's pages; with more than one language, a switcher
  if (LOC) $$("body > .top a[href], body > footer a[href]").forEach((a) => a.setAttribute("href", local(a.getAttribute("href"))));
  if (OWN) {
    $(".top-lang")?.remove();
    $(".skip").setAttribute("href", `${location.pathname}${location.search}#main`); // (the base is the site's root)
  }
  if (LOCALES.length > 1 && !OWN) {
    const lang = LOC || "en";
    // Smart browser-locale detection: match navigator.languages against available site locales without forcing redirects.
    const navLangs = [...(navigator.languages || [navigator.language || ""])].map((s) => String(s).toLowerCase());
    let savedLang = "";
    try { savedLang = localStorage.getItem("tlonix-lang") || ""; } catch { /* private */ }
    const suggested = !savedLang ? (LOCALES.find(([code]) => {
      const c = code.toLowerCase();
      const base = c.split("-")[0];
      return navLangs.some((n) => n === c || n.startsWith(base + "-") || n === base);
    })?.[0] || "") : "";
    const langHref = (code) => `${code === "en" ? "" : code + "/"}${here}`;
    const langLink = ([code, name]) =>
      `<a href="${langHref(code)}" hreflang="${code}" lang="${code}" data-pick-lang="${code}"${code === lang ? ' aria-current="true"' : ""}${suggested && code === suggested && code !== lang ? ' data-suggested="true"' : ""}>${esc(name)}</a>`;
    // Put smart language switcher in both the menu drawer (1 tap on mobile/desktop) and the footer.
    $(".top-lang")?.insertAdjacentHTML("beforeend", `<nav class="top-lang-list" aria-label="${esc(t("Language"))}">${LOCALES.map(langLink).join("")}</nav>`);
    $("#menu > .wrap")?.insertAdjacentHTML("beforeend", `<nav class="mm-langs" aria-label="${esc(t("Language"))}"><span class="label">${esc(t("Language"))}</span>${LOCALES.map(langLink).join("")}</nav>`);
    $("footer .foot-small")?.insertAdjacentHTML("afterbegin", `<nav class="langs" aria-label="${esc(t("Language"))}">${LOCALES.map(langLink).join(" · ")}</nav>`);
    document.addEventListener("click", (e) => {
      const a = e.target.closest?.("a[data-pick-lang]");
      if (a) { try { localStorage.setItem("tlonix-lang", a.dataset.pickLang); } catch { /* private */ } }
    });
  }
  // every language but English is a draft until a native speaker has read it, and says so (docs: I18N.md)
  if (LOC) $(".langs")?.insertAdjacentHTML("afterend", `<span class="mt-note">${esc(t("Translated by machine and not yet reviewed by a native speaker."))} <a href="${local("contribute.html")}#ways">${esc(t("Corrections welcome."))}</a></span>`);

  const header = $(".top"), menu = $("#menu"), openers = $$(".menu-btn, .nav-g");
  const setOpen = (open, group) => {
    menu.hidden = !open;
    openers.forEach((b) => b.setAttribute("aria-expanded", String(open && (b.classList.contains("menu-btn") || b.dataset.open === group))));
    $$(".mm-col", menu).forEach((c) => c.classList.toggle("lit", open && c.dataset.group === group));
    document.documentElement.classList.toggle("menu-open", open);
  };
  openers.forEach((b) => b.addEventListener("click", () => {
    const g = b.dataset.open;
    setOpen(menu.hidden || (g != null && b.getAttribute("aria-expanded") !== "true"), g);
  }));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setOpen(false); $(".menu-btn").offsetParent ? $(".menu-btn").focus() : $(".nav-g").focus(); } });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  const langBox = $(".top-lang");
  if (langBox) {
    document.addEventListener("pointerdown", (e) => { if (langBox.open && !langBox.contains(e.target)) langBox.open = false; });
    langBox.addEventListener("keydown", (e) => { if (e.key === "Escape" && langBox.open) { langBox.open = false; $("summary", langBox).focus(); } });
  }
  document.addEventListener("pointerdown", (e) => { if (!menu.hidden && !header.contains(e.target)) setOpen(false); });
})();

/* ------------------------------------------------------------------ Ask and sign-up: mounted now, switched on when their endpoints exist */
// FLAGS turns each on; ?preview=ask,signup shows them on one visit, for review.
(function askAndSignup() {
  const preview = new URLSearchParams(location.search).get("preview")?.split(",") || [];
  const on = (k) => FLAGS[k] || preview.includes(k);
  document.body.insertAdjacentHTML("beforeend", '<div id="ask-root"></div>');
  // The Ask panel (the studio's shared chat) mounts into #ask-root and sets window.tlonixAskPanel(question).
  // Until then, a question goes to the glossary or the manual, where the answer is written down.
  window.tlonixAsk = (q, fallback = "manual.html") => {
    if (on("ask") && typeof window.tlonixAskPanel === "function") { window.tlonixAskPanel(q || ""); return true; }
    location.href = fallback;
    return false;
  };
  // a "not open yet" that names a switch goes away when the switch is on (privacy.html)
  onPage(() => $$("[data-until]").forEach((e) => { if (on(e.dataset.until)) e.remove(); }));
  // and a link to something not there yet waits for its switch (contribute.html: the issues, while there are none)
  onPage(() => $$("[data-when]").forEach((e) => { if (on(e.dataset.when)) e.hidden = false; else e.remove(); }));
  // the guide's name, as the visitor called it (demos.js keeps it), wherever the page names it
  onPage(() => { let n = ""; try { n = (localStorage.getItem("tlonix-guide-name") || "").slice(0, 24); } catch { /* none */ } if (n) $$("[data-guide-name]").forEach((e) => { e.textContent = n; }); });
  if (on("ask")) {
    // what its button says, in the page's language
    window.tlonixAskWords = (name) => ({ ask: t("Ask {name}", { name }), page: t("Ask {name} about this page", { name }), verb: t("Ask") });
    // the panel itself is the server's (/ask/loader.js): it defines window.tlonixAskPanel(question?) and .close(),
    // mounts the single floating Ask pill into #ask-root and sets html.ask-open; survives soft navigation
    document.head.append(Object.assign(document.createElement("script"), { src: "ask/loader.js", defer: true }));
    document.documentElement.classList.add("can-ask");
    // "explain this": a term's link opens the panel with its question; without the panel it stays a link
    document.addEventListener("click", (e) => {
      const term = e.target.closest?.("[data-ask]");
      if (!term || typeof window.tlonixAskPanel !== "function") return;
      e.preventDefault();
      window.tlonixAsk(term.dataset.ask);
    }, true);
  }

  if (!on("signup")) return;
  const form = (where) => `
<form class="signup" data-where="${where}" novalidate>
  <p class="su-title">${esc(t("Early access"))}</p>
  <p class="su-promise">${esc(t("One email when there is something to try, then one at each milestone. Every email has a one-click unsubscribe, and your address is used for nothing else."))} <a href="privacy.html#signup">${esc(t("What we keep"))}</a></p>
  <div class="su-row">
    <label class="sr" for="su-email-${where}">${esc(t("Email address"))}</label>
    <input id="su-email-${where}" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@example.org">
    <button type="submit" class="btn primary">${esc(t("Sign up"))}</button>
  </div>
  <label class="su-machine"><span>${esc(t("What would you run it on?"))} <i>${esc(t("(optional)"))}</i></span>
    <select name="machine"><option value="">${esc(t("Choose…"))}</option><option value="laptop">${esc(t("A laptop I have"))}</option><option value="old">${esc(t("An old machine to bring back"))}</option><option value="desktop">${esc(t("A desktop"))}</option><option value="new">${esc(t("A new machine"))}</option><option value="unsure">${esc(t("Not sure yet"))}</option></select>
  </label>
  <p class="su-state" role="status" aria-live="polite"></p>
</form>`;
  const SAY = {
    pending: t("Check your inbox and confirm your address. Until you do, nothing more is sent."),
    stored: t("You're on the list. We'll write when there is something to try."),
    invalid: t("That address doesn't look right. Check it and try again."),
    machine: t("That answer is too long for the list. Shorten it, or leave it empty."),
    limited: (n) => t("Too many tries; try again in {n, plural, one {# minute} other {# minutes}}.", { n }),
    offline: t("You seem to be offline. Nothing was sent; try again when you're connected."),
    error: t("That didn't work on our side. Nothing is lost: please try again in a moment."),
  };
  function mount(root = document) {
    $$("[data-signup]", root).forEach((slot) => { if (!slot.firstChild) slot.innerHTML = form(slot.dataset.signup || "page"); });
  }
  $("footer .foot-brand")?.insertAdjacentHTML("beforeend", '<div data-signup="footer"></div>');
  onPage(() => mount());
  document.addEventListener("submit", async (e) => {
    const f = e.target.closest?.("form.signup");
    if (!f) return;
    e.preventDefault();
    const state = $(".su-state", f), email = f.email.value.trim(), machine = f.machine.value ? f.machine.selectedOptions[0].textContent.slice(0, 80) : undefined;
    const say = (k, n) => { state.textContent = typeof SAY[k] === "function" ? SAY[k](n) : SAY[k]; f.dataset.state = k; };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say("invalid"); f.email.focus(); return; }
    if (!navigator.onLine) { say("offline"); return; }
    f.dataset.state = "busy"; state.textContent = t("Sending…");
    try {
      const res = await fetch("/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, machine }) });
      const body = await res.json().catch(() => ({}));
      // the server never says whether an address was already there, so nobody can probe for one
      if (res.ok && body.ok) { say(body.status === "stored" ? "stored" : "pending"); f.email.value = ""; }
      else if (res.status === 400) say(body.error === "invalid_machine" ? "machine" : "invalid");
      else if (res.status === 429) say("limited", Math.max(1, Math.ceil((+body.retryAfterSeconds || 60) / 60)));
      else say("error");
    } catch { say(navigator.onLine ? "error" : "offline"); }
  });
})();

// a table on a phone is a stack of cards (style.css): each cell carries its column's name, read from the page itself
onPage(() => {
  for (const tb of $$("table.ledger")) {
    const names = [...(tb.tHead?.rows[0]?.cells || [])].map((th) => th.textContent.trim());
    if (!names.length) continue;
    for (const tr of [...tb.tBodies].flatMap((body) => [...body.rows])) [...tr.children].forEach((c, i) => { if (i && c.tagName === "TD" && names[i]) c.dataset.label = names[i]; });
  }
});

/* ------------------------------------------------------------------ sky windows: on a long page, the sky shows again between sections */
// Two at most, at a third and two thirds of the way down, each a strip of the real sky (sky.js mounts it like any other).
onPage(() => {
  if ($(".hero") || $(".wstage") || $("section.stage")) return; // those pages are sky already
  const secs = $$("main section").filter((s) => !s.parentElement.closest("section") && !s.matches(".band-top, .closing"));
  if (secs.length < 5 || document.documentElement.scrollHeight < innerHeight * 5) return;
  const at = secs.length >= 9 ? [Math.round(secs.length / 3), Math.round((secs.length * 2) / 3)] : [Math.round(secs.length / 2)];
  for (const i of at) secs[i]?.insertAdjacentHTML("beforebegin", '<div class="sky-window" aria-hidden="true"><div class="sky" data-sky="band" data-mood="clear"></div></div>');
});

/* ------------------------------------------------------------------ small popovers (weather, what is playing): one button, one panel */
onPage((signal) => $$("main button[aria-controls][aria-expanded]:not([data-own-pop])").forEach((btn) => {
  const pop = document.getElementById(btn.getAttribute("aria-controls"));
  if (!pop) return;
  const set = (open) => { pop.hidden = !open; btn.setAttribute("aria-expanded", String(open)); if (open) $("[role=slider], [role=menuitemradio][aria-checked=true], button", pop)?.focus({ preventScroll: true }); };
  btn.addEventListener("click", () => set(pop.hidden));
  document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) set(false); }, { signal });
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { set(false); btn.focus(); } });
}));

/* ------------------------------------------------------------------ an image that cannot load steps aside; its frame stays, drawn */
onPage(function quietImages() {
  const fail = (img) => { img.hidden = true; img.parentElement?.classList.add("img-missing"); };
  $$("img").forEach((img) => {
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) fail(img);
    else img.addEventListener("error", () => fail(img), { once: true });
  });
});

/* ------------------------------------------------------------------ header, progress, section index */
onPage(function scrolling(signal) {
  const header = $(".top"), progress = $(".progress"), index = $(".index");
  const sections = $$("main > section[data-index]");
  index.innerHTML = sections.map((s, i) => `<a href="#${s.id}"><span>${esc(s.dataset.index)}</span>${String(i + 1).padStart(2, "0")}</a>`).join("");
  const firstScreen = $("main > .hero, main > .band-top");
  // The header steps aside while you read down and comes back the moment you scroll up. It hides only after
  // 14 px of steady downward travel, past the first screen, with the menu shut and no focus inside it.
  let ticking = false, lastY = scrollY, down = 0, up = 0;
  const hide = (on) => header.classList.toggle("away", on);
  function onScroll() {
    ticking = false;
    const y = Math.max(0, scrollY), dy = y - lastY, max = document.documentElement.scrollHeight - innerHeight;
    const edge = (firstScreen?.offsetHeight ?? innerHeight) * 0.7;
    lastY = y;
    header.classList.toggle("solid", y > (document.body.classList.contains("home") ? edge : 24));
    if (dy > 0) { down += dy; up = 0; } else if (dy < 0) { up -= dy; down = 0; }
    const held = document.documentElement.classList.contains("menu-open") || header.contains(document.activeElement) || y < Math.max(innerHeight * 0.9, edge);
    if (held || up > 8) hide(false);
    else if (down > 14) hide(true);
    // the index steps aside where the footer comes up under it
    const foot = $("body > footer")?.getBoundingClientRect().top ?? Infinity;
    index.classList.toggle("show", y > edge && sections.length > 2 && foot > (innerHeight + index.offsetHeight) / 2 + 16);
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
  }
  header.addEventListener("focusin", () => hide(false), { signal });
  addEventListener("pointermove", (e) => { if (e.clientY < 14 && header.classList.contains("away")) hide(false); }, { passive: true, signal });
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true, signal });
  onScroll();
  // the side index on wide pages, or the manual's own contents, marks where you are
  const toc = $(".toc");
  const marked = toc ? $$(".prose > section[id]") : sections;
  const links = toc ? $$("a", toc) : $$("a", index);
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && links.forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === `#${e.target.id}` ? "true" : "false"))),
    { rootMargin: "-30% 0px -60% 0px" },
  );
  marked.forEach((s) => io.observe(s));
  signal.addEventListener("abort", () => io.disconnect());
});

/* ------------------------------------------------------------------ reveal on scroll; principle lines light one by one */
onPage(function reveal(signal) {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -8% 0px" },
  );
  $$(".reveal").forEach((el) => io.observe(el));
  const lineIO = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("lit", e.isIntersecting)), { rootMargin: "-32% 0px -32% 0px" });
  $$(".line").forEach((el) => lineIO.observe(el));
  signal.addEventListener("abort", () => { io.disconnect(); lineIO.disconnect(); });
});

/* ------------------------------------------------------------------ an outbound link's arrow stays with its last word */
onPage(() => $$('a[href^="http"]').forEach((a) => {
  const last = a.lastChild;
  if (!last || last.nodeType !== 3 || a.querySelector(".lw") || a.matches(".btn, .chip")) return; // a button carries no arrow
  const m = /(\S{1,8})\s*$/.exec(last.data); // the last few letters only: a long address still wraps before them
  if (!m) return;
  const span = document.createElement("span");
  span.className = "lw";
  span.textContent = m[1];
  last.data = last.data.slice(0, m.index);
  a.append(span);
}));

/* ------------------------------------------------------------------ a command is a control: click (or Enter) copies it */
onPage(() => $$("code.check").forEach((el) => {
  el.tabIndex = 0;
  el.title = "Copy";
  const copy = () => {
    const text = el.textContent.replace(/\s+#.*$/, "").trim(); // the comment after # is for reading, not for pasting
    (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => {
      el.dataset.copied = "";
      setTimeout(() => delete el.dataset.copied, 1600);
    }, () => getSelection().selectAllChildren(el));
  };
  el.addEventListener("click", copy);
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") copy(); });
}));

/* ------------------------------------------------------------------ a command block's Copy button (install): the whole block, as shown */
onPage((signal) => document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".cmd-copy");
  if (!b) return;
  const code = b.parentElement.querySelector("code"), text = code.textContent.trim();
  (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => {
    b.dataset.done = ""; b.textContent = t("Copied");
    setTimeout(() => { delete b.dataset.done; b.textContent = t("Copy"); }, 1600);
  }, () => getSelection().selectAllChildren(code));
}, { signal }));

/* ------------------------------------------------------------------ architecture: row ↔ plate (technology) */
onPage(function architecture() {
  const rows = $$(".layers li");
  if (!rows.length) return;
  const light = (n) => $$(".layers li, .arch-fig .plate").forEach((el) => el.classList.toggle("on", el.dataset.layer === n));
  rows.forEach((li) => {
    li.addEventListener("pointerenter", () => light(li.dataset.layer));
    li.addEventListener("focusin", () => light(li.dataset.layer));
  });
  light("4"); // the guide, lit by default
});

/* ------------------------------------------------------------------ the change loop: one step at a time, only on screen */
onPage(function loop(signal) {
  const fig = $("figure#loop"); // the guide page's figure (contribute.html has a section with the same id)
  if (!fig) return;
  const nodes = $$(".node", fig), steps = $$("#loop-steps li"), arc = $(".arc", fig), n = $("#loop-n");
  if (!arc || !n) return;
  const C = 785.4, N = nodes.length;
  let i = 0, timer = null;
  function show(k) {
    nodes.forEach((el, j) => el.classList.toggle("on", j === k));
    steps.forEach((el, j) => el.classList.toggle("on", j === k));
    arc.style.strokeDashoffset = String(C * (1 - (k + 1) / N));
    n.textContent = k === 5 || k === 6 ? "n+1" : "n"; // switch and check run on the new generation
  }
  show(reduceMotion ? N - 1 : 0);
  if (reduceMotion) { arc.style.strokeDashoffset = "0"; return; }
  const io = new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = setInterval(() => show((i = (i + 1) % N)), 2600);
  });
  io.observe(fig);
  signal.addEventListener("abort", () => { io.disconnect(); clearInterval(timer); });
  steps.forEach((el, k) => el.addEventListener("pointerenter", () => { i = k; show(k); }));
});

/* ------------------------------------------------------------------ today's World: the Worlds engine's own rule */
// worlds/index.js holds the one definition (worldOfDay over the registry), which the desktop runs too, so the site
// and the desktop name the same World on the same day. It is a module; this page asks for it once, when needed.
let worldsIndex = null;
const todaysWorld = () => (worldsIndex ||= import(new URL("worlds/index.js", document.baseURI).href)).then((m) => m.worldOfDay(siteMoment().date));

// the Worlds' names as the Worlds page writes them (worlds/registry.json is the source), in the page's language
const WORLD_NAMES = { babel: t("The Library of Babel"), brutalist: t("Rain quarter"), cathedral: t("Biomechanical cathedral"), cyclical: t("The cyclical night"), doorway: t("The lit doorway"), forking: t("The garden of forking paths"),
  foundry: t("The steam works"), garden: t("Molecule garden"), lake: t("Lake of stars"), neurons: t("Neuron forest"), playa: "Uqbar", playground: t("The playground"), rotorelief: t("The wheel over the sea"), village: t("Hearth lane") };
onPage(function todayWorld(signal) {
  const hero = $("#hero-world");
  if (!hero) return;
  todaysWorld().then((w) => {
    if (signal.aborted || !w) return;
    hero.href = `worlds.html#w-${w.id}`;
    $("i", hero).textContent = WORLD_NAMES[w.id] || w.name;
    hero.hidden = false;
  }).catch(() => { /* no World named today: the line stays hidden */ });
});

/* ------------------------------------------------------------------ the dock folds to a small pill (the time and a play glyph), and remembers */
onPage(function dockFold(signal) {
  const dock = $(".dock");
  if (!dock || $(".dk-fold", dock)) return;
  dock.insertAdjacentHTML("beforeend", '<button type="button" class="dk-fold dk-btn" aria-expanded="true"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg><span class="sr">' + esc(t("Fold the controls")) + '</span></button>');
  const b = $(".dk-fold", dock);
  const set = (folded, keep) => {
    dock.classList.toggle("folded", folded);
    b.setAttribute("aria-expanded", String(!folded));
    $(".sr", b).textContent = folded ? t("Unfold the controls") : t("Fold the controls");
    if (keep) try { localStorage.setItem("tlonix-dock", folded ? "folded" : "open"); } catch { /* not kept */ }
  };
  let saved = null;
  try { saved = localStorage.getItem("tlonix-dock"); } catch { /* none */ }
  set(saved ? saved === "folded" : innerWidth < 640, false); // on a phone it starts folded
  b.addEventListener("click", () => set(!dock.classList.contains("folded"), true), { signal });
});

/* ------------------------------------------------------------------ a stage that steps back when you only watch, and comes back whole when you move:
   the controls after 3.5 s, the words after 7. On a touch screen nothing moves by itself, so nothing leaves by itself: a tap on the picture clears it, a tap brings it back. */
onPage(function film(signal) {
  for (const st of $$("[data-film]")) {
    let t = 0, told = 0;
    const touch = matchMedia("(hover: none)").matches;
    const rest = () => st.classList.add("idle", "told");
    const wake = () => {
      st.classList.remove("idle", "told"); clearTimeout(t); clearTimeout(told);
      if (touch) return;
      t = setTimeout(() => { if (!st.contains(document.activeElement)) st.classList.add("idle"); }, 3500);
      told = setTimeout(() => st.classList.add("told"), 7000);
    };
    if (touch) st.addEventListener("click", (e) => { if (!e.target.closest(".stage-ctl,a,button,input,select,summary,label")) (st.classList.contains("told") ? wake : rest)(); }, { signal });
    else for (const ev of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(ev, wake, { passive: true, signal });
    st.addEventListener("focusin", wake, { signal });
    signal.addEventListener("abort", () => { clearTimeout(t); clearTimeout(told); });
    wake();
  }
});

/* ------------------------------------------------------------------ feedback: Loki's widget, only when a token is set above */
(function feedback() {
  if (!FEEDBACK.token || location.protocol === "file:") return;
  const s = document.createElement("script");
  s.src = FEEDBACK.src; s.async = true;
  s.dataset.fcProject = FEEDBACK.token;
  s.dataset.fcTheme = document.documentElement.dataset.phase === "day" ? "light" : "dark";
  document.head.append(s);
})();

/* ------------------------------------------------------------------ soft navigation: the next page comes in, the music and the chrome stay */
// A same-site link fetches its page and swaps <main>, the title and the page's own scripts; the header, the footer,
// the music and its controls are never torn down. Anything unexpected falls back to an ordinary page load.
(function softNavigation() {
  if (OWN || !window.fetch || !window.DOMParser || !history.pushState || location.protocol === "file:") return;
  history.scrollRestoration = "manual";
  const live = document.createElement("p");
  live.className = "sr"; live.setAttribute("aria-live", "polite");
  document.body.append(live);
  const loaded = new Set($$("script[src]").map((s) => new URL(s.src, location.href).href));
  const pageOf = (u) => u.pathname.split("/").pop() || "index.html";
  let busy = null, shown = location.pathname + location.search;

  function eligible(a, e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
    if (!a || a.target && a.target !== "_self" || a.hasAttribute("download") || a.dataset.hard != null) return null;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !/(\.html|\/)$/.test(u.pathname)) return null;
    if (u.pathname === location.pathname && u.search === location.search) return null; // a jump within the page
    if (u.pathname.replace(/[^/]*$/, "") !== location.pathname.replace(/[^/]*$/, "")) return null; // another language
    return u;
  }
  function remember() { history.replaceState({ ...(history.state || {}), y: scrollY }, ""); }
  // a page is fetched the moment a pointer rests on its link or a finger lands on it, so the change feels instant
  const early = new Map();
  function fetchPage(u, signal) {
    const key = u.pathname + u.search;
    if (!signal && early.has(key)) return early.get(key);
    const p = fetch(u.href, { signal, headers: { Accept: "text/html" } }).then((res) => {
      if (!res.ok || !/text\/html/.test(res.headers.get("content-type") || "")) throw new Error(`not a page: ${res.status}`);
      return res.text();
    });
    if (!signal) { early.set(key, p); p.catch(() => early.delete(key)); setTimeout(() => early.delete(key), 60000); }
    return p;
  }
  const warm = (e) => {
    const a = e.target.closest?.("a[href]");
    const u = a && eligible(a, { button: 0 });
    if (u) fetchPage(u).catch(() => {});
  };
  document.addEventListener("pointerover", warm, { passive: true });
  document.addEventListener("touchstart", warm, { passive: true });
  document.addEventListener("focusin", warm);

  async function go(u, { push, y }) {
    const ctl = new AbortController();
    busy?.abort(); busy = ctl;
    const key = u.pathname + u.search;
    const html = await (early.has(key) ? early.get(key) : fetchPage(u, ctl.signal));
    const doc = new DOMParser().parseFromString(html, "text/html");
    const next = doc.querySelector("main");
    if (!next || ctl.signal.aborted) throw new Error("no main");
    const base = new URL($("base", doc)?.getAttribute("href") || "", u.href);
    const scripts = $$("head script[src]", doc).map((s) => new URL(s.getAttribute("src"), base).href).filter((src) => !loaded.has(src));
    const swap = () => {
      page.ctl.abort(); page.ctl = new AbortController();
      document.title = doc.title;
      for (const sel of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]']) {
        const mine = $(sel), theirs = $(sel, doc);
        if (mine && theirs) mine.setAttribute("content", theirs.getAttribute("content"));
      }
      document.body.className = doc.body.className;
      $("main").replaceWith(document.importNode(next, true));
      if (push) history.pushState({ y: 0 }, "", u.href);
      shown = u.pathname + u.search;
      $$(".top a[aria-current], footer a[aria-current]").forEach((a) => a.removeAttribute("aria-current"));
      $$(".menu a").forEach((a) => { if (pageOf(new URL(a.href, location.href)) === pageOf(u)) a.setAttribute("aria-current", "page"); });
      window.applyBrandText?.();
      const target = u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1)));
      if (y != null) scrollTo(0, y); else if (target) target.scrollIntoView(); else scrollTo(0, 0);
      page.inits.forEach((fn) => { try { fn(page.ctl.signal); } catch (e) { window.reportError?.(e); } });
    };
    if (document.startViewTransition && !reduceMotion) await document.startViewTransition(swap).updateCallbackDone;
    else swap();
    // scripts this page needs and the last did not load, in order; each registers itself with onPage as it runs
    for (const src of scripts) {
      await new Promise((ok, fail) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
      loaded.add(src);
    }
    const h1 = $("main h1");
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    live.textContent = t("{title}, loaded", { title: doc.title });
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]"), u = eligible(a, e);
    if (!u) return;
    e.preventDefault();
    remember();
    go(u, { push: true }).catch((err) => { if (err.name !== "AbortError") location.href = u.href; });
  });
  addEventListener("popstate", (e) => {
    const u = new URL(location.href);
    if (u.pathname + u.search === shown) return; // only the hash moved: the browser scrolls
    go(u, { push: false, y: e.state?.y ?? 0 }).catch((err) => { if (err.name !== "AbortError") location.reload(); });
  });
  addEventListener("pagehide", remember);
})();

// The manual's three small things to try. Each is whole without a script: the generations stand still, the steps are
// plain links, and the keys are four tables.
onPage(function manualFigures() {
  for (const fig of $$("[data-gens]")) {
    const row = $(".gen-row", fig), now = $("[data-gen-now]", fig), back = $('[data-gen="back"]', fig);
    let gens = $$("li", row).map((li) => +li.textContent), cur = gens[gens.length - 1], top = cur;
    const draw = () => {
      row.replaceChildren(...gens.map((g) => { const li = document.createElement("li"); li.textContent = g; if (g === cur) li.className = "on"; return li; }));
      now.textContent = cur;
      back.disabled = gens.indexOf(cur) === 0;
    };
    fig.addEventListener("click", (e) => {
      const act = e.target.closest("[data-gen]")?.dataset.gen;
      if (!act) return;
      if (act === "build") { cur = ++top; gens.push(cur); if (gens.length > 15) gens = gens.slice(-15); } // the reference laptop keeps fifteen
      else if (gens.indexOf(cur) > 0) cur = gens[gens.indexOf(cur) - 1];
      draw();
    });
    draw();
  }
  const find = $("[data-key-find]");
  if (find) {
    const sec = find.closest("section"), none = $(".key-none", sec);
    const tables = $$("table.keys", sec).map((tb) => ({ wrap: tb.closest(".apps-wrap") || tb, rows: $$("tr", tb) }));
    const STOP = ["apps-wrap", "key-none", "key-find", "lead"];
    for (const tb of tables) { // its heading, and anything said between the heading and the table, go with it
      tb.with = [];
      for (let el = tb.wrap.previousElementSibling; el && !STOP.some((c) => el.classList.contains(c)); el = el.previousElementSibling) { tb.with.push(el); if (el.matches("h3")) { tb.head = el; break; } }
      if (!tb.head) tb.with = [];
    }
    find.parentElement.hidden = false;
    find.addEventListener("input", () => {
      const words = find.value.toLocaleLowerCase().split(/\s+/).filter(Boolean);
      let any = false;
      sec.classList.toggle("finding", words.length > 0); // while finding, only keys are shown, not the notes between them
      for (const tb of tables) {
        let shown = 0;
        const under = (tb.head?.textContent || "").toLocaleLowerCase(); // a word in the heading finds every key under it
        for (const tr of tb.rows) { const text = under + " " + tr.textContent.toLocaleLowerCase(), hit = words.every((w) => text.includes(w)); tr.hidden = !hit; if (hit) shown++; }
        tb.wrap.hidden = !shown; for (const el of tb.with) el.hidden = !shown;
        any ||= shown > 0;
      }
      none.hidden = any;
    });
  }
});
