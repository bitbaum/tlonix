// Interactive search and category filter for apps.html (Apps & switching).
onPage((signal) => {
  const grid = $("#apps-grid");
  if (!grid) return;

  const qEl = $("#apps-q");
  const tabs = $$("#apps-tabs [data-cat]");
  const cards = $$(".app-card", grid);
  const countEl = $("#apps-count");
  let cat = "all";
  let query = "";

  function update() {
    let shown = 0;
    for (const card of cards) {
      const catOk = cat === "all" || card.dataset.cat === cat;
      const hay = `${card.dataset.tags || ""} ${card.textContent || ""}`.toLowerCase();
      const qOk = !query || hay.includes(query);
      const vis = catOk && qOk;
      card.hidden = !vis;
      if (vis) shown++;
    }
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === cat)));
    if (countEl) countEl.textContent = t("{n} of {total} guides shown", { n: shown, total: cards.length });
  }

  tabs.forEach((b) => b.addEventListener("click", () => { cat = b.dataset.cat; update(); }, { signal }));
  if (qEl) qEl.addEventListener("input", () => { query = qEl.value.trim().toLowerCase(); update(); }, { signal });
  update();
});
