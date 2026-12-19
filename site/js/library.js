// The library's filters: a shelf, a level, or both. Without this script the page is the plain list, all 120 entries.
onPage((signal) => {
  const box = document.querySelector("[data-lib-filters]");
  if (!box) return;
  box.hidden = false;
  const shelves = [...document.querySelectorAll(".lib-shelf")];
  const count = box.querySelector(".lib-count");
  const want = { shelf: "", level: "" };
  function apply() {
    let shown = 0;
    for (const s of shelves) {
      const shelfOn = !want.shelf || s.dataset.shelf === want.shelf;
      let any = 0;
      for (const e of s.querySelectorAll(".lib-entry")) {
        const on = shelfOn && (!want.level || e.dataset.level === want.level);
        e.hidden = !on;
        any += on;
      }
      s.hidden = !any;
      shown += any;
    }
    count.textContent = !(want.shelf || want.level) ? "" : shown ? t("{shown} of {all} shown", { shown, all: 120 }) : t("Nothing on this shelf at this level: try another level.");
    box.querySelectorAll("[data-f-shelf]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fShelf === want.shelf)));
    box.querySelectorAll("[data-f-level]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fLevel === want.level)));
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.fShelf != null) want.shelf = b.dataset.fShelf;
    if (b.dataset.fLevel != null) want.level = b.dataset.fLevel;
    apply();
  }, { signal });
  // a link to one entry (library.html#g09, or from the thesis) always shows it, whatever was filtered
  const reveal = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.closest(".lib-entry, .lib-shelf")?.hidden) { want.shelf = ""; want.level = ""; apply(); el.scrollIntoView(); }
  };
  addEventListener("hashchange", reveal, { signal });
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a) requestAnimationFrame(reveal);
  }, { signal });
});
