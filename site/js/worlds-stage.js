// The Worlds page: a gallery of them all, and a stage for the one that was chosen (worlds.html#w-lake), under the real sky. Drawing belongs to TlonixWorlds (worlds/adapter.js, the Worlds engine's seam);
// this file is only the player around it: choosing, the hour, the chrome that gets out of the way, and the phone.
onPage((signal) => {
  const stage = $(".wstage");
  if (!stage || typeof TlonixWorlds === "undefined") return;
  const skyEl = $(".sky", stage), bar = $(".wbar", stage), intro = $(".wintro", stage), tag = $(".wtag", stage), say = $("#wsay"), more = $(".wmore", intro);
  const gallery = $(".wgallery"), buttons = $$(".wcard[data-world]", gallery), ids = buttons.map((b) => b.dataset.world);
  const root = document.documentElement, wide = () => innerWidth >= 900;

  // two players on two canvases, so one World can fade (and slide) into the next
  const cvs = $$(".world-land", stage), players = cvs.map((c) => TlonixWorlds.mount(c, { dprMax: innerWidth < 600 ? 1.25 : 1.5 }));
  let front = 0, current = null, st = null;

  // today's World, by the engine's own rule (the desktop's too)
  let today = null;
  // what a screen reader hears for a World: its name, whether it is today's, and its line
  const sayOf = (b, isToday) => {
    const name = $(".wname", b).textContent, line = $(".wline", b).textContent;
    return isToday ? t("{name}, today's World. {line}", { name, line }) : `${name}. ${line}`;
  };
  todaysWorld().then((w) => {
    if (signal.aborted || !w) return;
    today = w.id;
    buttons.forEach((b) => { $(".wcard-today", b).hidden = b.dataset.world !== today; });
    if (current === today) { $(".wtoday", intro).hidden = false; placeWords(); }
  }).catch(() => {});

  // ------------------------------------------------------------------ words go where the World is calm, and never on the Moon
  function placeWords() {
    const r = stage.getBoundingClientRect(), box = intro.getBoundingClientRect(), m = st?.moonAt;
    const moon = m ? { x: m.x - (st.bleed || 0), y: m.y - (st.bleed || 0), r: m.r + 24 } : null;
    const hits = ([fx, fy]) => moon && moon.x + moon.r > fx * r.width && moon.x - moon.r < fx * r.width + box.width && moon.y + moon.r > fy * r.height && moon.y - moon.r < fy * r.height + box.height;
    const spots = players[front].safe(), spot = spots.find((s) => !hits(s)) || spots[0];
    // and never under the bar at the foot of the stage: a long caption on a short screen is lifted clear of it
    const foot = (bar ? bar.getBoundingClientRect().top - r.top : r.height) - 12;
    // and never under the site's header at the top
    const head = Math.max(0, ($(".top")?.getBoundingClientRect().bottom ?? 0) - r.top + 8);
    intro.style.left = `${spot[0] * 100}%`; intro.style.top = `${Math.max(head, Math.min(spot[1] * r.height, foot - box.height))}px`;
  }

  function show(key, dir = 0) {
    if (!ids.includes(key) || key === current) return;
    const b = buttons.find((x) => x.dataset.world === key);
    if (current) {
      const old = cvs[front];
      old.classList.remove("on"); old.dataset.dir = String(-dir);
      front ^= 1;
    }
    current = key;
    document.documentElement.dataset.world = key; // the music listens (music.js)
    document.dispatchEvent(new CustomEvent("tlonix:world", { detail: key }));
    const cv = cvs[front];
    cv.dataset.dir = String(dir);
    players[front].set(key);
    if (st) players[front].state(st);
    players[front].frame(performance.now() / 1000);
    requestAnimationFrame(() => { cv.classList.add("on"); cv.dataset.dir = "0"; });
    const name = $(".wname", b).textContent;
    $(".wbar-name", bar).textContent = name;
    tag.textContent = name;
    $(".wintro-name", intro).textContent = name;
    $(".wintro-line", intro).textContent = $(".wline", b).textContent;
    more.open = false;
    $(".wintro-haiku", intro).replaceChildren(...[...$(".wh", b).childNodes].map((n) => n.cloneNode())); // three lines, broken where the page breaks them
    $(".wsee", intro).textContent = $(".wd", b).textContent; // for whoever hears the page instead of seeing it
    nobody(8);
    $(".wtoday", intro).hidden = key !== today;
    say.textContent = sayOf(b, key === today);
    stage.dataset.world = key;
    history.replaceState(history.state, "", `${location.pathname}${location.search}#w-${key}`); // the whole address, or a translated page's <base> makes it the home page's; its picture, which carries this id, is hidden by then, so the page does not jump
    placeWords();
    wake();
  }
  // ------------------------------------------------------------------ who passes by: a fox, a cat, birds, a plane (worlds/lib/visitors.js)
  // The first comes within half a minute, the next ones minutes apart. ?visit=fox asks for one by name.
  const paper = $(".wvisit", stage), asked = new URLSearchParams(location.search).get("visit");
  let visitT = 0, crossing = 0;
  function nobody(soonest = 60) { // whoever is here leaves; the next one comes in its own time
    cancelAnimationFrame(crossing); clearTimeout(visitT); paper.hidden = true;
    if (!reduceMotion && !signal.aborted) visitT = setTimeout(come, (asked ? 1.5 : soonest * (1 + 1.6 * Math.random())) * 1000);
  }
  async function come() {
    const key = current, V = await TlonixWorlds.visitors, world = await TlonixWorlds.entry(key);
    if (signal.aborted || key !== current) return;
    const w = stage.clientWidth, h = stage.clientHeight, c = world?.composition?.[h > w ? "portrait" : "landscape"];
    const light = () => ({ sunElev: st?.sunAlt ?? 0, calm: !["rain", "snow", "fog"].includes(st?.weather) });
    const who = world?.visitors?.find((v) => v.kind === asked) ?? V.whoComes(world?.visitors, light(), Math.random);
    if (!who || !c || !inView() || document.hidden) return nobody();
    const view = { w, h, fov: c.fov, horizon: c.horizon }, v = V.visit(who, view, Math.random), dpr = Math.min(2, devicePixelRatio || 1), ctx = paper.getContext("2d");
    paper.width = v.w * dpr; paper.height = v.h * dpr; paper.style.width = `${v.w}px`; paper.style.height = `${v.h}px`; paper.dataset.who = v.kind;
    let from = 0;
    const move = (now) => {
      from ||= now;
      const t = (now - from) / 1000;
      if (t > v.seconds) return nobody();
      const at = V.placeOf(v, t, view);
      paper.style.transform = `translate(${at.x}px, ${at.y}px)`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); V.drawVisit(ctx, v, t, light()); paper.hidden = false;
      crossing = requestAnimationFrame(move);
    };
    crossing = requestAnimationFrame(move);
  }
  signal.addEventListener("abort", () => { clearTimeout(visitT); cancelAnimationFrame(crossing); });

  const step = (d) => show(ids[(ids.indexOf(current) + d + ids.length) % ids.length], d);

  more.addEventListener("toggle", () => { placeWords(); wake(); });

  // ------------------------------------------------------------------ in from the gallery, and back to it: the address says which
  const chosen = () => { const b = buttons.find((x) => `#w-${x.dataset.world}` === location.hash); return b ? b.dataset.world : null; };
  const go = (hash) => { location.href = `${location.pathname}${location.search}${hash}`; }; // the whole address, for the same reason as above
  let told = 0;
  function route() {
    const key = chosen(), was = root.classList.contains("in-world"), last = current;
    root.classList.toggle("in-world", !!key);
    if (!key) {
      if (!was) return;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      clearTimeout(idleT); setBare(false); clearTimeout(idleT); setIdle(false);
      delete root.dataset.world;
      buttons.find((b) => b.dataset.world === last)?.focus({ preventScroll: false });
      return;
    }
    if (was) { show(key); return; }
    scrollTo({ top: 0, behavior: "instant" });
    dispatchEvent(new Event("resize")); // the sky and the land were not on the page until now
    if (key === current) root.dataset.world = key;
    show(key);
    wake();
  }
  gallery.addEventListener("click", (e) => {
    const card = e.target.closest(".wcard");
    if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); e.stopPropagation();
    go(`#w-${card.dataset.world}`);
  });
  $(".wall", bar).addEventListener("click", (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); go("#worlds"); });
  $(".wprev", bar).addEventListener("click", () => step(-1));
  $(".wnext", bar).addEventListener("click", () => step(1));

  // ------------------------------------------------------------------ chrome like a film player: it fades when you only watch
  let idleT = 0, bare = false;
  const inView = () => { if (!root.classList.contains("in-world")) return false; const r = stage.getBoundingClientRect(); return r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5; };
  // The words (a World's name and what it is) come back with the controls whenever you move, and leave 6 s after you stop.
  // On a touch screen nothing moves by itself, so nothing leaves by itself: a tap on the picture clears it, a tap brings it back.
  const touch = matchMedia("(hover: none)").matches;
  function setIdle(on, words = on) {
    stage.classList.toggle("idle", on);
    stage.classList.toggle("told", words);
    root.classList.toggle("stage-idle", on && inView());
  }
  function wake() {
    if (bare) return;
    setIdle(false);
    clearTimeout(idleT); clearTimeout(told);
    if (touch) return;
    idleT = setTimeout(() => {
      if (more.open || bar.querySelector(":focus-visible") || !inView()) return wake(); // whoever opened the haiku is reading
      setIdle(true, stage.classList.contains("told"));
    }, 3000);
    told = setTimeout(() => { if (!more.open) stage.classList.add("told"); }, 6000);
  }
  function setBare(on) {
    bare = on;
    stage.classList.toggle("bare", on);
    root.classList.toggle("stage-idle", on);
    const eye = $(".weye", bar);
    eye.setAttribute("aria-pressed", String(on));
    eye.setAttribute("aria-label", on ? t("Show the controls (H)") : t("Hide the controls (H)"));
    if (root.classList.contains("in-world")) say.textContent = on ? t("Controls hidden. Press H to show them.") : t("Controls shown.");
    if (!on) wake(); else { clearTimeout(idleT); clearTimeout(told); setIdle(true); }
  }
  // A finger's pointerdown must not wake the stage: the tap that follows it would then always find it awake, and could only clear it.
  for (const ev of touch ? ["keydown"] : ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(ev, () => { if (!bare) wake(); }, { passive: true, signal });
  addEventListener("scroll", () => { if (!inView()) { root.classList.remove("stage-idle"); } }, { passive: true, signal });
  stage.addEventListener("focusin", () => { if (bare && bar.contains(document.activeElement) && !document.activeElement.matches(".weye")) setBare(false); wake(); });
  $(".weye", bar).addEventListener("click", () => setBare(!bare));

  const fullOk = document.fullscreenEnabled;
  const full = $(".wfull", bar);
  full.hidden = !fullOk;
  full.addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.())?.catch?.(() => {}));

  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target.closest?.("input, select, textarea, [contenteditable]") || !inView()) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "h" || e.key === "H") setBare(!bare);
    else if ((e.key === "f" || e.key === "F") && fullOk) full.click();
    else if (e.key === "Escape" && !document.fullscreenElement) go("#worlds");
  }, { signal });

  // ------------------------------------------------------------------ the phone: swipe between Worlds, tap for the controls
  let sx = null, sy = 0, s0 = 0;
  stage.addEventListener("pointerdown", (e) => { if (!e.target.closest(".wbar, a, button, input") && !e.target.closest(".wmore")) { sx = e.clientX; sy = e.clientY; s0 = performance.now(); } });
  stage.addEventListener("pointerup", (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { step(dx < 0 ? 1 : -1); if (!bare) wake(); } // the World you swiped to says its name
    else if (e.pointerType !== "mouse" && Math.hypot(dx, dy) < 10 && performance.now() - s0 < 400) {
      if (bare) setBare(false); // hidden with the eye: a tap is the only way back on a phone
      else if (stage.classList.contains("idle")) wake(); else { clearTimeout(idleT); clearTimeout(told); setIdle(true); }
    }
  });

  // ------------------------------------------------------------------ the music pill sits in its own slot in the bar, never on top of it
  const slot = $(".wpill-slot", bar), pill = $(".mpill");
  if (pill) { slot.append(pill); signal.addEventListener("abort", () => document.body.append(pill)); }

  // ------------------------------------------------------------------ the headline greets once, then leaves the World to itself
  signal.addEventListener("abort", () => { clearTimeout(told); clearTimeout(idleT); root.classList.remove("stage-idle", "in-world"); delete root.dataset.world; });

  // ------------------------------------------------------------------ the sky drives everything
  const onState = (detail) => {
    st = { ...detail, moonCv: $(".sky-moon canvas", skyEl) };
    if (!current) { const key = chosen(); if (!key) return; show(key); } else players[front].state(st);
    players[front].frame(performance.now() / 1000);
    placeWords();
  };
  skyEl.addEventListener("sky:state", (e) => onState(e.detail), { signal });
  if (skyEl.skyState) onState(skyEl.skyState); // the sky may have spoken before this script ran
  addEventListener("hashchange", route, { signal });
  route();
  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (current && !paper.hidden) nobody(); players.forEach((p) => p.resize()); players[front].frame(performance.now() / 1000); placeWords(); }, 200); }, { signal });

  if (reduceMotion) return;
  let on = true, raf = 0, last = 0;
  const loop = (now) => {
    if (!on || signal.aborted) return;
    raf = requestAnimationFrame(loop);
    if (now - last < (innerWidth < 600 ? 100 : 80)) return; // ten to twelve frames a second is enough for water and dust
    last = now; players[front].frame(now / 1000);
  };
  const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) raf = requestAnimationFrame(loop); });
  io.observe(stage);
  signal.addEventListener("abort", () => { io.disconnect(); cancelAnimationFrame(raf); players.forEach((p) => p.stop()); });
});
