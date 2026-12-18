// Everything every page shares: the header, the footer, the section index, reveal on scroll,
// copyable commands. The header and footer are written here once, so five pages cannot drift apart.
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

const PAGES = [
  { href: "index.html", label: "Overview" },
  { href: "technology.html", label: "Technology" },
  { href: "worlds.html", label: "Worlds" },
  { href: "mission.html", label: "Mission & roadmap" },
  { href: "docs.html", label: "Docs" },
];
const here = (location.pathname.split("/").pop() || "index.html").replace(/^$/, "index.html");

const MARK = `<svg class="mark" viewBox="0 0 100 100" aria-hidden="true">
  <path d="M13.47 46.53L20.23 11.93Q21.00 8.00 24.21 10.39L38.26 20.86A38.00 38.00 0 0 1 61.74 20.86L75.79 10.39Q79.00 8.00 79.77 11.930L86.53 46.53A38.00 38.00 0 1 1 13.47 46.53ZM19.60 57.00a30.40 30.40 0 1 0 60.80 0a30.40 30.40 0 1 0 -60.80 0Z" fill="#f7931a" fill-rule="evenodd"/>
  <path class="rings" d="M23.58 56.12a25.46 25.46 0 1 0 50.92 0a25.46 25.46 0 1 0 -50.92 0ZM27.46 55.27a20.65 20.65 0 1 0 41.29 0a20.65 20.65 0 1 0 -41.29 0ZM31.23 54.44a15.97 15.97 0 1 0 31.95 0a15.970 15.97 0 1 0 -31.95 0ZM34.85 53.64a11.47 11.47 0 1 0 22.95 0a11.47 11.47 0 1 0 -22.95 0ZM38.30 52.88a7.20 7.20 0 1 0 14.40 0a7.20 7.20 0 1 0 -14.40 0ZM41.49 52.17a3.24 3.24 0 1 0 6.49 0a3.24 3.24 0 1 0 -6.49 0Z" fill="#f7931a" fill-rule="evenodd"/>
</svg>`;

/* ------------------------------------------------------------------ the header */
(function chrome() {
  const nav = PAGES.map((p) => `<a href="${p.href}"${p.href === here ? ' aria-current="page"' : ""}>${esc(p.label)}</a>`).join("");
  document.body.insertAdjacentHTML("afterbegin", `
<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"></div>
<header class="top">
  <div class="wrap">
    <a class="brand" href="index.html">${MARK}<span data-os></span></a>
    <nav class="nav" aria-label="Pages">${nav}</nav>
    <a class="top-cta" href="mission.html#roadmap">Early access: coming soon <span class="arr" aria-hidden="true">&rarr;</span></a>
    <button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu"><span class="bars" aria-hidden="true"><i></i><i></i></span><span class="menu-label">Menu</span></button>
  </div>
  <nav class="menu" id="menu" aria-label="Pages" hidden>${nav}<a href="mission.html#roadmap" class="menu-ea">Early access: coming soon &rarr;</a></nav>
</header>
<nav class="index" aria-label="On this page"></nav>`);
  document.body.insertAdjacentHTML("beforeend", `
<footer>
  <div class="wrap">
    <div class="foot-top">
      <p class="foot-line">Every version of you can come back.</p>
      <nav class="foot-cols" aria-label="Footer">
        <div><span class="label">Pages</span><ul>${PAGES.map((p) => `<li><a href="${p.href}">${esc(p.label)}</a></li>`).join("")}</ul></div>
        <div><span class="label">Check</span><ul><li><a href="technology.html#defaults">What ships</a></li><li><a href="docs.html#ledger">Network ledger</a></li><li><a href="technology.html#compare">Compared</a></li><li><a href="docs.html#flake">The flake, file by file</a></li></ul></div>
        <div><span class="label">Ahead</span><ul><li><a href="mission.html#roadmap">Roadmap</a></li><li><a href="mission.html#tracks">Compute, hardware, robots</a></li><li><a href="mission.html#pricing">How it pays for itself</a></li><li><a href="mission.html#faq">Questions</a></li></ul></div>
      </nav>
    </div>
    <div class="foot-small">
      <span>Built on NixOS and KDE Plasma; not affiliated with either.</span>
      <span>An OrangeCat project · fonts, pictures and music served from this site · no trackers, no cookies · rev. 2026-12-18</span>
      <span>Painted figures: bitbaum's own studio art. Desktop stills: rendered by the wallpaper's own preview tool. Drawn studies: made by this page, in your browser.</span>
      <span>Music: “Clair de lune”, Claude Debussy; played by Laurens Goedhart, 2011, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>, via <a href="https://commons.wikimedia.org/wiki/File:Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg">Wikimedia Commons</a>.</span>
      <span class="quiet">Privacy is necessary for an open society in the electronic age.</span>
      <span class="quiet">height 0 · 2009-01-03 18:15:05 UTC</span>
    </div>
  </div>
</footer>`);
  window.applyBrandText?.();

  const btn = $(".menu-btn"), menu = $("#menu");
  const setOpen = (open) => { btn.setAttribute("aria-expanded", String(open)); menu.hidden = !open; document.documentElement.classList.toggle("menu-open", open); };
  btn.addEventListener("click", () => setOpen(menu.hidden));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setOpen(false); btn.focus(); } });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });

  if (!reduceMotion) {
    const mark = $(".top .mark");
    mark.classList.add("turn-once");
    mark.addEventListener("animationend", () => mark.classList.remove("turn-once"), { once: true });
  }
})();

/* ------------------------------------------------------------------ header, progress, section index */
(function scrolling() {
  const header = $(".top"), progress = $(".progress"), index = $(".index");
  const sections = $$("main > section[data-index]");
  index.innerHTML = sections.map((s, i) => `<a href="#${s.id}"><span>${esc(s.dataset.index)}</span>${String(i + 1).padStart(2, "0")}</a>`).join("");
  const firstScreen = $("main > .hero, main > .band-top");
  let ticking = false;
  function onScroll() {
    ticking = false;
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight, edge = (firstScreen?.offsetHeight ?? innerHeight) * 0.7;
    header.classList.toggle("solid", y > edge);
    index.classList.toggle("show", y > edge && sections.length > 2);
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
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
})();

/* ------------------------------------------------------------------ reveal on scroll; principle lines light one by one */
(function reveal() {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -8% 0px" },
  );
  $$(".reveal").forEach((el) => io.observe(el));
  const lineIO = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("lit", e.isIntersecting)), { rootMargin: "-32% 0px -32% 0px" });
  $$(".line").forEach((el) => lineIO.observe(el));
})();

/* ------------------------------------------------------------------ a command is a control: click (or Enter) copies it */
$$("code.check").forEach((el) => {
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
});

/* ------------------------------------------------------------------ architecture: row ↔ plate (technology) */
(function architecture() {
  const rows = $$(".layers li");
  if (!rows.length) return;
  const light = (n) => $$(".layers li, .arch-fig .plate").forEach((el) => el.classList.toggle("on", el.dataset.layer === n));
  rows.forEach((li) => {
    li.addEventListener("pointerenter", () => light(li.dataset.layer));
    li.addEventListener("focusin", () => light(li.dataset.layer));
  });
  light("4"); // the companion, lit by default
})();

/* ------------------------------------------------------------------ the change loop: one step at a time, only on screen */
(function loop() {
  const fig = $("#loop");
  if (!fig) return;
  const nodes = $$(".node", fig), steps = $$("#loop-steps li"), arc = $(".arc", fig), n = $("#loop-n");
  const C = 785.4;
  let i = 0, timer = null;
  function show(k) {
    nodes.forEach((el, j) => el.classList.toggle("on", j === k));
    steps.forEach((el, j) => el.classList.toggle("on", j === k));
    arc.style.strokeDashoffset = String(C * (1 - (k + 1) / 7));
    n.textContent = k < 5 ? "n" : k === 5 ? "n+1" : "n";
  }
  show(reduceMotion ? 6 : 0);
  if (reduceMotion) { arc.style.strokeDashoffset = "0"; return; }
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = setInterval(() => show((i = (i + 1) % 7)), 2600);
  }).observe(fig);
  steps.forEach((el, k) => el.addEventListener("pointerenter", () => { i = k; show(k); }));
})();

/* ------------------------------------------------------------------ music: never on its own, only when asked */
(function music() {
  const btn = $("#music"), audio = $("#music-audio");
  if (!btn || !audio) return;
  btn.hidden = false;
  const set = (on) => { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("on", on); };
  let raf;
  function fade(to, done) {
    cancelAnimationFrame(raf);
    const from = audio.volume, t0 = performance.now(), d = 1800;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / d);
      audio.volume = from + (to - from) * k;
      if (k < 1) raf = requestAnimationFrame(step); else done?.();
    };
    raf = requestAnimationFrame(step);
  }
  btn.addEventListener("click", () => {
    if (audio.paused) { audio.volume = 0; audio.play().then(() => { set(true); fade(0.7); }).catch(() => set(false)); }
    else fade(0, () => { audio.pause(); set(false); });
  });
  audio.addEventListener("ended", () => set(false));
})();

/* ------------------------------------------------------------------ today's world: a different one each day, the same for everyone that day */
(function todayWorld() {
  const worlds = $$(".world[data-w]"), out = $("#today-world");
  if (!worlds.length || !out) return;
  const d = siteMoment().date, day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const pick = worlds[(Math.imul(day, 2654435761) >>> 0) % worlds.length];
  pick.classList.add("today");
  out.innerHTML = `If you woke your computer today, it would open onto <a href="#${pick.id}">${esc($(".wname", pick).textContent)}</a>. Tomorrow, somewhere else.`;
  out.hidden = false;
})();
