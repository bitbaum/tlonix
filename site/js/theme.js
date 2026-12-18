// The site keeps the visitor's hour, like the desktop keeps the sun: dawn, day, dusk or night,
// from the real sun over the place guessed from the time zone. ?at=<ISO time> overrides it.
// Runs in <head>, before the first paint, so the page never flashes the wrong light.
(function theme() {
  const root = document.documentElement, place = guessPlace();
  const GROUND = { dawn: "#07080f", day: "#07111c", dusk: "#09070e", night: "#040405" };
  function apply() {
    const m = siteMoment(), p = phaseAt(m.date, place);
    root.dataset.phase = p.phase;
    root.style.setProperty("--sun-alt", p.sunAlt.toFixed(1));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[p.phase]);
    return m.fixed;
  }
  const fixed = apply();
  // a page left open turns with the day; checked every five minutes, which is plenty for twilight
  if (!fixed) setInterval(apply, 300000);
})();
