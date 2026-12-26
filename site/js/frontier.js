// The Frontier: new papers on what Tlonix follows. The list is the server's (/api/frontier: it asks arXiv and OpenAlex
// itself, a few times a day, so this page talks to nobody else); where there is no server, or it does not answer, the
// list is the one the site was built with (data/frontier.json). Every word of a paper is its source's: it is written
// with textContent, never as markup.
//
// Finding one: a search box, topics, how new, reviewed or not, and an order, all kept in the address
// (?topic=post-quantum&when=7&q=lattice&sort=title) so a narrowed list can be shared and the back button steps back
// through the choices. The decisions are the fleet's shared packages, as on the Library (js/vendor/kits.js): listkit
// reads and writes the address, counts each option and compares rows; searchkit finds what was meant.
//
// Not reading one: "Ask Virgil" on a paper opens the site's Ask panel on that paper (/ask/loader.js, about()), and the
// guide answers from the paper's own text. Only the paper's id and title are handed over; the server finds the rest.
onPage((signal) => {
  const list = document.querySelector("[data-fr-list]"), rail = document.querySelector("[data-fr-rail]");
  if (!list || !rail || !window.kits) return;
  const { parseQuery, writeQuery, emptyQuery, isNarrowed, matches, facetCounts, toggleInSet, compareBy, createSearch } = window.kits;
  const $1 = (sel, root = document) => root.querySelector(sel);
  const count = $1("[data-fr-status]"), asked = $1("[data-fr-asked]"), more = $1("[data-fr-more]"), active = $1("[data-fr-active]");
  const orderRow = $1("[data-fr-order]"), openBtn = $1("[data-fr-open]"), scrim = $1("[data-fr-scrim]");
  const box = $1("input[type=search]", rail), showBtn = $1("[data-fr-show]", rail), clearBtn = $1("[data-fr-clear]", rail), topicList = $1("[data-fr-topics]", rail);
  // The topics of scripts/lib/research-topics.mjs, each under a short name of its own (a test keeps the ids the same).
  const TOPICS = [
    ["agent-security", t("Safe AI agents")],
    ["post-quantum", t("Quantum-safe cryptography")],
    ["freedom-tech", t("Money and freedom")],
    ["system-security", t("System security")],
    ["verified-software", t("Proven software")],
    ["computer-agents", t("Agents that use computers")],
    ["models-and-agents", t("Models and their tools")],
    ["self-improvement", t("Self-improving AI")],
    ["reproducible-systems", t("Reproducible systems")],
    ["verifying-machines", t("Machines that verify")],
    ["open-worlds", t("Generated worlds")],
    ["progress", t("AI for science")],
    ["minds-joined", t("Brain interfaces")],
    ["sky", t("Sky and astronomy")],
  ];
  const NAME = new Map(TOPICS);
  const STEP = 30, DAY = 86400000;
  const lang = document.documentElement.lang || "en";
  const dayFmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const moment = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let guide = "Virgil";
  try { guide = (localStorage.getItem("tlonix-guide-name") || "").slice(0, 24) || guide; } catch { /* the name it has */ }

  if (!topicList.children.length) for (const [id, label] of TOPICS) {
    const li = el("li"), b = el("button");
    b.type = "button"; b.dataset.f = `topic:${id}`; b.setAttribute("aria-pressed", "false");
    b.append(el("span", "l", label), el("span", "n"));
    li.append(b); topicList.append(li);
  }

  // "when" is how new: a paper of the last three days is also one of the last seven, so the options nest and one is picked at a time
  const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const age = (r) => Math.round((today - r.at) / DAY);
  const spec = {
    facets: [
      { key: "topic", kind: "many", options: TOPICS.map(([id]) => id), value: (r) => r.p.topics },
      { key: "when", kind: "many", options: ["3", "7"], value: (r) => (age(r) <= 3 ? ["3", "7"] : age(r) <= 7 ? ["7"] : []) },
      { key: "kind", kind: "many", options: ["reviewed", "preprint"], value: (r) => (r.p.preprint ? "preprint" : "reviewed") },
    ],
    sorts: [
      { key: "new", by: [(r) => -r.at, (r) => r.i] },
      { key: "old", by: [(r) => r.at, (r) => r.i] },
      { key: "title", by: [(r) => r.p.title.replace(/^(the|a|an|on|towards?)\s+/i, "").toLowerCase(), (r) => r.i] },
    ],
    defaultSort: "new",
  };
  const ONE = new Set(["when"]); // a facet where a new choice replaces the old one
  const label = (key, v) => $1(`[data-f="${key}:${v}"] .l`, rail)?.textContent || v;

  let rows = [], finder = null, data = null, shown = STEP;
  let query = parseQuery(new URLSearchParams(location.search), spec);

  const arxiv = (p) => /^arxiv:(\d{4}\.\d{4,5})/.exec(p.id)?.[1];
  function entry(r) {
    const p = r.p, li = el("li"), art = el("article", "log-entry fr-entry");
    const meta = el("p", "log-meta");
    const time = el("time", "", dayFmt.format(new Date(r.at)));
    time.dateTime = p.publishedOn;
    meta.append(time, el("span", "", p.where));
    if (p.preprint) meta.append(el("span", "st st-plan", t("preprint, not peer reviewed")));
    const h = el("h2"), a = el("a", "", p.title);
    a.href = p.url; a.rel = "noopener";
    h.append(a);
    art.append(meta, h);
    if (p.authors.length) art.append(el("p", "fr-by", p.moreAuthors ? t("{names} and {count} more", { names: p.authors.join(", "), count: p.moreAuthors }) : p.authors.join(", ")));
    const words = p.abstract || p.excerpt;
    if (words) {
      const ex = el("p", "fr-ex", words);
      art.append(ex);
      if (words.length > 320) {
        const b = el("button", "fr-toggle", t("Whole summary"));
        b.type = "button"; b.setAttribute("aria-expanded", "false");
        art.append(b);
      } else ex.classList.add("open");
    }
    const acts = el("p", "fr-acts");
    const ask = el("button", "fr-ask", t("Ask {name}", { name: guide }));
    ask.type = "button"; ask.dataset.ask = p.id;
    const read = el("a", "fr-read", t("Read the paper"));
    read.href = p.url; read.rel = "noopener";
    acts.append(ask, read);
    if (arxiv(p)) { const pdf = el("a", "fr-read", "PDF"); pdf.href = `https://arxiv.org/pdf/${arxiv(p)}`; pdf.rel = "noopener"; acts.append(pdf); }
    art.append(acts);
    const tags = el("p", "fr-tags");
    for (const id of p.topics) {
      if (!NAME.has(id)) continue;
      const b = el("button", "fr-tag", NAME.get(id));
      b.type = "button"; b.dataset.topic = id;
      tags.append(b);
    }
    art.append(tags);
    li.append(art);
    return li;
  }
  // "today" and "yesterday" in the reader's language, as their browser says them
  const rel = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const near = (n) => { const w = rel.format(-Math.max(0, n), "day"); return w.charAt(0).toLocaleUpperCase(lang) + w.slice(1); };
  const dayHead = (r) => {
    const n = age(r), li = el("li", "fr-day");
    li.append(el("p", "fr-day-t", n <= 1 ? near(n) : dayFmt.format(new Date(r.at))));
    return li;
  };

  function render() {
    if (!data) return;
    const hits = query.q ? finder.search(query.q) : null;
    const rank = hits ? new Map(hits.map((h, i) => [h.item, i])) : null;
    const pool = rank ? rows.filter((r) => rank.has(r)) : rows;
    const q0 = { ...query, q: "" };
    let on = matches(pool, spec, q0);
    const counts = facetCounts(pool, spec, q0);
    // with words typed and no order chosen, the search's own order (title before authors before summary)
    const byRank = rank && query.sort === "new";
    on = byRank ? [...on].sort((a, b) => rank.get(a) - rank.get(b)) : [...on].sort(compareBy(spec.sorts.find((s) => s.key === query.sort).by, "asc"));
    const page = on.slice(0, shown), nodes = [];
    const byDay = !byRank && query.sort !== "title";
    let last = null;
    for (const r of page) {
      if (byDay && r.p.publishedOn !== last) { nodes.push(dayHead(r)); last = r.p.publishedOn; }
      nodes.push(entry(r));
    }
    list.replaceChildren(...nodes);
    list.classList.toggle("by-day", byDay);
    const left = on.length - page.length;
    more.hidden = left <= 0;
    if (left > 0) more.firstElementChild.textContent = t("Show {count} more", { count: Math.min(STEP, left) });

    for (const b of rail.querySelectorAll("[data-f]")) {
      const [key, v] = b.dataset.f.split(":");
      const picked = (query.facets[key] || []).includes(v);
      b.setAttribute("aria-pressed", String(picked));
      const n = counts[key]?.[v] ?? 0;
      $1(".n", b).textContent = String(n);
      b.classList.toggle("none", !n && !picked);
    }
    for (const b of orderRow.querySelectorAll("[data-sort]")) b.setAttribute("aria-pressed", String(b.dataset.sort === query.sort));
    const narrowed = isNarrowed(query);
    clearBtn.hidden = !narrowed && query.sort === "new";
    count.textContent = !narrowed ? t("{all} papers from the last thirty days", { all: rows.length }) : on.length ? t("{shown} of {all} shown", { shown: on.length, all: rows.length }) : t("Nothing matches. Clear a filter or try other words.");
    asked.textContent = t("asked {when}", { when: moment.format(new Date(data.updatedAt)) });
    const chips = [];
    for (const [key, vs] of Object.entries(query.facets)) for (const v of vs || []) chips.push([key, v, label(key, v)]);
    if (query.q) chips.push(["q", query.q, `“${query.q}”`]);
    active.replaceChildren(...chips.map(([key, v, name]) => {
      const li = el("li"), b = el("button");
      b.type = "button"; b.dataset.drop = `${key}:${v}`; b.setAttribute("aria-label", t("Remove {name}", { name }));
      const x = el("span", "x", "×"); x.setAttribute("aria-hidden", "true");
      b.append(el("span", "", name), x);
      li.append(b); return li;
    }));
    if (chips.length > 1) {
      const li = el("li"), b = el("button", "lib-clear-all", t("Clear all"));
      b.type = "button"; b.dataset.drop = "*";
      li.append(b); active.append(li);
    }
    if (openBtn) $1(".n", openBtn).textContent = chips.length ? `· ${chips.length}` : "";
    showBtn.textContent = t("Show {n}", { n: on.length });
    if (box.value.trim() !== query.q) box.value = query.q;
  }

  // a choice is a step the back button can undo; typing replaces the step it is part of
  function commit(next, push) {
    const params = writeQuery(new URLSearchParams(location.search), next, spec, query);
    query = next; shown = STEP;
    history[push ? "pushState" : "replaceState"](history.state, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
    render();
  }
  const toggle = (key, v) => {
    const now = query.facets[key] || [];
    commit({ ...query, facets: { ...query.facets, [key]: ONE.has(key) ? (now.includes(v) ? [] : [v]) : toggleInSet(now, v) } }, true);
  };
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (b) { const [key, v] = b.dataset.f.split(":"); toggle(key, v); }
    if (e.target.closest("[data-fr-clear]")) commit(emptyQuery(spec), true);
    if (e.target.closest("[data-fr-show], [data-fr-close]")) sheet(false);
  }, { signal });
  orderRow.addEventListener("click", (e) => { const o = e.target.closest("[data-sort]"); if (o) commit({ ...query, sort: o.dataset.sort, dir: "asc" }, true); }, { signal });
  active.addEventListener("click", (e) => {
    const b = e.target.closest("[data-drop]");
    if (!b) return;
    const d = b.dataset.drop, i = d.indexOf(":"), key = d.slice(0, i), v = d.slice(i + 1);
    if (d === "*") commit(emptyQuery(spec), true);
    else if (key === "q") commit({ ...query, q: "" }, true);
    else commit({ ...query, facets: { ...query.facets, [key]: (query.facets[key] || []).filter((x) => x !== v) } }, true);
  }, { signal });
  list.addEventListener("click", (e) => {
    const tag = e.target.closest(".fr-tag");
    if (tag) {
      if ((query.facets.topic || []).includes(tag.dataset.topic)) return;
      commit({ ...query, facets: { ...query.facets, topic: [tag.dataset.topic] } }, true);
      $1("#papers").scrollIntoView({ block: "start" });
      return;
    }
    const fold = e.target.closest(".fr-toggle");
    if (fold) {
      const open = fold.getAttribute("aria-expanded") !== "true";
      fold.setAttribute("aria-expanded", String(open));
      fold.textContent = open ? t("Less") : t("Whole summary");
      fold.previousElementSibling.classList.toggle("open", open);
      return;
    }
    const ask = e.target.closest(".fr-ask");
    if (ask) {
      const p = data.papers.find((x) => x.id === ask.dataset.ask);
      if (p && typeof window.tlonixAskPanel?.about === "function") window.tlonixAskPanel.about({ id: p.id, title: p.title });
    }
  }, { signal });
  more.addEventListener("click", () => { shown += STEP; render(); }, { signal });
  let typing = 0;
  box.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(() => commit({ ...query, q: box.value.trim() }, false), 150); }, { signal });
  $1("form", rail).addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); commit({ ...query, q: box.value.trim() }, false); sheet(false); }, { signal });
  addEventListener("popstate", () => { query = parseQuery(new URLSearchParams(location.search), spec); shown = STEP; render(); }, { signal });
  // "/" goes to the search box, from anywhere on the page that is not already a field
  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    if (!wide.matches) sheet(true);
    box.focus();
  }, { signal });

  // on a phone the rail is a sheet, opened by one button (the Library's, and its styles)
  const wide = matchMedia("(min-width: 1100px)");
  function sheet(open) {
    if (wide.matches && open) return;
    const was = rail.classList.contains("open");
    rail.classList.toggle("open", open);
    scrim.hidden = !open;
    openBtn?.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("lib-sheet-open", open);
    if (open) $1("[data-fr-close]", rail)?.focus();
    else if (was) openBtn?.focus();
  }
  openBtn?.addEventListener("click", () => sheet(true), { signal });
  scrim.addEventListener("click", () => sheet(false), { signal });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && rail.classList.contains("open")) sheet(false); }, { signal });
  wide.addEventListener("change", () => sheet(false), { signal });
  signal.addEventListener("abort", () => { openBtn?.remove(); document.documentElement.classList.remove("lib-js", "lib-sheet-open"); });

  const start = (got) => {
    if (signal.aborted || !got || !Array.isArray(got.papers)) return false;
    data = got;
    rows = data.papers.map((p, i) => ({ p, i, at: Date.parse(`${p.publishedOn}T00:00:00Z`) }));
    finder = createSearch(rows, {
      fields: [
        { name: "title", get: (r) => r.p.title },
        { name: "authors", get: (r) => r.p.authors.join(" ") },
        { name: "where", get: (r) => r.p.where },
        { name: "topics", get: (r) => r.p.topics.map((id) => NAME.get(id) || "").join(" ") },
        { name: "summary", get: (r) => r.p.abstract || r.p.excerpt || "" },
      ],
      prefix: "last",
      typos: { oneTypoFrom: 6, twoTyposFrom: 9 }, // as on the Library: a short word one letter off matches too much
    });
    document.documentElement.classList.add("lib-js");
    rail.hidden = false; orderRow.hidden = false;
    if (openBtn && openBtn.parentElement !== document.body) {
      // the page's sections are stacking contexts, so a fixed button inside one would sit under the music bar:
      // it lives at the top of the body while this page is shown (as on the Library)
      document.body.append(openBtn);
      openBtn.hidden = false;
    }
    render();
    return true;
  };

  count.textContent = t("Fetching the list…");
  const get = (url) => fetch(url, { signal, headers: { Accept: "application/json" } }).then((res) => (res.ok ? res.json() : null), () => null);
  get("/api/frontier").then((got) => start(got) || get("data/frontier.json").then((built) => {
    if (!start(built) && !signal.aborted) count.textContent = t("The list could not be fetched just now. Try again in a while.");
  }));
});
