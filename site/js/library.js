// The library's filters: shelves, levels, kinds, years, authors, whose shelf a work is also on, a search box and an order,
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
  const ERAS = [["-1949", 0, 1949], ["1950-1979", 1950, 1979], ["1980-1999", 1980, 1999], ["2000-2014", 2000, 2014], ["2015-2022", 2015, 2022], ["2023-", 2023, 9999]];
  const rows = [...document.querySelectorAll(".lib-entry")].map((el, i) => {
    const year = Number(el.dataset.year) || null;
    return {
      el, i, home: el.parentElement, year,
      shelves: el.dataset.shelves.split(" "),
      level: el.dataset.level,
      kind: el.dataset.kind,
      era: year == null ? null : ERAS.find(([, a, b]) => year >= a && year <= b)[0],
      rec: (el.dataset.rec || "").split(" ").filter(Boolean),
      author: (el.dataset.author || "").split(" ").filter(Boolean),
      start: el.dataset.start == null ? null : Number(el.dataset.start),
      title: el.querySelector("cite")?.textContent || "",
      id: el.id,
      meta: el.querySelector(".lib-meta")?.textContent || "",
      tags: (el.dataset.tags || "").replace(/-/g, " "),
      text: [...el.querySelectorAll("p:not(.lib-meta):not(.lib-read)")].map((p) => p.textContent).join(" "),
    };
  });
  const options = (key) => [...rail.querySelectorAll(`[data-f^="${key}:"]`)].map((b) => b.dataset.f.slice(key.length + 1));
  const spec = {
    facets: [
      { key: "shelf", kind: "many", options: options("shelf"), value: (r) => r.shelves },
      { key: "level", kind: "many", options: LEVELS, value: (r) => r.level },
      { key: "kind", kind: "many", options: options("kind"), value: (r) => r.kind },
      { key: "era", kind: "many", options: ERAS.map((e) => e[0]), value: (r) => r.era },
      { key: "rec", kind: "many", options: options("rec"), value: (r) => r.rec },
      { key: "author", kind: "many", options: options("author"), value: (r) => r.author },
    ],
    sorts: [
      { key: "shelf", by: [(r) => r.i] },
      // start here: the ten first, then the easiest, then the oldest
      { key: "start", by: [(r) => r.start, (r) => LEVELS.indexOf(r.level), (r) => r.year] },
      { key: "year", by: [(r) => r.year, (r) => r.i] },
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
  });

  const box = rail.querySelector("input[type=search]");
  const count = document.querySelector(".lib-count");
  const openBtn = document.querySelector("[data-lib-open]");
  const scrim = document.querySelector("[data-lib-scrim]");
  const showBtn = rail.querySelector("[data-lib-show]");
  const clearBtn = rail.querySelector("[data-lib-clear]");
  let query = parseQuery(new URLSearchParams(location.search), spec);

  function place(on) {
    if (query.sort === "shelf") {
      if (!flat.hidden) { for (const r of rows) r.home.append(r.el); flat.hidden = true; } // rows are in page order
      for (const s of shelves) s.hidden = !s.querySelector(".lib-entry:not([hidden])");
      return;
    }
    const order = [...on].sort(compareBy(spec.sorts.find((s) => s.key === query.sort).by, query.dir));
    flat.append(...order.map((r) => r.el));
    flat.hidden = false;
    for (const s of shelves) s.hidden = true;
  }
  function render() {
    const pool = query.q ? new Set(finder.search(query.q).map((h) => h.item)) : null;
    const base = pool ? rows.filter((r) => pool.has(r)) : rows;
    const q0 = { ...query, q: "" };
    const on = new Set(matches(base, spec, q0));
    const counts = facetCounts(base, spec, q0);
    for (const r of rows) r.el.hidden = !on.has(r);
    place(on);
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
    for (const b of rail.querySelectorAll("[data-sort]")) b.setAttribute("aria-pressed", String(b.dataset.sort === sortNow));
    const narrowed = isNarrowed(query);
    const picked = Object.values(query.facets).reduce((a, v) => a + v.length, 0) + (query.q ? 1 : 0);
    clearBtn.hidden = !narrowed && query.sort === "shelf";
    count.textContent = !narrowed ? t("{all} works", { all: rows.length }) : on.size ? t("{shown} of {all} shown", { shown: on.size, all: rows.length }) : t("Nothing matches. Clear a filter or try other words.");
    if (openBtn) openBtn.querySelector(".n").textContent = picked ? ` · ${picked}` : "";
    if (showBtn) showBtn.textContent = t("Show {n}", { n: on.size });
    if (box.value.trim() !== query.q) box.value = query.q;
  }
  // a choice is a step the back button can undo; typing replaces the step it is part of
  function commit(next, push) {
    const params = writeQuery(new URLSearchParams(location.search), next, spec, query);
    query = next;
    const url = `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`;
    history[push ? "pushState" : "replaceState"](history.state, "", url);
    render();
  }
  rail.addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (b) {
      const [key, v] = b.dataset.f.split(":");
      commit({ ...query, facets: { ...query.facets, [key]: [...toggleInSet(new Set(query.facets[key] || []), v)] } }, true);
    }
    const o = e.target.closest("[data-sort]");
    if (o) {
      const [sort, dir = "asc"] = o.dataset.sort.split(":");
      commit({ ...query, sort, dir }, true);
    }
    if (e.target.closest("[data-lib-clear]")) commit(emptyQuery(spec), true);
    if (e.target.closest("[data-lib-show], [data-lib-close]")) sheet(false);
  }, { signal });
  let typing = 0;
  box.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => commit({ ...query, q: box.value.trim() }, false), 150);
  }, { signal });
  rail.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); commit({ ...query, q: box.value.trim() }, false); sheet(false); }, { signal });
  addEventListener("popstate", () => { query = parseQuery(new URLSearchParams(location.search), spec); render(); }, { signal });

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
  scrim.addEventListener("click", () => sheet(false), { signal });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && rail.classList.contains("open")) sheet(false); }, { signal });
  wide.addEventListener("change", () => sheet(false), { signal });

  // a link to one entry (library.html#g09, or from the thesis) always shows it, whatever was filtered
  const reveal = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.closest(".lib-entry, .lib-shelf")?.hidden) { commit(emptyQuery(spec), false); el.scrollIntoView(); }
  };
  addEventListener("hashchange", reveal, { signal });
  document.addEventListener("click", (e) => { if (e.target.closest('a[href^="#"]')) requestAnimationFrame(reveal); }, { signal });

  document.documentElement.classList.add("lib-js");
  rail.hidden = false;
  if (openBtn) openBtn.hidden = false;
  render();
  reveal();
});
