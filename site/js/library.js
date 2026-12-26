// The library's filters: first the kind of work (tabs above the works: every kind until one is chosen), then shelves, levels, years, authors, whose shelf a work is also on, a search box and an order,
// all kept in the address (?shelf=k,l&level=research&q=godel&sort=year&dir=desc) so a filtered list can be shared
// and the back button steps back through the choices. The decisions are the fleet's shared packages, vendored in
// js/vendor/kits.js: listkit reads and writes the address, counts each option and compares rows; searchkit finds
// what was meant (typos, prefixes while typing). Without JavaScript the page is the plain list, every entry on its shelf.
onPage((signal) => {
  const rail = document.querySelector("[data-lib-rail]");
  if (!rail || !window.kits) return;
  const { parseQuery, writeQuery, emptyQuery, isNarrowed, matches, facetCounts, toggleInSet, compareBy, createSearch } = window.kits;
  const shelves = [...document.querySelectorAll(".lib-shelf")];
  const flat = document.querySelector("[data-lib-flat]");
  const LEVELS = ["anyone", "curious", "technical", "research"];
  const ERAS = [["-1949", -9999, 1949], ["1950-1979", 1950, 1979], ["1980-1999", 1980, 1999], ["2000-2014", 2000, 2014], ["2015-2022", 2015, 2022], ["2023-", 2023, 9999]];
  // a path is a question and a few works that answer it, in the order written on its button
  const doorsRow = document.querySelector(".lib-doors"), pathsRow = document.querySelector("[data-lib-paths]");
  const PATHS = Object.fromEntries([...pathsRow.querySelectorAll("[data-lib-path]")].map((b) => [b.dataset.libPath, b.dataset.ids.split(" ")]));
  const rows = [...document.querySelectorAll(".lib-entry")].map((el, i) => {
    const year = Number(el.dataset.year) || null;
    return {
      el, i, home: el.parentElement, year,
      shelves: el.dataset.shelves.split(" "),
      room: el.closest(".lib-shelf").dataset.room,
      paths: Object.keys(PATHS).filter((p) => PATHS[p].includes(el.id)),
      level: el.dataset.level,
      vibe: (el.dataset.vibe || "").split(" ").filter(Boolean),
      kind: el.dataset.kind,
      type: el.dataset.type,
      era: year == null ? null : ERAS.find(([, a, b]) => year >= a && year <= b)[0],
      rec: (el.dataset.rec || "").split(" ").filter(Boolean),
      author: (el.dataset.author || "").split(" ").filter(Boolean),
      start: el.dataset.start == null ? null : Number(el.dataset.start),
      title: el.querySelector("cite")?.textContent || "",
      id: el.id,
      meta: el.querySelector(".lib-meta")?.textContent || "",
      tags: (el.dataset.tags || "").replace(/-/g, " "),
      text: [...el.querySelectorAll(".lib-start-note, .lib-body p:not(.lib-read)")].map((p) => p.textContent).join(" "),
    };
  });
  const options = (key) => [...rail.querySelectorAll(`[data-f^="${key}:"]`)].map((b) => b.dataset.f.slice(key.length + 1));
  const spec = {
    facets: [
      { key: "shelf", kind: "many", options: options("shelf"), value: (r) => r.shelves },
      { key: "room", kind: "many", options: [...doorsRow.querySelectorAll("[data-lib-door]")].map((a) => a.dataset.libDoor), value: (r) => r.room },
      { key: "path", kind: "many", options: Object.keys(PATHS), value: (r) => r.paths },
      { key: "level", kind: "many", options: LEVELS, value: (r) => r.level },
      { key: "vibe", kind: "many", options: options("vibe"), value: (r) => r.vibe }, // stories, films, pictures and music; the same ten words as Klangy
      { key: "era", kind: "many", options: ERAS.map((e) => e[0]), value: (r) => r.era },
      { key: "rec", kind: "many", options: options("rec"), value: (r) => r.rec },
      { key: "author", kind: "many", options: options("author"), value: (r) => r.author },
      { key: "start", kind: "many", options: ["ten"], value: (r) => (r.start == null ? null : "ten") }, // the Start here chip
    ],
    sorts: [
      { key: "shelf", by: [(r) => r.i] },
      // start here: the ten first, then the easiest, then the oldest
      { key: "start", by: [(r) => r.start, (r) => LEVELS.indexOf(r.level), (r) => r.year] },
      { key: "path", by: [(r) => PATHS[query.facets.path?.[0]]?.indexOf(r.el.id) ?? 0, (r) => r.i] },
      { key: "year", by: [(r) => r.year, (r) => r.i] },
      { key: "title", by: [(r) => r.title.replace(/^(the|a|an|on|el|la|le|der|die|das)\s+/i, ""), (r) => r.i] },
    ],
    defaultSort: "shelf",
  };
  const finder = createSearch(rows, {
    fields: [
      { name: "title", get: (r) => r.title },
      { name: "id", get: (r) => r.id },
      { name: "meta", get: (r) => r.meta },
      { name: "tags", get: (r) => r.tags },
      { name: "text", get: (r) => r.text },
    ],
    prefix: "last",
    // one typo from six letters, not four: in 422 entries "godel" one letter from "model" matched a quarter of them
    typos: { oneTypoFrom: 6, twoTyposFrom: 9 },
  });

  const box = rail.querySelector("input[type=search]");
  const count = document.querySelector(".lib-count");
  const openBtn = document.querySelector("[data-lib-open]");
  const scrim = document.querySelector("[data-lib-scrim]");
  const showBtn = rail.querySelector("[data-lib-show]");
  const clearBtn = rail.querySelector("[data-lib-clear]");
  const startBtn = pathsRow.querySelector("[data-lib-start]");
  const active = document.querySelector("[data-lib-active]");
  // a shelf shows its first works and a way to the rest: a few while every room is open, more once one is chosen
  const PREVIEW = 3, PREVIEW_ROOM = 6;
  // the kind of work: chosen by a tab and kept in the address as ?type=; books and papers stand together otherwise
  const typesRow = document.querySelector("[data-lib-types]"), orderRow = document.querySelector("[data-lib-order]");
  const TYPES = [...typesRow.querySelectorAll("[data-type]")].map((b) => b.dataset.type);
  const readType = () => { const v = new URLSearchParams(location.search).get("type"); return TYPES.includes(v) ? v : null; };
  let chosenType = readType();
  const typeNow = () => chosenType || "all";
  const heads = [...document.querySelectorAll(".lib-room")];
  // a room was chosen and nothing else
  const onlyRoom = () => query.facets.room?.length === 1 && !isNarrowed({ ...query, facets: { ...query.facets, room: [] } });
  const label = (key, v) => key === "room" ? doorsRow.querySelector(`[data-lib-door="${v}"] .l`).textContent : key === "path" ? pathsRow.querySelector(`[data-lib-path="${v}"] .l`).textContent : rail.querySelector(`[data-f="${key}:${v}"] .l`)?.textContent || v;
  let query = parseQuery(new URLSearchParams(location.search), spec);

  let rank = null; // with words typed, the search's own order (title before tags before text); null without
  function place(on, type) {
    if (query.sort === "shelf" && rank) {
      flat.append(...[...on].sort((a, b) => rank.get(a) - rank.get(b)).map((r) => r.el));
      flat.hidden = false;
      for (const s of [...shelves, ...heads]) s.hidden = true;
      return;
    }
    if (query.sort === "shelf") {
      if (!flat.hidden) { for (const r of rows) r.home.append(r.el); flat.hidden = true; } // rows are in page order
      const few = onlyRoom() ? PREVIEW_ROOM : !isNarrowed(query) ? PREVIEW : 0;
      for (const s of shelves) {
        s.hidden = !s.querySelector(".lib-entry:not([hidden])");
        // a narrowed shelf says how many of its works are shown
        const head = s.querySelector(".sh .t"), all = s.querySelectorAll(".lib-entry").length, shown = s.querySelectorAll(".lib-entry:not([hidden])").length;
        let note = s.querySelector(".sh .lib-shown");
        if (!note) { note = Object.assign(document.createElement("span"), { className: "t lib-shown" }); head.after(note); }
        note.textContent = t("{shown} of {all} shown", { shown, all });
        note.hidden = shown === all; head.hidden = shown !== all;
        const list = [...s.querySelectorAll(".lib-entry:not([hidden])")];
        list.forEach((el, i) => el.classList.toggle("lib-cut", few > 0 && i >= few && !el.classList.contains("open")));
        let more = s.querySelector("[data-lib-all]");
        if (few && all > Math.min(few, list.length)) {
          if (!more) { more = Object.assign(document.createElement("button"), { type: "button", className: "lib-all" }); more.dataset.libAll = s.dataset.shelf; s.append(more); }
          more.textContent = t("All {n} on this shelf", { n: all });
          more.hidden = false;
        } else if (more) more.hidden = true;
      }
      for (const h of heads) h.hidden = !shelves.some((s) => !s.hidden && s.dataset.room === h.dataset.room);
      return;
    }
    const order = [...on].sort(compareBy(spec.sorts.find((s) => s.key === query.sort).by, query.dir));
    flat.append(...order.map((r) => r.el));
    flat.hidden = false;
    for (const s of [...shelves, ...heads]) s.hidden = true;
  }
  function render() {
    const hits = query.q ? finder.search(query.q) : null;
    rank = hits ? new Map(hits.map((h, i) => [h.item, i])) : null;
    const pool = hits ? new Set(rank.keys()) : null;
    const type = typeNow();
    const all = pool ? rows.filter((r) => pool.has(r)) : rows;
    const base = type === "all" ? all : all.filter((r) => r.type === type);
    const q0 = { ...query, q: "" };
    // each tab counts what it would show with everything else as it is
    const across = matches(all, spec, q0);
    for (const b of typesRow.querySelectorAll("[data-type]")) {
      const k = b.dataset.type, n = k === "all" ? across.length : across.filter((r) => r.type === k).length;
      b.setAttribute("aria-pressed", String(k === type));
      b.querySelector(".n").textContent = String(n);
      b.classList.toggle("none", !n && k !== type);
    }
    const on = new Set(matches(base, spec, q0));
    // what a press would show: the rail leaves a path behind, and a shelf leaves its room (see the click below)
    const wide0 = { ...q0, facets: { ...q0.facets, path: [], start: [] } };
    const counts = { ...facetCounts(base, spec, wide0), shelf: facetCounts(base, spec, { ...wide0, facets: { ...wide0.facets, room: [] } }).shelf };
    for (const r of rows) r.el.hidden = !on.has(r);
    if ((isNarrowed(query) && !onlyRoom()) || query.sort !== "shelf") for (const r of rows) r.el.classList.remove("lib-cut");
    place(on, type);
    for (const b of rail.querySelectorAll("[data-f]")) {
      const [key, v] = b.dataset.f.split(":");
      const picked = (query.facets[key] || []).includes(v);
      b.setAttribute("aria-pressed", String(picked));
      const n = counts[key]?.[v] ?? 0;
      b.querySelector(".n").textContent = String(n);
      b.classList.toggle("none", !n && !picked);
    }
    for (const d of rail.querySelectorAll("details[data-facet]")) {
      const k = (query.facets[d.dataset.facet] || []).length;
      let badge = d.querySelector("summary .n");
      if (!badge) { badge = document.createElement("span"); badge.className = "n"; d.querySelector("summary").append(badge); }
      badge.textContent = k ? String(k) : "";
      if (k) d.open = true;
    }
    const sortNow = query.sort === "year" ? `year:${query.dir}` : query.sort;
    for (const b of orderRow.querySelectorAll("[data-sort]")) b.setAttribute("aria-pressed", String(b.dataset.sort === sortNow));
    const narrowed = isNarrowed(query) || type !== "all";
    const picked = Object.values(query.facets).reduce((a, v) => a + v.length, 0) + (query.q ? 1 : 0);
    clearBtn.hidden = !narrowed && query.sort === "shelf";
    count.textContent = type === "all" && !isNarrowed(query) ? t("{all} works", { all: rows.length }) : on.size ? t("{shown} of {all} shown", { shown: on.size, all: rows.length }) : t("Nothing matches. Clear a filter or try other words.");
    const hear = document.querySelector("[data-lib-hear]"), vibes = query.facets.vibe || [];
    hear.hidden = !vibes.length; hear.href = `https://klangy.orangecat.ch/${LOC}${vibes.length ? `?vibe=${vibes.join(",")}` : ""}`;
    const isStart = (query.facets.start || []).includes("ten");
    startBtn?.setAttribute("aria-pressed", String(isStart));
    for (const b of pathsRow.querySelectorAll("[data-lib-path]")) b.setAttribute("aria-pressed", String((query.facets.path || []).includes(b.dataset.libPath)));
    for (const a of doorsRow.querySelectorAll("[data-lib-door]")) { if ((query.facets.room || []).includes(a.dataset.libDoor)) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }
    document.querySelector(".lib-results")?.classList.toggle("is-start", isStart);
    const chips = [];
    for (const [key, vs] of Object.entries(query.facets)) for (const v of vs || []) chips.push([key, v, key === "start" ? startBtn.querySelector(".l").textContent : label(key, v)]);
    if (query.q) chips.push(["q", query.q, `“${query.q}”`]);
    active.replaceChildren(...chips.map(([key, v, name]) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.dataset.drop = `${key}:${v}`; b.setAttribute("aria-label", t("Remove {name}", { name }));
      b.append(Object.assign(document.createElement("span"), { textContent: name }), Object.assign(document.createElement("span"), { className: "x", textContent: "×", ariaHidden: "true" }));
      li.append(b); return li;
    }));
    if (chips.length > 1) {
      const li = document.createElement("li");
      li.append(Object.assign(document.createElement("button"), { type: "button", className: "lib-clear-all", textContent: t("Clear all") }));
      li.firstChild.dataset.drop = "*";
      active.append(li);
    }
    if (openBtn) openBtn.querySelector(".n").textContent = picked ? `· ${picked}` : "";
    if (showBtn) showBtn.textContent = t("Show {n}", { n: on.size });
    if (box.value.trim() !== query.q) box.value = query.q;
  }
  // a choice is a step the back button can undo; typing replaces the step it is part of
  function commit(next, push, type = chosenType) {
    const params = writeQuery(new URLSearchParams(location.search), next, spec, query);
    if (type) params.set("type", type); else params.delete("type");
    params.delete("kind"); // an older address's kind filter: the tabs replaced it
    query = next; chosenType = type;
    const url = `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`;
    history[push ? "pushState" : "replaceState"](history.state, "", url);
    render();
  }
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (b) {
      const [key, v] = b.dataset.f.split(":");
      // the rail looks across the library: a path is left behind, and a shelf leaves the room it was found in
      const left = query.facets.path?.length || query.facets.start?.length;
      commit({ ...query, facets: { ...query.facets, path: [], start: [], ...(key === "shelf" ? { room: [] } : {}), [key]: toggleInSet(query.facets[key] || [], v) }, ...(left ? { sort: "shelf", dir: "asc" } : {}) }, true);
    }
    const o = e.target.closest("[data-sort]");
    if (o) {
      const [sort, dir = "asc"] = o.dataset.sort.split(":");
      commit({ ...query, sort, dir }, true);
    }
    if (e.target.closest("[data-lib-clear]")) commit(emptyQuery(spec), true, null);
    if (e.target.closest("[data-lib-show], [data-lib-close]")) sheet(false);
  }, { signal });
  typesRow.addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (b) commit(query, true, b.dataset.type);
  }, { signal });
  orderRow.addEventListener("click", (e) => {
    const o = e.target.closest("[data-sort]");
    if (!o) return;
    const [sort, dir = "asc"] = o.dataset.sort.split(":");
    commit({ ...query, sort, dir }, true);
  }, { signal });
  // a room, a path or Start here is a fresh beginning: it replaces what was chosen; chosen again, it is let go
  const begin = (key, v, sort) => {
    const on = (query.facets[key] || []).includes(v);
    commit(on ? emptyQuery(spec) : { ...emptyQuery(spec), facets: { ...emptyQuery(spec).facets, [key]: [v] }, sort, dir: "asc" }, true, null);
    if (!on) results.scrollIntoView({ block: "start" });
  };
  doorsRow.addEventListener("click", (e) => {
    const a = e.target.closest("[data-lib-door]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    begin("room", a.dataset.libDoor, "shelf");
  }, { signal });
  pathsRow.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("libAny" in b.dataset) {
      // one work, at random, opened
      const r = rows[Math.floor(Math.random() * rows.length)];
      commit(emptyQuery(spec), true, null);
      show(r.el);
      r.el.scrollIntoView({ block: "center" });
      return;
    }
    if (b === startBtn) begin("start", "ten", "start"); else begin("path", b.dataset.libPath, "path");
  }, { signal });
  active.addEventListener("click", (e) => {
    const b = e.target.closest("[data-drop]");
    if (!b) return;
    const d = b.dataset.drop, i = d.indexOf(":"), key = d.slice(0, i), v = d.slice(i + 1);
    if (d === "*") commit(emptyQuery(spec), true, null);
    else if (key === "q") commit({ ...query, q: "" }, true);
    else commit({ ...query, facets: { ...query.facets, [key]: (query.facets[key] || []).filter((x) => x !== v) }, ...(key === "start" || key === "path" ? { sort: "shelf", dir: "asc" } : {}) }, true);
  }, { signal });
  const results = document.querySelector(".lib-results");
  results.addEventListener("click", (e) => {
    const all = e.target.closest("[data-lib-all]");
    if (all) { commit({ ...query, facets: { ...query.facets, room: [], shelf: [all.dataset.libAll] } }, true); results.scrollIntoView({ block: "start" }); return; }
    // a card opens in place: its title is the button, and the whole head answers a click
    const card = e.target.closest(".lib-entry");
    if (!card || e.target.closest(".lib-body")) return;
    show(card, !card.classList.contains("open"));
  }, { signal });
  function show(card, open = true) {
    card.classList.toggle("open", open);
    if (open) { card.classList.remove("lib-cut"); explore(card); }
    card.querySelector(".lib-toggle").setAttribute("aria-expanded", String(open));
  }
  // ways into a work, asked of the guide (common.js opens his panel for data-ask); the page's own words stay as they are
  function explore(card) {
    const body = card.querySelector(".lib-body");
    if (body.querySelector(".lib-ask")) return;
    const work = `“${card.querySelector("cite").textContent}” (${card.querySelector(".lib-meta").textContent.split(" · ")[0]})`;
    const ways = [
      [t("In one minute"), t("Tell me about {work} in one minute: the main idea, and why it matters.", { work })],
      [t("From the beginning"), t("Explain {work} to me as if I had never read anything on the subject.", { work })],
      [t("For and against"), t("Give me the strongest case for {work}, then the strongest case against it. Do not settle it for me.", { work })],
      [t("What can I do with it?"), t("What could I build or try myself with the idea in {work}?", { work })],
    ];
    const box = Object.assign(document.createElement("div"), { className: "lib-ask" });
    box.append(Object.assign(document.createElement("span"), { className: "lib-k", textContent: t("Explore it with Virgil") }));
    for (const [label, q] of ways) { const b = Object.assign(document.createElement("button"), { type: "button", textContent: label }); b.dataset.ask = q; box.append(b); }
    body.querySelector(".lib-answer, .lib-rec, .lib-read").before(box); // the reader's own look comes before our answer
  }
  // the authors' list can be searched
  const find = rail.querySelector("[data-lib-find]");
  find?.addEventListener("input", () => {
    const q = find.value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (const li of find.parentElement.querySelectorAll("li")) li.hidden = !!q && !li.textContent.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q);
  }, { signal });
  // "/" goes to the search box, from anywhere on the page that is not already a field
  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    if (!wide.matches) sheet(true);
    box.focus();
  }, { signal });
  let typing = 0;
  box.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => commit({ ...query, q: box.value.trim() }, false), 150);
  }, { signal });
  rail.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); commit({ ...query, q: box.value.trim() }, false); sheet(false); }, { signal });
  addEventListener("popstate", () => { query = parseQuery(new URLSearchParams(location.search), spec); chosenType = readType(); render(); }, { signal });

  // on a phone the rail is a sheet, opened by one button
  const wide = matchMedia("(min-width: 1100px)");
  function sheet(open) {
    if (wide.matches && open) return;
    const was = rail.classList.contains("open");
    rail.classList.toggle("open", open);
    scrim.hidden = !open;
    openBtn?.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("lib-sheet-open", open);
    if (open) rail.querySelector("[data-lib-close]")?.focus();
    else if (was) openBtn?.focus();
  }
  openBtn?.addEventListener("click", () => sheet(true), { signal });
  // on a tablet the button steps away while the reader scrolls down and comes back on the way up (style.css)
  const tablet = matchMedia("(min-width: 900px) and (max-width: 1099.98px)");
  let lastY = scrollY;
  addEventListener("scroll", () => {
    const y = scrollY, dy = y - lastY;
    if (Math.abs(dy) < 8) return;
    openBtn?.classList.toggle("away", tablet.matches && dy > 0 && y > 400);
    lastY = y;
  }, { signal, passive: true });
  scrim.addEventListener("click", () => sheet(false), { signal });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && rail.classList.contains("open")) sheet(false); }, { signal });
  wide.addEventListener("change", () => sheet(false), { signal });

  // a link to one entry (library.html#g09, or from the thesis) always shows it, whatever was filtered
  const reveal = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const card = el?.closest?.(".lib-entry");
    if (card) { card.classList.add("lib-linked"); show(card); } // an entry someone linked to is shown whole
    if (el && (el.closest(".lib-entry")?.hidden || el.closest(".lib-shelf")?.hidden)) { commit(emptyQuery(spec), false, "all"); el.scrollIntoView(); }
  };
  addEventListener("hashchange", reveal, { signal });
  document.addEventListener("click", (e) => { if (e.target.closest('a[href^="#"]')) requestAnimationFrame(reveal); }, { signal });

  document.documentElement.classList.add("lib-js");
  rail.hidden = false; pathsRow.hidden = false;
  for (const a of doorsRow.querySelectorAll("[data-lib-door]")) a.querySelector(".n").textContent = t("{all} works", { all: rows.filter((r) => r.room === a.dataset.libDoor).length });
  typesRow.hidden = false; orderRow.hidden = false;
  if (openBtn) {
    // the page's sections are stacking contexts (isolation: isolate), so a fixed button inside one would sit under
    // the music bar, whatever its z-index: it lives at the top of the body while this page is shown
    document.body.append(openBtn);
    signal.addEventListener("abort", () => openBtn.remove());
    openBtn.hidden = false;
  }
  render();
  reveal();
});
