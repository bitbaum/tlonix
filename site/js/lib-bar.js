// The bar of the Library and the Frontier: the search always in reach, and the filter beside it. One piece for both
// pages, with one set of styles (.lib-bar in style.css): a change to it reaches both, and both are tested together.
//
// On a wide screen each group of the filter is a menu beside the search, made of the words the page already has. On a
// phone and a tablet the same groups stand in a sheet behind one button.
//
//   const filter = window.libBar({ signal, bar, scrim, choose });
//   filter.sync(counts, chosen, name)   after every change: counts[group][value], chosen[group] = [value], name(group, value)
//   filter.sheet(open)                  open or close the sheet
//
// choose(group, values) is called with what was picked in a menu: one value, or none.
window.libBar = ({ signal, bar, scrim, choose }) => {
  const openBtn = bar.querySelector(".lib-open"), rail = bar.querySelector(".lib-rail"), root = document.documentElement;
  const menus = [...rail.querySelectorAll(".lib-facet")].map((group) => {
    const title = group.querySelector(".lib-facet-t").textContent, options = [...group.querySelectorAll("[data-f]")].map((b) => b.dataset.f);
    const menu = document.createElement("select");
    menu.className = "lib-pick";
    menu.dataset.libPick = options[0].split(":")[0];
    menu.setAttribute("aria-label", title);
    menu.append(new Option(title, ""), ...options.map((f) => new Option("", f.slice(f.indexOf(":") + 1))));
    menu.addEventListener("change", () => choose(menu.dataset.libPick, menu.value ? [menu.value] : []), { signal });
    openBtn.before(menu);
    return menu;
  });
  function sync(counts, chosen, name) {
    for (const menu of menus) {
      const key = menu.dataset.libPick, now = chosen[key] || [], choices = [...menu.options].slice(1);
      for (const o of choices) {
        const n = counts[key]?.[o.value] ?? 0;
        o.textContent = `${name(key, o.value)} (${n})`;
        o.hidden = o.disabled = !n && !now.includes(o.value); // a choice that leads nowhere is not offered
      }
      menu.value = now[0] ?? "";
      menu.classList.toggle("on", now.length > 0);
      menu.disabled = choices.every((o) => o.disabled);
    }
  }
  function sheet(open) {
    const was = rail.classList.contains("open");
    rail.classList.toggle("open", open);
    scrim.hidden = !open;
    openBtn.setAttribute("aria-expanded", String(open));
    root.classList.toggle("lib-sheet-open", open);
    if (open) rail.querySelector(".lib-close").focus({ preventScroll: true });
    else if (was) openBtn.focus({ preventScroll: true });
  }
  openBtn.addEventListener("click", () => sheet(!rail.classList.contains("open")), { signal });
  scrim.addEventListener("click", () => sheet(false), { signal });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && rail.classList.contains("open")) sheet(false); }, { signal });
  matchMedia("(min-width: 1000px)").addEventListener("change", () => sheet(false), { signal }); // the menus take over
  // what is listed passes behind the bar only once it has stopped at the top: then it has a ground of its own
  const stick = () => bar.classList.toggle("stuck", bar.getBoundingClientRect().top < 72);
  addEventListener("scroll", stick, { signal, passive: true });
  stick();
  signal.addEventListener("abort", () => { menus.forEach((menu) => menu.remove()); root.classList.remove("lib-sheet-open"); });
  return { sync, sheet };
};
