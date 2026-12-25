// The site keeps the visitor's hour, like the desktop keeps the sun: dawn, day, dusk or night,
// from the real sun over the place guessed from the time zone. ?at=<ISO time> overrides it.
// Runs in <head>, before the first paint, so the page never flashes the wrong light.
(function theme() {
  const root = document.documentElement;
  const GROUND = { dawn: "#07080f", day: "#eef2f7", dusk: "#09070e", night: "#040405" };
  function apply() {
    const m = siteMoment(), p = phaseAt(m.date, guessPlace());
    root.dataset.phase = p.phase;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[p.phase]);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", p.phase === "day" ? "light" : "dark");
    return m.fixed;
  }
  const fixed = apply();
  // a page left open turns with the day; checked every five minutes, which is plenty for twilight
  if (!fixed) setInterval(apply, 300000);
  addEventListener("tlonix:place", apply); // another place, another light
})();

// A canvas can die at any moment: a phone short of memory, or a graphics driver that restarts, takes its
// context away, and the browser then paints that canvas opaque white with a small sad face, over whatever
// stands behind it (seen on a phone on 2026-12-24, the whole first screen). So a dead canvas is not shown:
// every canvas of every page, whoever draws it, is hidden the moment it is lost and comes back with its
// context. These events do not bubble, so they are caught on the way down. The pictures drawn once are gone
// when a context returns: "tlonix:redraw" asks whoever draws to draw again.
// scripts/lost-canvas.mjs crashes the graphics process under real pages and looks.
(function lostCanvases() {
  let timer = 0;
  const redraw = () => { clearTimeout(timer); timer = setTimeout(() => document.dispatchEvent(new Event("tlonix:redraw")), 200); };
  const lost = (e) => { if (e.target instanceof HTMLCanvasElement) e.target.dataset.lost = ""; };
  const back = (e) => { if (e.target instanceof HTMLCanvasElement) { delete e.target.dataset.lost; redraw(); } };
  for (const type of ["webglcontextlost", "webglcontextcreationerror", "contextlost"]) document.addEventListener(type, lost, true);
  for (const type of ["webglcontextrestored", "contextrestored"]) document.addEventListener(type, back, true);
})();
