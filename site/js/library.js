// The library: one search always in reach, the kinds of work, six rooms, and a small filter for the rest (level, years,
// feeling, whose shelf a work is also on). The first page offers rooms, questions and ten works to begin with; every
// choice walks in: the rooms step aside, and what was chosen has the page to itself, with one way back.
// Choices are kept in the address (?shelf=k,l&level=research&q=godel&sort=year&dir=desc) so a filtered list can be shared
// and the back button steps back through the choices. The decisions are the fleet's shared packages, vendored in
// js/vendor/kits.js: listkit reads and writes the address, counts each option and compares rows; searchkit finds
// what was meant (typos, prefixes while typing). Without JavaScript the page is the plain list, every entry on its shelf.
onPage((signal) => {
  const rail = document.querySelector("[data-lib-rail]");
  if (!rail || !window.kits) return;
  const { parseQuery, writeQuery, emptyQuery, isNarrowed, matches, facetCounts, toggleInSet, compareBy, createSearch } = window.kits;
  const bar = document.querySelector("[data-lib-bar]");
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
      { key: "shelf", kind: "many", options: shelves.map((s) => s.dataset.shelf), value: (r) => r.shelves },
      { key: "room", kind: "many", options: [...doorsRow.querySelectorAll("[data-lib-door]")].map((a) => a.dataset.libDoor), value: (r) => r.room },
      { key: "path", kind: "many", options: Object.keys(PATHS), value: (r) => r.paths },
      { key: "level", kind: "many", options: LEVELS, value: (r) => r.level },
      { key: "vibe", kind: "many", options: options("vibe"), value: (r) => r.vibe }, // stories, films, pictures and music; the same ten words as Klangy
      { key: "era", kind: "many", options: ERAS.map((e) => e[0]), value: (r) => r.era },
      { key: "rec", kind: "many", options: options("rec"), value: (r) => r.rec },
      { key: "start", kind: "many", options: ["ten"], value: (r) => (r.start == null ? null : "ten") }, // the ten to begin with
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

  const box = bar.querySelector("input[type=search]");
  const count = document.querySelector(".lib-count");
  const openBtn = document.querySelector("[data-lib-open]");
  const scrim = document.querySelector("[data-lib-scrim]");
  const showBtn = rail.querySelector("[data-lib-show]");
  // on a wide screen the filter is not behind a button: each of its groups is a menu beside the search, made of the same words
  const picks = [...rail.querySelectorAll(".lib-facet")].map((g) => {
    const name = g.querySelector(".lib-facet-t").textContent, menu = document.createElement("select");
    menu.className = "lib-pick"; menu.dataset.libPick = g.querySelector("[data-f]").dataset.f.split(":")[0];
    menu.setAttribute("aria-label", name);
    menu.append(new Option(name, ""), ...[...g.querySelectorAll("[data-f]")].map((b) => new Option("", b.dataset.f.slice(b.dataset.f.indexOf(":") + 1))));
    openBtn.before(menu);
    return menu;
  });
  const clearBtn = rail.querySelector("[data-lib-clear]");
  const active = document.querySelector("[data-lib-active]");
  // a shelf shows its first works and a way to the rest
  const phone = matchMedia("(max-width: 699.98px)");
  const PREVIEW = 3, PREVIEW_ROOM = 6;
  const here = document.querySelector("[data-lib-here]"), near = here.querySelector("[data-lib-near]");
  const ten = document.querySelector("[data-lib-ten]"), every = document.querySelector("[data-lib-every]");
  const byId = Object.fromEntries(shelves.map((s) => [s.dataset.shelf, s]));
  // the kind of work: chosen by a tab and kept in the address as ?type=; books and papers stand together otherwise
  const typesRow = document.querySelector("[data-lib-types]"), sortBox = document.querySelector("[data-lib-sort]");
  const TYPES = [...typesRow.querySelectorAll("[data-type]")].map((b) => b.dataset.type);
  const readType = () => { const v = new URLSearchParams(location.search).get("type"); return TYPES.includes(v) ? v : null; };
  let chosenType = readType();
  const typeNow = () => chosenType || "all";
  // the first page: nothing chosen yet
  const atHome = () => !isNarrowed(query) && !chosenType && query.sort === "shelf";
  // one shelf was chosen, and nothing pulls works off it
  const oneShelf = () => (query.facets.shelf?.length === 1 ? query.facets.shelf[0] : null);
  const heads = [...document.querySelectorAll(".lib-room")];
  // a room was chosen and nothing else
  const onlyRoom = () => query.facets.room?.length === 1 && !isNarrowed({ ...query, facets: { ...query.facets, room: [] } });
  const textIn = (el, sel) => el?.querySelector(sel)?.textContent || "";
  const label = (key, v) => key === "shelf" ? textIn(byId[v], ".lib-shelf-t") : textIn(rail.querySelector(`[data-f="${key}:${v}"]`), ".l") || v;
  // an older address's author filter: the search finds authors
  const read = () => {
    const params = new URLSearchParams(location.search), by = params.get("author");
    const q = parseQuery(params, spec);
    return by && !q.q ? { ...q, q: by.split(",")[0].split("-").slice(0, -1).join(" ") } : q;
  };
  let query = read();

  let rank = null; // with words typed, the search's own order (title before tags before text); null without
  let moved = false; // works stand somewhere else than on their own shelf
  function lay(on, list) {
    flat.append(...list.map((r) => r.el));
    moved = true;
    flat.hidden = false;
    for (const s of [...shelves, ...heads]) s.hidden = true;
  }
  function place(on) {
    if (atHome()) return lay(on, [...on].sort(compareBy(spec.sorts.find((s) => s.key === "start").by, "asc")));
    if (query.sort === "shelf" && rank) return lay(on, [...on].sort((a, b) => rank.get(a) - rank.get(b)));
    if (query.sort === "shelf") {
      if (moved) { for (const r of rows) r.home.append(r.el); moved = false; } // rows are in page order
      flat.hidden = true;
      // a chosen shelf is shown whole: its own works, then those filed elsewhere that stand on it too
      const one = oneShelf(), guests = one ? [...on].filter((r) => r.home !== byId[one].querySelector(".lib-list")) : [];
      if (guests.length) { byId[one].querySelector(".lib-list").append(...guests.map((r) => r.el)); moved = true; }
      const few = onlyRoom() ? (phone.matches ? 4 : PREVIEW_ROOM) : !isNarrowed(query) ? PREVIEW : 0;
      for (const s of shelves) {
        s.hidden = !s.querySelector(".lib-entry:not([hidden])");
        // a narrowed shelf says how many of its works are shown
        const head = s.querySelector(".sh .t"), all = s.dataset.shelf === one ? rows.filter((r) => r.shelves.includes(one)).length : s.querySelectorAll(".lib-entry").length, shown = s.querySelectorAll(".lib-entry:not([hidden])").length;
        let note = s.querySelector(".sh .lib-shown");
        if (!note) { note = Object.assign(document.createElement("span"), { className: "t lib-shown" }); head.after(note); }
        note.textContent = t("{shown} of {all} shown", { shown, all });
        if (shown === all) note.textContent = t("{all} works", { all });
        note.hidden = shown === all && !guests.length; head.hidden = !note.hidden;
        const list = [...s.querySelectorAll(".lib-entry:not([hidden])")];
        list.forEach((el, i) => el.classList.toggle("lib-cut", few > 0 && i >= few && !el.classList.contains("open")));
        let more = s.querySelector("[data-lib-all]");
        if (few && all > Math.min(few, list.length)) {
          if (!more) { more = Object.assign(document.createElement("button"), { type: "button", className: "lib-all" }); more.dataset.libAll = s.dataset.shelf; s.append(more); }
          more.textContent = t("All {n} on this shelf", { n: rows.filter((r) => r.shelves.includes(s.dataset.shelf)).length });
          more.hidden = false;
        } else if (more) more.hidden = true;
      }
      // inside one room its name already stands at the top
      for (const h of heads) h.hidden = !!roomNow() || !shelves.some((s) => !s.hidden && s.dataset.room === h.dataset.room);
      return;
    }
    lay(on, [...on].sort(compareBy(spec.sorts.find((s) => s.key === query.sort).by, query.dir)));
  }
  // the room the reader stands in: chosen, or the room of the one chosen shelf
  const roomNow = () => (query.facets.room?.length === 1 ? query.facets.room[0] : oneShelf() ? byId[oneShelf()].dataset.room : null);
  function chip(text, n, on, data) {
    const b = Object.assign(document.createElement("button"), { type: "button" });
    b.dataset.near = data;
    b.setAttribute("aria-pressed", String(on));
    b.append(Object.assign(document.createElement("span"), { className: "l", textContent: text }), Object.assign(document.createElement("span"), { className: "n", textContent: String(n) }));
    return b;
  }
  // where the reader is: the way back, the name of the place, and the shelves of the room as neighbours
  function signpost(home, counts) {
    document.documentElement.classList.toggle("lib-in", !home);
    here.hidden = home; doorsRow.hidden = !home; pathsRow.hidden = !home;
    ten.hidden = !home; every.hidden = !home;
    if (home) return;
    const room = roomNow(), path = query.facets.path?.[0], start = query.facets.start?.length;
    const from = room ? doorsRow.querySelector(`[data-lib-door="${room}"]`) : path ? pathsRow.querySelector(`[data-lib-path="${path}"]`) : null;
    const name = from ? textIn(from, ".l") : start ? textIn(ten, "h2") : "", line = from ? textIn(from, ".d") : start ? textIn(ten, "p") : "";
    const h = here.querySelector("[data-lib-here-t]"), q = here.querySelector("[data-lib-here-q]");
    h.textContent = name; h.hidden = !name; q.textContent = line; q.hidden = !line;
    near.hidden = !room;
    if (!room) return;
    const was = document.activeElement?.closest?.("[data-near]")?.dataset.near;
    near.replaceChildren(
      chip(t("All"), counts.room?.[room] ?? 0, !oneShelf(), "*"),
      ...shelves.filter((s) => s.dataset.room === room && (counts.shelf[s.dataset.shelf] || oneShelf() === s.dataset.shelf)).map((s) => chip(textIn(s, ".lib-shelf-t"), counts.shelf[s.dataset.shelf] ?? 0, oneShelf() === s.dataset.shelf, s.dataset.shelf)),
    );
    const now = near.querySelector('[aria-pressed="true"]');
    near.scrollLeft = Math.max(0, now.offsetLeft - near.offsetLeft - 40); // the chosen one is in sight on a phone
    if (was) near.querySelector(`[data-near="${was}"]`)?.focus({ preventScroll: true });
  }
  function render() {
    const hits = query.q ? finder.search(query.q) : null;
    rank = hits ? new Map(hits.map((h, i) => [h.item, i])) : null;
    const pool = hits ? new Set(rank.keys()) : null;
    const type = typeNow(), home = atHome();
    const all = pool ? rows.filter((r) => pool.has(r)) : rows;
    const base = type === "all" ? all : all.filter((r) => r.type === type);
    const q0 = { ...query, q: "" };
    // each tab counts what it would show with everything else as it is
    const across = matches(all, spec, q0);
    for (const b of typesRow.querySelectorAll("[data-type]")) {
      const k = b.dataset.type, n = k === "all" ? across.length : across.filter((r) => r.type === k).length;
      b.setAttribute("aria-pressed", String(!home && k === type));
      b.querySelector(".n").textContent = String(n);
      b.classList.toggle("none", !n && k !== type);
    }
    const on = new Set(home ? rows.filter((r) => r.start != null) : matches(base, spec, q0));
    // what a press would show: the rail leaves a path behind, and a shelf leaves its room (see the click below)
    const wide0 = { ...q0, facets: { ...q0.facets, path: [], start: [] } };
    const open0 = facetCounts(base, spec, { ...wide0, facets: { ...wide0.facets, room: [], shelf: [] } });
    const counts = { ...facetCounts(base, spec, wide0), shelf: open0.shelf, room: open0.room };
    for (const r of rows) r.el.hidden = !on.has(r);
    if (home || (isNarrowed(query) && !onlyRoom()) || query.sort !== "shelf") for (const r of rows) r.el.classList.remove("lib-cut");
    place(on);
    signpost(home, counts);
    atHomeLast = home;
    for (const b of rail.querySelectorAll("[data-f]")) {
      const [key, v] = b.dataset.f.split(":");
      const picked = (query.facets[key] || []).includes(v);
      b.setAttribute("aria-pressed", String(picked));
      const n = counts[key]?.[v] ?? 0;
      b.querySelector(".n").textContent = String(n);
      b.classList.toggle("none", !n && !picked);
    }
    for (const menu of picks) {
      const key = menu.dataset.libPick, chosen = query.facets[key] || [];
      for (const o of [...menu.options].slice(1)) {
        const n = counts[key]?.[o.value] ?? 0;
        o.textContent = `${label(key, o.value)} (${n})`;
        o.hidden = o.disabled = !n && !chosen.includes(o.value);
      }
      menu.value = chosen[0] ?? "";
      menu.classList.toggle("on", chosen.length > 0);
      menu.disabled = [...menu.options].slice(1).every((o) => o.disabled);
    }
    // a question and Start here have an order of their own
    const own = query.sort === "path" || query.sort === "start";
    sortBox.hidden = home || own || on.size < 2;
    if (!own) sortBox.value = query.sort === "year" ? `year:${query.dir}` : query.sort;
    // the filter button counts only what the filter holds; rooms, shelves and questions are named above the works
    const HELD = ["level", "era", "vibe", "rec"];
    const picked = HELD.reduce((a, k) => a + (query.facets[k]?.length || 0), 0);
    clearBtn.hidden = !picked;
    every.textContent = t("See all {n} works", { n: rows.length });
    count.hidden = home;
    count.textContent = on.size > 1 ? t("{all} works", { all: on.size }) : on.size ? t("{shown} of {all} shown", { shown: on.size, all: rows.length }) : t("Nothing matches. Clear a filter or try other words.");
    const hear = document.querySelector("[data-lib-hear]"), vibes = query.facets.vibe || [];
    hear.hidden = !vibes.length; hear.href = `https://klangy.orangecat.ch/${LOC}${vibes.length ? `?vibe=${vibes.join(",")}` : ""}`;
    const isStart = (query.facets.start || []).includes("ten");
    document.querySelector(".lib-results")?.classList.toggle("is-start", isStart || home);
    const chips = [];
    for (const key of HELD) for (const v of query.facets[key] || []) chips.push([key, v, label(key, v)]);
    if (query.facets.shelf?.length > 1) for (const v of query.facets.shelf) chips.push(["shelf", v, label("shelf", v)]);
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
    openBtn.querySelector(".n").textContent = picked ? String(picked) : "";
    showBtn.textContent = t("Show {n}", { n: on.size });
    if (box.value.trim() !== query.q) box.value = query.q;
  }
  let atHomeLast = true;
  // a choice is a step the back button can undo; typing replaces the step it is part of
  function commit(next, push, type = chosenType) {
    const params = writeQuery(new URLSearchParams(location.search), next, spec, query);
    if (type) params.set("type", type); else params.delete("type");
    params.delete("kind"); // an older address's kind filter: the tabs replaced it
    query = next; chosenType = type;
    const url = `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`;
    history[push ? "pushState" : "replaceState"](history.state, "", url);
    const was = atHomeLast;
    render();
    // walking in or out begins at the top of what is there now
    if (was !== atHomeLast) typesRow.scrollIntoView({ block: "start", behavior: "instant" });
  }
  // the filter looks across the library: a question is left behind, the room is kept
  function narrow(key, values) {
    const left = query.facets.path?.length || query.facets.start?.length;
    commit({ ...query, facets: { ...query.facets, path: [], start: [], [key]: values }, ...(left ? { sort: "shelf", dir: "asc" } : {}) }, true);
  }
  for (const menu of picks) menu.addEventListener("change", () => narrow(menu.dataset.libPick, menu.value ? [menu.value] : []), { signal });
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (b) {
      const [key, v] = b.dataset.f.split(":");
      narrow(key, toggleInSet(query.facets[key] || [], v));
    }
    if (e.target.closest("[data-lib-clear]")) commit({ ...query, facets: { ...query.facets, level: [], era: [], vibe: [], rec: [] } }, true);
    if (e.target.closest("[data-lib-show], [data-lib-close]")) sheet(false);
  }, { signal });
  typesRow.addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (b) commit(query, true, b.dataset.type);
  }, { signal });
  sortBox.addEventListener("change", () => {
    const [sort, dir = "asc"] = sortBox.value.split(":");
    commit({ ...query, sort, dir }, true);
  }, { signal });
  here.addEventListener("click", (e) => {
    if (e.target.closest("[data-lib-home]")) return commit(emptyQuery(spec), true, null);
    const b = e.target.closest("[data-near]");
    if (!b) return;
    const v = b.dataset.near, room = roomNow();
    commit({ ...query, facets: { ...query.facets, room: v === "*" ? [room] : [], shelf: v === "*" ? [] : [v] } }, true);
  }, { signal });
  every.addEventListener("click", () => commit(query, true, "all"), { signal });
  // a room or a question is a fresh beginning
  const begin = (key, v, sort) => commit({ ...emptyQuery(spec), facets: { ...emptyQuery(spec).facets, [key]: [v] }, sort, dir: "asc" }, true, null);
  doorsRow.addEventListener("click", (e) => {
    const a = e.target.closest("[data-lib-door]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    begin("room", a.dataset.libDoor, "shelf");
    here.querySelector("[data-lib-home]").focus({ preventScroll: true }); // the button that was pressed has gone
  }, { signal });
  pathsRow.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("libAny" in b.dataset) {
      // one work, at random, opened
      const r = rows[Math.floor(Math.random() * rows.length)];
      commit(emptyQuery(spec), true, "all");
      show(r.el);
      r.el.scrollIntoView({ block: "start", behavior: "instant" });
      return;
    }
    begin("path", b.dataset.libPath, "path");
    here.querySelector("[data-lib-home]").focus({ preventScroll: true });
  }, { signal });
  active.addEventListener("click", (e) => {
    const b = e.target.closest("[data-drop]");
    if (!b) return;
    const d = b.dataset.drop, i = d.indexOf(":"), key = d.slice(0, i), v = d.slice(i + 1);
    if (d === "*") commit({ ...query, q: "", facets: { ...query.facets, level: [], era: [], vibe: [], rec: [] } }, true);
    else if (key === "q") commit({ ...query, q: "" }, true);
    else commit({ ...query, facets: { ...query.facets, [key]: (query.facets[key] || []).filter((x) => x !== v) } }, true);
  }, { signal });
  const results = document.querySelector(".lib-results");
  results.addEventListener("click", (e) => {
    const all = e.target.closest("[data-lib-all]");
    if (all) { commit({ ...query, facets: { ...query.facets, room: [], shelf: [all.dataset.libAll] } }, true); typesRow.scrollIntoView({ block: "start", behavior: "instant" }); return; }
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
  // "/" goes to the search box, from anywhere on the page that is not already a field
  addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
    box.focus();
  }, { signal });
  let typing = 0;
  box.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => commit({ ...query, q: box.value.trim() }, false), 150);
  }, { signal });
  bar.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); commit({ ...query, q: box.value.trim() }, false); box.blur(); }, { signal });
  addEventListener("popstate", () => { query = read(); chosenType = readType(); render(); }, { signal });

  // works pass behind the bar only once it has stopped at the top: then it has a ground of its own
  const stick = () => bar.classList.toggle("stuck", bar.getBoundingClientRect().top < 72);
  addEventListener("scroll", stick, { signal, passive: true });
  stick();

  // the filter: a sheet from below on a phone, a panel under its button elsewhere
  function sheet(open) {
    const was = rail.classList.contains("open");
    rail.classList.toggle("open", open);
    scrim.hidden = !open;
    openBtn.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("lib-sheet-open", open);
    if (open) rail.querySelector("[data-lib-close]").focus({ preventScroll: true });
    else if (was) openBtn.focus({ preventScroll: true });
  }
  openBtn.addEventListener("click", () => sheet(!rail.classList.contains("open")), { signal });
  scrim.addEventListener("click", () => sheet(false), { signal });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && rail.classList.contains("open")) sheet(false); }, { signal });
  signal.addEventListener("abort", () => document.documentElement.classList.remove("lib-sheet-open", "lib-in"));
  phone.addEventListener("change", render, { signal });
  matchMedia("(min-width: 1000px)").addEventListener("change", () => sheet(false), { signal }); // the menus take over
  signal.addEventListener("abort", () => picks.forEach((menu) => menu.remove()));

  // a link to one entry (library.html#g09, or from the thesis) always shows it, whatever was filtered
  const reveal = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const card = el?.closest?.(".lib-entry");
    if (card) { card.classList.add("lib-linked"); show(card); } // an entry someone linked to is shown whole
    if (el && el.closest(".lib-results") && !el.getClientRects().length) { commit(emptyQuery(spec), false, "all"); el.scrollIntoView({ behavior: "instant" }); }
  };
  addEventListener("hashchange", reveal, { signal });
  document.addEventListener("click", (e) => { if (e.target.closest('a[href^="#"]')) requestAnimationFrame(reveal); }, { signal });

  document.documentElement.classList.add("lib-js");
  bar.hidden = false;
  for (const a of doorsRow.querySelectorAll("[data-lib-door]")) a.querySelector(".n").textContent = t("{all} works", { all: rows.filter((r) => r.room === a.dataset.libDoor).length });
  typesRow.hidden = false;
  render();
  reveal();
});
