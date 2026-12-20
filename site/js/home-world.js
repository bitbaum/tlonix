// Today's World behind the home page hero, lit by the real sky above it.
// Uses the same Worlds engine (worlds/adapter.js) and daily rule (todaysWorld) as worlds.html and the desktop.
onPage((signal) => {
  const hero = $(".hero");
  const cv = hero && $(".world-land", hero);
  const skyEl = hero && $(".sky", hero);
  if (!cv || !skyEl || typeof TlonixWorlds === "undefined") return;

  const player = TlonixWorlds.mount(cv, { dprMax: innerWidth < 600 ? 1.1 : 1.35 });
  let ready = false, st = null;

  const paint = () => {
    if (!ready) return;
    if (st) player.state(st);
    player.frame(performance.now() / 1000);
  };

  todaysWorld().then((w) => {
    if (signal.aborted || !w) return;
    ready = true;
    document.documentElement.dataset.world = w.id;
    document.dispatchEvent(new CustomEvent("tlonix:world", { detail: w.id }));
    player.set(w.id);
    paint();
    requestAnimationFrame(() => cv.classList.add("on"));
  }).catch(() => {});

  const onState = (detail) => {
    const moon = $(".sky-moon", skyEl);
    st = { ...detail, moonCv: moon && $("canvas", moon) };
    paint();
  };
  skyEl.addEventListener("sky:state", (e) => onState(e.detail), { signal });
  if (skyEl.skyState) onState(skyEl.skyState);

  let rz;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { player.resize(); paint(); }, 200);
  }, { signal });

  signal.addEventListener("abort", () => {
    clearTimeout(rz);
    delete document.documentElement.dataset.world;
    player.stop();
  });

  if (reduceMotion) return;
  let visible = true, raf = 0, last = 0;
  const loop = (now) => {
    if (!visible || signal.aborted) return;
    raf = requestAnimationFrame(loop);
    if (!ready || now - last < (innerWidth < 600 ? 110 : 85)) return;
    last = now;
    player.frame(now / 1000);
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) raf = requestAnimationFrame(loop);
  });
  io.observe(hero);
  signal.addEventListener("abort", () => { io.disconnect(); cancelAnimationFrame(raf); });
});
