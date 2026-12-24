// The Worlds page: a stage for one World at a time, under the real sky. Drawing belongs to TlonixWorlds (worlds/adapter.js, the Worlds engine's seam);
// this file is only the player around it: choosing, the hour, the chrome that gets out of the way, and the phone.
onPage((signal) => {
  const stage = $(".wstage");
  if (!stage || typeof TlonixWorlds === "undefined") return;
  const skyEl = $(".sky", stage), bar = $(".wbar", stage), intro = $(".wintro", stage), tag = $(".wtag", stage), say = $("#wsay");
  const buttons = $$(".wbtn[data-world]", stage), ids = buttons.map((b) => b.dataset.world);
  const root = document.documentElement, wide = () => innerWidth >= 900;

  // two players on two canvases, so one World can fade (and slide) into the next
  const cvs = $$(".world-land", stage), players = cvs.map((c) => TlonixWorlds.mount(c, { dprMax: innerWidth < 600 ? 1.25 : 1.5 }));
  let front = 0, current = null, st = null;

  // the long list in the sheet (phone), built from the same buttons
  $(".wlist", stage).innerHTML = buttons.map((b) => `<li><button type="button" class="wrow" data-world="${b.dataset.world}"><b>${esc($(".wname", b).textContent)}</b><span>${esc($(".wd", b).textContent)}</span></button></li>`).join("");

  // today's World, by the engine's own rule (the desktop's too)
  let today = null, touched = false;
  const askedFor = location.hash.startsWith("#w-"); // a link to one World: that one, not today's
  for (const ev of ["pointerdown", "keydown"]) stage.addEventListener(ev, () => { touched = true; }, { capture: true, signal });
  // what a screen reader hears for a World: its name, whether it is today's, and its line
  const sayOf = (b, isToday) => {
    const name = $(".wname", b).textContent, line = $(".wd", b).textContent;
    return isToday ? t("{name}, today's World. {line}", { name, line }) : `${name}. ${line}`;
  };
  todaysWorld().then((w) => {
    if (signal.aborted || !w) return;
    today = w.id;
    buttons.forEach((b) => b.classList.toggle("today", b.dataset.world === today));
    // the first World shown waited for nobody; if the visitor has not moved yet, today's takes its place
    if (current && current !== today && !touched && !askedFor) show(today);
    else if (current === today) { $(".wtoday", intro).hidden = false; const b = [...buttons].find((x) => x.dataset.world === today); if (b) say.textContent = sayOf(b, true); placeWords(); }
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
    buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $$(".wrow", stage).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.world === key)));
    const name = $(".wname", b).textContent, line = $(".wd", b).textContent;
    $(".wbar-name", bar).textContent = name;
    tag.textContent = name;
    $(".wcap-line", intro).textContent = line;
    $(".wtoday", intro).hidden = key !== today;
    say.textContent = sayOf(b, key === today);
    stage.dataset.world = key;
    history.replaceState(history.state, "", `${location.pathname}${location.search}#w-${key}`); // the whole address, or a translated page's <base> makes it the home page's; no element carries this id, so the page never jumps to it
    placeWords();
    wake();
  }
  const step = (d) => show(ids[(ids.indexOf(current) + d + ids.length) % ids.length], d);

  stage.addEventListener("click", (e) => {
    const b = e.target.closest("[data-world]");
    if (b) { const d = ids.indexOf(b.dataset.world) - ids.indexOf(current); show(b.dataset.world, Math.sign(d)); }
  });
  $(".wprev", bar).addEventListener("click", () => step(-1));
  $(".wnext", bar).addEventListener("click", () => step(1));

  // ------------------------------------------------------------------ chrome like a film player: it fades when you only watch
  let idleT = 0, bare = false;
  const inView = () => { const r = stage.getBoundingClientRect(); return r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5; };
  function setIdle(on) {
    stage.classList.toggle("idle", on);
    root.classList.toggle("stage-idle", on && inView());
  }
  function wake() {
    if (bare) return;
    setIdle(false);
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (bar.contains(document.activeElement) || bar.classList.contains("open") || !inView()) return wake();
      setIdle(true);
    }, 3000);
  }
  function setBare(on) {
    bare = on;
    stage.classList.toggle("bare", on);
    root.classList.toggle("stage-idle", on);
    const eye = $(".weye", bar);
    eye.setAttribute("aria-pressed", String(on));
    eye.setAttribute("aria-label", on ? t("Show the controls (H)") : t("Hide the controls (H)"));
    say.textContent = on ? t("Controls hidden. Press H to show them.") : t("Controls shown.");
    if (!on) wake(); else { clearTimeout(idleT); setIdle(true); }
  }
  for (const ev of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(ev, () => { if (!bare) wake(); }, { passive: true, signal });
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
    else if (e.key === "Escape" && bar.classList.contains("open")) sheet(false);
  }, { signal });

  // ------------------------------------------------------------------ the phone: swipe between Worlds, tap for the chrome, a sheet for the rest
  const grip = $(".wgrip", bar);
  function sheet(on) { bar.classList.toggle("open", on); grip.setAttribute("aria-expanded", String(on)); if (on) wake(); }
  grip.addEventListener("click", () => sheet(!bar.classList.contains("open")));
  let gy = null;
  grip.addEventListener("pointerdown", (e) => { gy = e.clientY; });
  addEventListener("pointerup", (e) => { if (gy == null) return; const d = e.clientY - gy; gy = null; if (Math.abs(d) > 30) sheet(d < 0); }, { signal });
  let sx = null, sy = 0, s0 = 0;
  stage.addEventListener("pointerdown", (e) => { if (!e.target.closest(".wbar, a, button, input")) { sx = e.clientX; sy = e.clientY; s0 = performance.now(); } });
  stage.addEventListener("pointerup", (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    else if (e.pointerType !== "mouse" && Math.hypot(dx, dy) < 10 && performance.now() - s0 < 400) {
      if (bar.classList.contains("open")) sheet(false);
      else if (stage.classList.contains("idle")) wake(); else { clearTimeout(idleT); setIdle(true); }
    }
  });

  // ------------------------------------------------------------------ the music pill sits in its own slot in the bar, never on top of it
  const slot = $(".wpill-slot", bar), pill = $(".mpill");
  if (pill) { slot.append(pill); signal.addEventListener("abort", () => document.body.append(pill)); }

  // ------------------------------------------------------------------ the headline greets once, then leaves the World to itself
  const told = setTimeout(() => stage.classList.add("told"), 6000);
  signal.addEventListener("abort", () => { clearTimeout(told); clearTimeout(idleT); root.classList.remove("stage-idle"); delete root.dataset.world; });

  // ------------------------------------------------------------------ the sky drives everything
  const onState = (detail) => {
    st = { ...detail, moonCv: $(".sky-moon canvas", skyEl) };
    if (!current) {
      const fromHash = buttons.find((b) => `#w-${b.dataset.world}` === location.hash);
      show(fromHash ? fromHash.dataset.world : today || ids[0]);
    } else players[front].state(st);
    players[front].frame(performance.now() / 1000);
    placeWords();
  };
  skyEl.addEventListener("sky:state", (e) => onState(e.detail), { signal });
  if (skyEl.skyState) onState(skyEl.skyState); // the sky may have spoken before this script ran
  addEventListener("hashchange", () => { const b = buttons.find((x) => `#w-${x.dataset.world}` === location.hash); if (b) show(b.dataset.world); }, { signal });
  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { players.forEach((p) => p.resize()); players[front].frame(performance.now() / 1000); placeWords(); }, 200); }, { signal });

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
