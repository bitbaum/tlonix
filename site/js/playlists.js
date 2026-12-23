// The playlists of Klangy and what it offers: made by hand or from words, put in order by dragging, kept in
// this browser. js/music-page.js calls it with what it knows. What fits, what is close to what a person likes and which
// order is best is decided in @bitbaum/soundkit (taste, match); here it only gets a face.
window.TlonixLists = function playlistsPage({ signal, sk, cat, P, taste, rec, day, moment, SITE, byId, word, open, minutes, understood, repaint, icon }) {
  const on = (el, type, fn, o) => el.addEventListener(type, fn, { signal, ...o });
  const store = (() => { try { return localStorage; } catch { return null; } })();
  const kept = sk.playlistStore(store, "tlonix:sets"), match = rec.matcher;
  const setEl = $("#mset"), listEl = $("#mset-list"), nameEl = $("#mset-name"), sayEl = $("#mset-say"), scroller = $("#main");
  const tracksOf = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
  let set = null; // { name, ids, ask?, take?, wish?, relaxed?, kept? }
  let fitTake = 0, forTake = 0;
  const back = []; // what "Undo" returns to: the list as it was, and whether the kept lists changed with it

  // ---- why something is offered, in words
  const brief = (x) => { const s = x.title.replace(/\s*[("“].*$/, "") || x.title; return { title: s.length > 40 ? `${s.slice(0, 38).trimEnd()}…` : s }; };
  const because = (o) => o.because === "like" ? (P.queue().liked.includes(o.of.id) ? t("close to {title}, which you love", brief(o.of)) : t("close to {title}", brief(o.of))) : o.because === "again" ? t("you know and like it") : o.because === "fits" ? t("goes with {title}", brief(o.of)) : o.because === "moment" ? t("for this hour") : t("new to you");
  const verdicts = () => { const q = P.queue(); return { liked: q.liked, hidden: q.hidden }; };
  const adventure = () => { const v = Number(store?.getItem("tlonix:adventure") ?? NaN); return v >= 0 && v <= 1 ? v : 0.35; };

  // ---- the list on the table
  const seamOf = (x, n) => { const how = n && sk.transition(x, n); return how?.kind === "blend" ? t("they drift together, {s} seconds", { s: Math.round(how.seconds) }) : ""; };
  function paint() {
    setEl.hidden = !set;
    if (!set) return repaint();
    const list = tracksOf(set.ids);
    if (document.activeElement !== nameEl) nameEl.value = set.name || t("Your set");
    $("#mset-note").textContent = [t("{n} pieces, {min} minutes.", { n: list.length, min: minutes(list) }), understood(set)].filter(Boolean).join(" ");
    $("#mset-again").hidden = !set.ask;
    $("#mset-save").hidden = !!set.kept; $("#mset-delete").hidden = !set.kept;
    $("#mset-play").disabled = $("#mset-mix").disabled = !list.length;
    $("#mset-order").disabled = list.length < 3;
    $("#mset-empty").hidden = !!list.length;
    listEl.innerHTML = list.map((x, i) => {
      const seam = seamOf(x, list[i + 1]);
      return `<li class="mset-item" data-row="${esc(x.id)}"><button type="button" class="mset-grip" data-grip aria-label="${esc(t("Move {title}: drag, or press the up and down keys", x))}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9.5h8M8 14.5h8"/></svg></button><button type="button" class="mset-btn" data-setpick="${esc(x.id)}" data-mpick="${esc(x.id)}"><span class="mset-n" aria-hidden="true">${i + 1}</span><span class="mtrack-body"><strong class="mtrack-title">${esc(x.title)}</strong><span class="mtrack-meta">${esc(x.composer)} · ${(x.vibes || []).map((v) => esc(word(v))).join(", ")}</span></span></button><button type="button" class="mset-x" data-setdrop="${i}" aria-label="${esc(t("Take {title} out", x))}">×</button>${seam ? `<span class="mset-seam">${esc(seam)}</span>` : ""}</li>`;
    }).join("");
    paintFit();
    repaint();
  }
  function paintFit() {
    const list = tracksOf(set?.ids || []), box = $("#mset-fit");
    box.hidden = !list.length;
    if (!list.length) return;
    const offers = rec.offers({ taste: taste.all(), ...verdicts(), with: list, limit: 4, adventure: adventure(), day, take: fitTake });
    $("#mset-fit-list").innerHTML = offers.map(row).join("");
  }
  const row = (o) => `<li class="moffer"><button type="button" class="moffer-play" data-mpick="${esc(o.track.id)}" aria-label="${esc(t("Play {title}", o.track))}">${icon}</button><span class="mtrack-body"><strong class="mtrack-title">${esc(o.track.title)}</strong><span class="mtrack-meta">${esc(o.track.composer)} · ${esc(because(o))}</span></span><button type="button" class="mset-x" data-offer="${esc(o.track.id)}" aria-label="${esc(t("Add {title}", o.track))}">+</button></li>`;

  // ---- every change goes through here, so every change can be taken back
  function change(next, words, touch) {
    const was = set, played = set && P.list().length > 0 && set.ids.includes(P.track().id);
    set = next;
    let wrote = false;
    if (touch) { touch(); wrote = true; }
    else if (set?.kept) { kept.save({ id: set.kept, name: set.name, ids: set.ids, ask: set.ask?.trim() }); wrote = true; }
    back.push({ set: was, wrote });
    if (back.length > 50) back.shift();
    // a changed list that is playing goes on playing as it now is
    if (played && set && set.ids.join() !== was.ids.join()) P.setList(set.ids, false);
    paint(); paintKept();
    if (words) say(words, true);
  }
  function undo() {
    const b = back.pop();
    if (!b) return;
    const played = set && P.list().length > 0 && set.ids.includes(P.track().id);
    if (b.wrote) kept.undo();
    set = b.set;
    if (played && set) P.setList(set.ids, false);
    paint(); paintKept(); say(t("Taken back."));
  }
  let quiet = 0;
  function say(words, undoable) {
    clearTimeout(quiet);
    $("#mset-said").textContent = words; $("#mset-undo").hidden = !undoable; sayEl.hidden = false;
    quiet = setTimeout(() => { sayEl.hidden = true; }, 9000);
  }
  on($("#mset-undo"), "click", undo);
  on(document, "keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z" || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || $("#ma").dataset.now === "make" || !back.length) return;
    e.preventDefault(); undo();
  });

  function show(s, play) {
    open("listen");
    set = s; fitTake = 0;
    paint();
    if (play && s.ids.length) P.setList(s.ids);
    repaint();
  }
  const openKept = (id) => { const p = kept.get(id); if (p) show({ name: p.name, ids: p.ids.filter((i) => byId.has(i)), ask: p.ask, kept: p.id }, false); };
  const freshName = () => { const names = new Set(kept.all().map((p) => p.name)), base = t("My playlist"); let n = 1, name = base; while (names.has(name)) name = `${base} ${++n}`; return name; };
  function make(ids = []) {
    const name = freshName();
    let p;
    change(set, "", () => { p = kept.save({ name, ids }); });
    openKept(p.id);
    if (!ids.length) { nameEl.focus({ preventScroll: true }); nameEl.select(); } else say(t("Put into “{name}”.", { name }), true);
  }
  // put pieces into a kept list (or the one on the table), where they disturb least
  function put(ids, id) {
    const here = !id || set?.kept === id, name = here ? set.name : kept.get(id)?.name, now = here ? set.ids : kept.get(id)?.ids || [];
    const add = ids.filter((x) => !now.includes(x));
    if (!add.length) return say(t("It is already in “{name}”.", { name }));
    if (here) change({ ...set, ids: add.reduce((l, x) => { const at = sk.placeFor(tracksOf(l), byId.get(x), match.cost); return [...l.slice(0, at), x, ...l.slice(at)]; }, now) }, t("Put into “{name}”.", { name }));
    else change(set, t("Put into “{name}”.", { name }), () => kept.add(id, add));
  }
  function move(from, to) {
    if (from === to || to < 0 || to >= set.ids.length) return;
    const x = byId.get(set.ids[from]);
    change({ ...set, ids: sk.moveItem(set.ids, from, to) }, t("{title}: now {n} of {all}.", { ...brief(x), n: to + 1, all: set.ids.length }));
  }

  // ---- the head of the list
  on($("#mset-play"), "click", () => P.setList(set.ids));
  on($("#mset-close"), "click", () => { set = null; paint(); });
  on($("#mset-save"), "click", () => { const id = `${Date.now().toString(36)}k`; change({ ...set, name: set.name || t("Your set"), kept: id }, t("Saved in this browser.")); });
  on(nameEl, "change", () => { const name = nameEl.value.trim().slice(0, 80); if (!name) { nameEl.value = set.name; return; } if (name !== set.name) change({ ...set, name }); });
  on(nameEl, "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); nameEl.blur(); } else if (e.key === "Escape") { nameEl.value = set.name || ""; nameEl.blur(); } });
  const menu = $("#mset-more"), shut = () => { menu.open = false; };
  on(document, "pointerdown", (e) => { if (menu.open && !menu.contains(e.target)) shut(); if (!addEl.hidden && !addEl.contains(e.target)) addEl.hidden = true; });
  on(document, "keydown", (e) => { if (e.key !== "Escape") return; if (menu.open) { shut(); $("summary", menu).focus(); } if (!addEl.hidden) { addEl.hidden = true; addFrom?.focus(); } });
  on($("#mset-order"), "click", () => { shut(); const best = sk.bestOrder(tracksOf(set.ids), match.cost).map((x) => x.id); if (best.join() === set.ids.join()) say(t("This is already the best order it knows.")); else change({ ...set, ids: best }, t("In the order in which they follow each other best.")); });
  on($("#mset-copy"), "click", () => { shut(); const name = t("{name}, a copy", { name: set.name }), id = `${Date.now().toString(36)}c`; change({ ...set, name, kept: id }, t("A copy. The first one stays as it was.")); });
  on($("#mset-delete"), "click", () => { shut(); const id = set.kept, name = set.name; change(null, t("“{name}” is deleted.", { name }), () => kept.remove(id)); });
  on($("#mset-link"), "click", async (e) => {
    // the name of a set made from words may be private, so a link carries only the pieces
    const u = new URL("music.html", SITE);
    u.search = sk.setToParams({ name: "", ids: set.ids });
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(u.href); b.textContent = t("Copied"); } catch { b.textContent = t("Could not copy"); }
    setTimeout(() => { b.textContent = t("Copy link"); shut(); }, 1400);
  });
  on(listEl, "click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.setpick) { if (P.track().id === b.dataset.setpick && P.started()) P.toggle(); else { P.setList(set.ids, false); P.pick(b.dataset.setpick); } }
    else if (b.dataset.setdrop) { const i = Number(b.dataset.setdrop), x = byId.get(set.ids[i]); change({ ...set, ids: set.ids.filter((_, k) => k !== i) }, t("{title} is out.", brief(x))); }
  });
  on(listEl, "keydown", (e) => {
    const g = e.target.closest("[data-grip]"), by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!g || !by) return;
    e.preventDefault(); e.stopPropagation();
    const from = [...listEl.children].indexOf(g.closest("li")), to = from + by;
    move(from, to);
    $("[data-grip]", listEl.children[Math.max(0, Math.min(listEl.children.length - 1, to))])?.focus();
  });
  on($("#mset-fit-more"), "click", () => { fitTake++; paintFit(); });
  on($("#mset-fit-list"), "click", (e) => { const b = e.target.closest("[data-offer]"); if (b) put([b.dataset.offer]); });

  // ---- dragging: a row to its new place, or any piece onto a playlist. A mouse takes the whole row, a finger the grip,
  // so that a finger on the row still scrolls.
  let over = null;
  const target = (x, y) => { const el = document.elementFromPoint(x, y)?.closest("[data-kept], [data-newlist]"); if (over !== el) { over?.classList.remove("drop"); over = el; el?.classList.add("drop"); } return el; };
  const dropOn = (el, id) => { if (el.dataset.kept) put([id], el.dataset.kept); else make([id]); };
  function drag(e, li, id, own) {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY, top0 = scroller.scrollTop, items = own ? [...listEl.children] : [], from = items.indexOf(li);
    const boxes = items.map((el) => el.getBoundingClientRect()), h = own ? boxes[from].height : 0;
    let going = false, to = from, ghost = null, y = y0, x = x0, raf = 0;
    const ctl = new AbortController(), opt = { signal: ctl.signal };
    function place() {
      const dy = y - y0 + scroller.scrollTop - top0;
      if (own) {
        li.style.transform = `translateY(${dy}px)`;
        const mid = boxes[from].top + h / 2 + dy;
        to = boxes.filter((b, i) => i !== from && b.top + b.height / 2 < mid).length;
        items.forEach((el, i) => { if (i !== from) el.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ""; });
      } else ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
      target(x, y);
    }
    function edge() {
      const r = scroller.getBoundingClientRect(), up = r.top + 56 - y, down = y - (r.bottom - 56), by = up > 0 ? -up : down > 0 ? down : 0;
      if (own && by && !over) { scroller.scrollTop += Math.max(-14, Math.min(14, by / 3)); place(); }
      raf = requestAnimationFrame(edge);
    }
    function begin() {
      going = true;
      document.body.classList.add("dragging");
      if (own) { li.classList.add("drag"); listEl.classList.add("sorting"); }
      else { ghost = document.createElement("div"); ghost.className = "mghost"; ghost.textContent = byId.get(id).title; document.body.append(ghost); }
      raf = requestAnimationFrame(edge);
    }
    function end(commit) {
      ctl.abort(); cancelAnimationFrame(raf);
      if (!going) return;
      const el = over;
      over?.classList.remove("drop"); over = null;
      document.body.classList.remove("dragging"); ghost?.remove();
      listEl.classList.remove("sorting"); li.classList.remove("drag");
      items.forEach((i) => { i.style.transform = ""; });
      // the click that follows letting go is not a press on the row
      const no = (c) => { c.preventDefault(); c.stopPropagation(); };
      addEventListener("click", no, { capture: true, once: true }); setTimeout(() => removeEventListener("click", no, true), 60);
      if (!commit) return;
      if (el) dropOn(el, id); else if (own) move(from, to);
    }
    addEventListener("pointermove", (m) => { if (m.pointerId !== e.pointerId) return; x = m.clientX; y = m.clientY; if (!going && Math.hypot(x - x0, y - y0) > 5) begin(); if (going) { m.preventDefault(); place(); } }, { ...opt, passive: false });
    addEventListener("pointerup", (m) => { if (m.pointerId === e.pointerId) end(true); }, opt);
    addEventListener("pointercancel", (m) => { if (m.pointerId === e.pointerId) end(false); }, opt);
    addEventListener("blur", () => end(false), opt);
    addEventListener("keydown", (k) => { if (k.key === "Escape") { k.preventDefault(); k.stopPropagation(); end(false); } }, { ...opt, capture: true });
    signal.addEventListener("abort", () => end(false), opt);
  }
  on(listEl, "pointerdown", (e) => {
    const li = e.target.closest(".mset-item");
    if (!li || e.target.closest(".mset-x") || (e.pointerType !== "mouse" && !e.target.closest("[data-grip]"))) return;
    drag(e, li, li.dataset.row, true);
  });
  on($("#ma"), "pointerdown", (e) => {
    const li = e.pointerType === "mouse" && e.target.closest(".mtrack, .moffer");
    if (!li || e.target.closest("a, .mset-x")) return;
    drag(e, li, li.dataset.row || $("[data-mpick]", li).dataset.mpick, false);
  });
  on($("#ma"), "dragstart", (e) => { if (e.target.closest(".mtrack, .moffer, .mset-item")) e.preventDefault(); });

  // ---- "+": into which playlist?
  const addEl = $("#madd");
  let addFrom = null;
  function ask(id, from) {
    const lists = kept.all();
    if (!lists.length && !set) return make([id]);
    addFrom = from;
    addEl.innerHTML = `<p class="mf-label">${esc(t("Put into"))}</p>${set && !set.kept ? `<button type="button" data-into="">${esc(set.name || t("Your set"))}</button>` : ""}${lists.map((p) => `<button type="button" data-into="${esc(p.id)}">${esc(p.name)}</button>`).join("")}<button type="button" data-into="new">${esc(t("New playlist"))}</button>`;
    addEl.dataset.id = id; addEl.hidden = false;
    const r = from.getBoundingClientRect(), w = addEl.offsetWidth, h = addEl.offsetHeight;
    addEl.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    addEl.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4}px`;
    $("button", addEl).focus({ preventScroll: true });
  }
  on(addEl, "click", (e) => { const b = e.target.closest("[data-into]"); if (!b) return; addEl.hidden = true; addFrom?.focus({ preventScroll: true }); if (b.dataset.into === "new") make([addEl.dataset.id]); else put([addEl.dataset.id], b.dataset.into || undefined); });
  on(scroller, "scroll", () => { addEl.hidden = true; });

  // ---- the kept lists, in the menu at the side and, on a phone, on the first page
  function paintKept() {
    const all = kept.all(), loved = P.queue().liked.length;
    taste.keep(all.flatMap((p) => p.ids));
    const html = `${loved ? `<button type="button" class="chip" data-loved>${esc(t("What I love"))}<span class="n">${loved}</span></button>` : ""}${all.map((p) => `<button type="button" class="chip" data-kept="${esc(p.id)}"${set?.kept === p.id ? ' aria-current="true"' : ""}><span class="mkept-name">${esc(p.name)}</span><span class="n">${p.ids.length}</span></button>`).join("")}<button type="button" class="chip mkept-new" data-newlist>+ ${esc(t("New playlist"))}</button>`;
    $$(".mkept-list").forEach((el) => { if (el.innerHTML !== html) el.innerHTML = html; });
  }
  $$(".mkept-list").forEach((el) => on(el, "click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.kept) { openKept(b.dataset.kept); paintKept(); scroller.scrollTop = 0; }
    else if (b.dataset.loved != null) show({ name: t("What I love"), ids: P.queue().liked.filter((i) => byId.has(i)) }, false);
    else make();
  }));
  // another window of this page changed the lists
  addEventListener("storage", (e) => { if (e.key !== "tlonix:sets") return; kept.reload(); back.length = 0; if (set?.kept) { const p = kept.get(set.kept); set = p ? { ...set, name: p.name, ids: p.ids.filter((i) => byId.has(i)) } : null; paint(); } paintKept(); }, { signal });

  // ---- for you
  const forEl = $("#mfor"), adv = $("#mfor-adv");
  let offered = [];
  adv.value = String(adventure());
  function paintFor() {
    const known = Object.keys(taste.all()).length || P.queue().liked.length;
    offered = rec.offers({ taste: taste.all(), ...verdicts(), moment, limit: 6, adventure: adventure(), day, take: forTake });
    forEl.hidden = !offered.length;
    $("#mfor-list").innerHTML = offered.map(row).join("");
    $("#mfor-note").textContent = known ? t("From what you play to the end, leave early, save and love. It stays in this browser.") : t("Chosen for this hour. It learns from what you play, and that stays in this browser.");
    $("#mfor-forget").hidden = !known;
  }
  on(adv, "input", () => { try { store?.setItem("tlonix:adventure", adv.value); } catch { /* full or off */ } paintFor(); });
  on($("#mfor-more"), "click", () => { forTake++; paintFor(); });
  on($("#mfor-play"), "click", () => show({ name: t("For you"), ids: sk.bestOrder(offered.map((o) => o.track), match.cost).map((x) => x.id) }, true));
  on($("#mfor-list"), "click", (e) => { const b = e.target.closest("[data-offer]"); if (b) ask(b.dataset.offer, b); });
  on($("#mfor-forget"), "click", () => { taste.forget(); P.queue().liked.slice().forEach((id) => P.like(id)); paintKept(); paintFor(); say(t("Forgotten. Your playlists are still here.")); });

  return { show, ask, paintKept, paintFor, paintSet: paint, now: () => set, undo };
};
