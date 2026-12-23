// The Listening Room (music.html), an app in one window: a set from words, the catalogue with its filters, profiles,
// and two decks. The desktop runs this same page in its own window (bitbaum/tlonix, music/), from its own disk.
// What is heard here is the one player of js/music.js; only the decks are their own. What to play, in which order and how one piece gives way to the next is decided in
// @bitbaum/soundkit; the measurements it uses are data/music-sound.json (tools/music/analyse.mjs).
onPage((signal) => {
  const stage = $("#music-stage");
  if (!stage || !window.TlonixSound) return;
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal });
  // on the desktop the page comes from this computer; a link for somebody else must lead to the site
  const SITE = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? "https://tlonix.com/" : document.baseURI;
  const app = $("#ma");
  function open(name) {
    if (app.dataset.now === name) return;
    app.dataset.now = name;
    $$("[data-view]", app).forEach((v) => { v.hidden = v.dataset.view !== name; });
    $$("[data-show]", app).forEach((b) => { if (b.dataset.show === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    $("#main").scrollTop = 0;
  }
  $$("[data-show]", app).forEach((b) => on(b, "click", () => open(b.dataset.show)));
  const icon = `<svg class="ic i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.5 12z"/></svg><svg class="ic i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12"/></svg>`;

  window.TlonixSound.ready.then(({ P, sk, cat, audio, word, rightsLabel, licence, clock }) => {
    if (signal.aborted) return;
    const byId = new Map(cat.tracks.map((x) => [x.id, x]));
    const used = sk.usedValues(cat), artists = sk.artistsOf(cat), people = new Map(artists.map((a) => [a.id, a]));
    const day = sk.dayNumber(siteMoment().date);
    const kept = sk.playlistStore((() => { try { return localStorage; } catch { return null; } })(), "tlonix:sets");
    const FIELDS = [["vibe", t("Feeling"), used.vibes], ["genre", t("Genre"), used.genres], ["instrument", t("Instrument"), used.instruments], ["region", t("Region"), used.regions],
      ["era", t("Era"), used.eras], ["mood", t("Mood"), used.moods], ["length", t("Length"), sk.LENGTHS.slice()]];
    const LENGTH = { short: t("under 3 minutes"), medium: t("3 to 6 minutes"), long: t("over 6 minutes") };
    const say = (f, v) => f === "instrumental" ? t("No singing") : f === "length" ? LENGTH[v] : word(v);
    const minutes = (list) => Math.round(list.reduce((s, x) => s + x.seconds, 0) / 60);
    const artistLink = (name) => people.has(sk.slug(name)) ? `<a href="?artist=${sk.slug(name)}" data-go>${esc(name)}</a>` : esc(name);
    const pieceLink = (x) => `<a href="?piece=${esc(x.id)}" data-go>${esc(x.title)}</a>`;
    const keyName = (k) => { const m = /^(\S+) (major|minor)$/.exec(k || ""); return m ? (m[2] === "major" ? t("{note} major", { note: m[1] }) : t("{note} minor", { note: m[1] })) : ""; };

    // ---- a waveform one can point at: the outline of the whole piece, filled as far as it has played
    function wave(el, o) {
      let shown = null, drag = false;
      const x = (e) => { const r = el.getBoundingClientRect(); return (Math.min(r.width, Math.max(0, e.clientX - r.left)) / (r.width || 1)) * o.duration(); };
      function paint(at = o.position()) {
        const tk = o.track(), dur = o.duration();
        if (tk?.id !== shown) {
          shown = tk?.id;
          const w = tk?.sound ? sk.waveOf(tk.sound) : [], d = w.map((v, i) => `M${i + 0.5} ${(12 - 1 - v * 10).toFixed(1)}V${(12 + 1 + v * 10).toFixed(1)}`).join("");
          el.innerHTML = `<svg viewBox="0 0 ${w.length || 96} 24" preserveAspectRatio="none" aria-hidden="true"><path class="w-all" d="${d || "M0 12H96"}"/><path class="w-done" d="${d || "M0 12H96"}"/></svg>`;
        }
        el.style.setProperty("--p", (dur ? Math.min(1, at / dur) : 0).toFixed(4));
        el.setAttribute("aria-valuemax", String(Math.round(dur))); el.setAttribute("aria-valuenow", String(Math.round(at)));
        el.setAttribute("aria-valuetext", t("{at} of {all}", { at: clock(at), all: clock(dur) }));
        o.time?.(at, dur);
      }
      on(el, "pointerdown", (e) => { if (!o.track()) return; drag = true; el.setPointerCapture(e.pointerId); paint(x(e)); });
      on(el, "pointermove", (e) => { if (drag) paint(x(e)); });
      on(el, "pointerup", (e) => { if (drag) { drag = false; o.seek(x(e)); paint(); } });
      on(el, "pointercancel", () => { drag = false; paint(); });
      on(el, "keydown", (e) => {
        const by = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key];
        const to = by ? o.position() + by : e.key === "Home" ? 0 : e.key === "End" ? o.duration() : null;
        if (to == null) return;
        e.preventDefault(); e.stopPropagation(); o.seek(to); paint();
      });
      return { paint: () => { if (!drag) paint(); } };
    }

    // ---- now playing
    const posEl = $("#ms-pos"), durEl = $("#ms-dur");
    const bar = wave($("#ms-bar"), { track: () => P.track(), position: () => P.position(), duration: () => P.duration(), seek: (s) => P.seek(s),
      time: (at, dur) => { posEl.textContent = clock(at); durEl.textContent = clock(dur); } });
    function paintStage() {
      const tk = P.track(), play = P.playing(), q = P.queue(), list = P.list(), at = list.indexOf(tk.id);
      stage.classList.toggle("playing", play);
      $("#ms-play").setAttribute("aria-pressed", String(play));
      $("#ms-play").setAttribute("aria-label", play ? t("Pause (M): {title}", tk) : t("Play (M): {title}", tk));
      $("#ms-title").innerHTML = pieceLink(tk);
      $("#ms-sub").innerHTML = [artistLink(tk.composer), tk.performer && tk.performer !== tk.composer ? artistLink(tk.performer) : ""].filter(Boolean).join(" · ");
      $("#ms-why").textContent = at >= 0 ? t("{n} of {all} in this set", { n: at + 1, all: list.length }) : q.manual ? "" : q.why ? t("Chosen {why}", { why: q.why }) : "";
      if (stage.dataset.like !== tk.id) {
        stage.dataset.like = tk.id;
        $("#ms-like").innerHTML = sk.similarTracks(cat.tracks, tk, 5).map((x) => `<button type="button" class="chip" data-mpick="${esc(x.id)}">${esc(x.title)}</button>`).join("");
      }
      bar.paint();
      $$("[data-row]").forEach((li) => {
        const me = li.dataset.row === tk.id;
        li.classList.toggle("cur", me); li.classList.toggle("on", me && play); li.classList.toggle("away", q.hidden.includes(li.dataset.row));
        const b = $("[data-mpick]", li);
        if (me) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      });
    }
    function pick(id) {
      if (P.queue().hidden.includes(id)) P.unhide(id);
      if (P.track().id === id && P.started()) P.toggle(); else P.pick(id);
    }
    on($("#ms-play"), "click", () => P.toggle());
    on($("#ms-prev"), "click", () => P.previous());
    on($("#ms-next"), "click", () => P.next());
    on($("#ms-hide"), "click", () => P.hide());
    on($("#ms-surprise"), "click", () => { P.surprise(); if (!P.playing()) { P.next(true); } });

    // ---- a set: from words, from a feeling, from the list, from a link
    // In another language the word list also knows that language's words for each feeling (the messages below hold them).
    const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const lexicon = (() => {
      const L = structuredClone(sk.LEXICON);
      const add = (words, v) => words.split(",").map(plain).filter(Boolean).forEach((w) => { L.feel[w] ??= { [v]: 1 }; });
      add(t("passionate, passion, intense, in love"), "Passionate"); add(t("psychedelic, trippy, strange"), "Psychedelic");
      add(t("dreamy, dreamlike, dream, floating"), "Dreamlike"); add(t("melancholic, sad, sadness, longing"), "Melancholic");
      add(t("tender, gentle, soft, warm"), "Tender"); add(t("calm, peaceful, quiet, relaxing, relax"), "Serene");
      add(t("sacred, spiritual, holy, prayer"), "Sacred"); add(t("vast, epic, space, cosmic"), "Vast");
      add(t("dark, gloomy, eerie"), "Dark"); add(t("playful, happy, light, joy"), "Playful");
      add(t("night, evening"), "Night"); add(t("rain, rainy"), "Rain"); add(t("morning, sunrise"), "Morning"); add(t("concentrate, focus, reading, work"), "Deep");
      for (const v of [...used.vibes, ...used.moods]) L.feel[plain(word(v))] ??= { [v]: 1 };
      for (const v of [...used.genres, ...used.instruments, ...used.regions, ...used.eras]) L.must[plain(word(v))] ??= v;
      L.skip.push(...t("something, some, music, for, a, an, the, and, with, to, my, me, very, please").split(",").map(plain));
      return L;
    })();
    const askQ = $("#ask-q"), setEl = $("#mset");
    let set = null; // { name, ids, ask?, take?, wish?, relaxed?, kept? }
    const tracksOf = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
    function understood(s) {
      if (!s.wish) return "";
      const w = s.wish, out = [];
      const heard = [...Object.keys(w.feel).map(word), ...Object.entries(w.must).flatMap(([f, vs]) => vs.map((v) => say(f, v))), ...w.not.map((v) => t("not {what}", { what: word(v) }))];
      if (heard.length) out.push(t("Heard: {what}.", { what: heard.join(", ") }));
      if (s.relaxed.length) out.push(t("There is no {what} here that fits, so that was left out.", { what: s.relaxed.map((v) => word(v)).join(", ") }));
      if (w.unknown.length) out.push(t("Not understood: {what}.", { what: w.unknown.join(", ") }));
      if (!heard.length && !w.like.length) out.push(t("So it chose for the hour."));
      return out.join(" ");
    }
    function paintSet() {
      setEl.hidden = !set;
      if (!set) return;
      const list = tracksOf(set.ids);
      $("#mset-title").textContent = set.name || t("Your set");
      $("#mset-note").textContent = [t("{n} pieces, {min} minutes.", { n: list.length, min: minutes(list) }), understood(set)].filter(Boolean).join(" ");
      $("#mset-again").hidden = !set.ask;
      $("#mset-save").textContent = set.kept ? t("Remove") : t("Keep");
      $("#mset-list").innerHTML = list.map((x, i) => {
        const n = list[i + 1], how = n && sk.transition(x, n);
        const seam = !n ? "" : how.kind === "blend" ? t("they drift together, {s} seconds", { s: Math.round(how.seconds) }) : "";
        return `<li class="mset-item" data-row="${esc(x.id)}"><button type="button" class="mset-btn" data-setpick="${esc(x.id)}" data-mpick="${esc(x.id)}"><span class="mset-n" aria-hidden="true">${i + 1}</span><span class="mtrack-body"><strong class="mtrack-title">${esc(x.title)}</strong><span class="mtrack-meta">${esc(x.composer)} · ${(x.vibes || []).map((v) => esc(word(v))).join(", ")}</span></span><span class="mtrack-right">${clock(x.seconds)}</span></button>
          <button type="button" class="mset-x" data-setup="${i}" aria-label="${esc(t("Move {title} up", x))}"${i ? "" : " disabled"}>↑</button><button type="button" class="mset-x" data-setdrop="${i}" aria-label="${esc(t("Take {title} out", x))}">×</button>
          ${seam ? `<span class="mset-seam">${esc(seam)}</span>` : ""}</li>`;
      }).join("");
      paintStage();
    }
    function show(s, play) {
      open("listen");
      set = s;
      paintSet();
      if (play && s.ids.length) P.setList(s.ids);
      paintStage();
    }
    // words are never put into the address: what somebody feels is theirs
    function make(words, take = 0) {
      const made = sk.makeSet(cat, words, { minutes: Number($("#ask-min").value), day, take, lexicon, hidden: P.queue().hidden });
      show({ name: words.trim() || t("For this hour"), ids: made.tracks.map((x) => x.id), ask: words || " ", take, wish: made.wish, relaxed: made.relaxed }, true);
    }
    $("#ask").hidden = false;
    $("#ask-vibes").hidden = false;
    $("#ask-vibes").innerHTML = used.vibes.map((v) => `<button type="button" class="chip" data-vibe="${esc(v)}">${esc(word(v))}</button>`).join("");
    on($("#ask"), "submit", (e) => {
      e.preventDefault();
      // "add house beats" while something plays is about what plays
      const { touch, unknown } = sk.readTouch(askQ.value, touchWords);
      if (touch.beat && !unknown.length && (P.playing() || state(0).playing || state(1).playing)) return alter(askQ.value);
      make(askQ.value);
    });
    on($("#ask-vibes"), "click", (e) => { const b = e.target.closest("[data-vibe]"); if (b) { askQ.value = word(b.dataset.vibe); make(askQ.value); } });
    // a changed set that is playing goes on playing as it now is
    function change(ids) {
      const playing = P.list().length > 0 && set.ids.includes(P.track().id);
      set = { ...set, ids };
      if (set.kept) kept.save({ id: set.kept, name: set.name, ids, ask: set.ask });
      if (!ids.length) set = null;
      if (playing) P.setList(ids, false);
      paintSet();
    }
    on($("#mset-play"), "click", () => P.setList(set.ids));
    on($("#mset-again"), "click", () => make(set.ask, (set.take || 0) + 1));
    on($("#mset-close"), "click", () => { set = null; paintSet(); });
    on($("#mset-save"), "click", () => {
      if (set.kept) { kept.remove(set.kept); set.kept = null; } else set.kept = kept.save({ name: set.name || t("Your set"), ids: set.ids, ask: set.ask?.trim() }).id;
      paintSet(); paintKept();
    });
    on($("#mset-link"), "click", async (e) => {
      // the name of a set made from words may be private, so a link carries only the pieces
      const u = new URL("music.html", SITE);
      u.search = sk.setToParams({ name: "", ids: set.ids });
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(u.href); b.textContent = t("Copied"); } catch { b.textContent = t("Could not copy"); }
      setTimeout(() => { b.textContent = t("Copy link"); }, 1800);
    });
    on($("#mset-list"), "click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.setpick) { if (P.track().id === b.dataset.setpick && P.started()) P.toggle(); else { P.setList(set.ids, false); P.pick(b.dataset.setpick); } }
      else if (b.dataset.setdrop) change(set.ids.filter((_, i) => i !== Number(b.dataset.setdrop)));
      else if (b.dataset.setup) change(sk.moveItem(set.ids, Number(b.dataset.setup), Number(b.dataset.setup) - 1));
    });
    function paintKept() {
      const all = kept.all();
      $("#mkept").hidden = !all.length;
      $("#mkept-list").innerHTML = all.map((p) => `<button type="button" class="chip" data-kept="${esc(p.id)}">${esc(p.name)}</button>`).join("");
    }
    on($("#mkept-list"), "click", (e) => { const p = kept.get(e.target.closest("[data-kept]")?.dataset.kept); if (p) show({ name: p.name, ids: p.ids.filter((i) => byId.has(i)), ask: p.ask, kept: p.id }, false); });
    function add(id) {
      if (!set) { set = { name: t("Your set"), ids: [id] }; paintSet(); return; }
      if (!set.ids.includes(id)) change([...set.ids, id]);
    }

    // ---- the catalogue: its filters narrow this list, not what is playing; they are kept in the address
    const filtersEl = $("#ms-filters"), qEl = $("#ms-q"), listEl = $("#ms-list");
    const wide = matchMedia("(min-width: 900px)"); // on a phone the groups stay shut, so the list is near
    let sel = {}, q = "", visible = cat.tracks;
    filtersEl.innerHTML = FIELDS.map(([f, label, values], i) => values.length < 2 ? "" : `<details class="mf-group" data-field="${f}"${i || !wide.matches ? "" : " open"}><summary class="mf-label">${esc(label)}<span class="mf-n"></span></summary><div class="mf-chips">${values.map((v) => `<button type="button" class="chip" data-mf="${f}" data-mv="${esc(v)}" aria-pressed="false">${esc(say(f, v))} <span class="n"></span></button>`).join("")}</div></details>`).join("")
      + `<button type="button" class="chip" data-mf="instrumental" data-mv="1" aria-pressed="false">${esc(t("No singing"))}</button>`;
    listEl.innerHTML = cat.tracks.map((x) => `<li class="mtrack" data-row="${esc(x.id)}"><button type="button" class="mtrack-btn" data-mpick="${esc(x.id)}"><span class="mtrack-state">${icon}</span><span class="mtrack-body"><strong class="mtrack-title">${esc(x.title)}</strong><span class="mtrack-meta">${esc([x.composer, x.performer !== x.composer ? x.performer : ""].filter(Boolean).join(" · "))}</span></span><span class="mtrack-tags">${(x.vibes || []).map((v) => esc(word(v))).join(" · ")}</span><span class="mtrack-right">${clock(x.seconds)}</span></button><button type="button" class="mset-x" data-add="${esc(x.id)}" aria-label="${esc(t("Add {title} to the set", x))}">+</button><a class="mtrack-src" href="?piece=${esc(x.id)}" data-go aria-label="${esc(t("About {title}", x))}">${esc(t("About"))}</a></li>`).join("");
    const rows = new Map($$("[data-row]", listEl).map((li) => [li.dataset.row, li]));
    function paintList() {
      const counts = sk.selectionCounts(cat, sel);
      $$("[data-mf]", filtersEl).forEach((b) => {
        const { mf, mv } = b.dataset, pressed = !!sel[mf]?.includes(mv), n = mf === "instrumental" ? sk.selectTracks(cat, { ...sel, instrumental: ["1"] }).length : counts[mf]?.[mv] ?? 0;
        b.setAttribute("aria-pressed", String(pressed)); b.hidden = !pressed && !n;
        const nEl = $(".n", b); if (nEl) nEl.textContent = String(n);
      });
      $$("details", filtersEl).forEach((d) => { const n = sel[d.dataset.field]?.length || 0; $(".mf-n", d).textContent = n ? String(n) : ""; if (n && wide.matches) d.open = true; });
      const who = people.get(view.artist), mine = who && new Set([...who.wrote, ...who.plays].map((x) => x.id));
      visible = sk.selectTracks(cat, sel, q).filter((x) => !mine || mine.has(x.id));
      const now = new Set(visible.map((x) => x.id));
      rows.forEach((li, id) => { li.hidden = !now.has(id); });
      $("#ms-clear").hidden = !sk.isNarrowed(sel) && !q && !who;
      $("#ms-none").hidden = visible.length > 0; $("#ms-playall").disabled = !visible.length;
      const vibes = sel.vibe || [];
      $("#ms-read").hidden = !vibes.length; $("#ms-read").href = `${SITE}library.html${vibes.length ? `?vibe=${vibes.join(",")}` : ""}`;
      $("#ms-count").textContent = t("{n} of {total} recordings", { n: visible.length, total: cat.tracks.length });
    }

    // ---- a piece, a person: their own view above the list, with its own address
    let view = {};
    const profile = $("#mprofile");
    const fact = (k, v) => v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : "";
    function paintProfile() {
      const x = byId.get(view.piece), a = people.get(view.artist);
      profile.hidden = !x && !a;
      if (x) {
        const s = x.sound, key = keyName(x.key || (s?.keyIn === s?.keyOut ? s?.keyIn : ""));
        profile.innerHTML = `<p class="mstage-eyebrow">${esc(t("Piece"))}</p><h3 class="mset-title" tabindex="-1">${esc(x.title)}</h3><p class="mstage-sub">${artistLink(x.composer)}${x.performer && x.performer !== x.composer ? `, ${t("played by {name}", { name: artistLink(x.performer) })}` : ""}</p>
          <dl class="mfacts">${fact(t("Work"), x.work ? `<span lang="mul">${esc(x.work)}</span>` : "")}${fact(t("Feeling"), (x.vibes || []).map((v) => esc(word(v))).join(", "))}${fact(t("Instrument"), (x.instruments || []).map((v) => esc(word(v))).join(", "))}${fact(t("Era"), esc(word(x.era || "")))}${fact(t("Region"), esc(word(x.region || "")))}${fact(t("Key"), esc(key))}${fact(t("Beat"), s?.bpm ? esc(t("{n} a minute", { n: Math.round(s.bpm) })) : "")}${fact(t("Length"), clock(x.seconds))}${fact(t("Licence"), `${licence(x)} · <a href="${esc(x.source)}">${esc(t("Source record"))}</a>`)}</dl>
          <div class="mstage-actions"><button type="button" class="btn small primary" data-mpick="${esc(x.id)}">${esc(t("Play"))}</button><button type="button" class="btn small" data-from="${esc(x.id)}">${esc(t("Play a set like this"))}</button><a class="btn small quiet" href="?" data-go>${esc(t("Close"))}</a></div>
          <p class="mf-label">${esc(t("Goes with"))}</p><div class="mf-chips">${sk.similarTracks(cat.tracks, x, 6).map((y) => `<a class="chip" href="?piece=${esc(y.id)}" data-go>${esc(y.title)}</a>`).join("")}</div>`;
      } else if (a) {
        const all = [...a.wrote, ...a.plays], tally = (f) => { const n = new Map(); all.forEach((y) => (y[f] || []).forEach((v) => n.set(v, (n.get(v) || 0) + 1))); return [...n].sort((m, k) => k[1] - m[1]).slice(0, 4).map(([v]) => esc(word(v))).join(", "); };
        const near = new Map();
        for (const y of all) for (const z of sk.similarTracks(cat.tracks, y, 6)) if (z.composer !== a.name && people.has(sk.slug(z.composer))) near.set(z.composer, (near.get(z.composer) || 0) + 1);
        profile.innerHTML = `<p class="mstage-eyebrow">${esc(a.wrote.length ? t("Composer") : t("Performer"))}</p><h3 class="mset-title" tabindex="-1">${esc(a.name)}</h3><p class="mstage-sub">${esc(t("{n} recordings here, {min} minutes", { n: all.length, min: minutes(all) }))}</p>
          <dl class="mfacts">${fact(t("Feeling"), tally("vibes"))}${fact(t("Instrument"), tally("instruments"))}${fact(t("Era"), esc([...new Set(all.map((y) => word(y.era || "")))].join(", ")))}</dl>
          <div class="mstage-actions"><button type="button" class="btn small primary" data-all>${esc(t("Play"))}</button><a class="btn small quiet" href="?" data-go>${esc(t("Close"))}</a></div>
          ${near.size ? `<p class="mf-label">${esc(t("Close to"))}</p><div class="mf-chips">${[...near].sort((m, k) => k[1] - m[1]).slice(0, 5).map(([n]) => `<a class="chip" href="?artist=${sk.slug(n)}" data-go>${esc(n)}</a>`).join("")}</div>` : ""}`;
      } else profile.innerHTML = "";
    }
    function readAddress() {
      const p = new URLSearchParams(location.search), raw = {};
      for (const f of [...FIELDS.map((x) => x[0]), "instrumental"]) { const v = p.get(f); if (v) raw[f] = v.split(","); }
      sel = sk.cleanSelection(cat, raw); q = p.get("q") || ""; qEl.value = q;
      view = { piece: p.get("piece"), artist: p.get("artist") };
      const shared = sk.setFromParams(p, cat);
      if (shared) show({ name: shared.name || t("A set for you"), ids: shared.ids }, false);
      if (!shared && [...p.keys()].some((k) => k !== "view")) open("all");
      paintProfile(); paintList(); paintStage();
      return shared;
    }
    function writeAddress(push) {
      const p = new URLSearchParams();
      for (const [f, v] of Object.entries(sel)) if (v?.length) p.set(f, v.join(","));
      if (q) p.set("q", q);
      if (view.piece) p.set("piece", view.piece);
      if (view.artist) p.set("artist", view.artist);
      history[push ? "pushState" : "replaceState"](history.state, "", `${location.pathname}${p.size ? `?${p}` : ""}`);
    }
    function clear() { sel = {}; q = ""; qEl.value = ""; view = {}; writeAddress(true); paintProfile(); paintList(); }
    on(filtersEl, "click", (e) => { const b = e.target.closest("[data-mf]"); if (b) { sel = sk.toggle(sel, b.dataset.mf, b.dataset.mv); writeAddress(false); paintList(); } });
    on(qEl, "input", () => { q = qEl.value.trim(); writeAddress(false); paintList(); });
    on($("#ms-clear"), "click", clear);
    on($("#ms-playall"), "click", () => { P.setList(visible.map((x) => x.id)); });
    addEventListener("popstate", () => readAddress(), { signal });
    on(app, "click", (e) => {
      const a = e.target.closest("a[data-go]");
      if (a && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        const p = new URLSearchParams(a.getAttribute("href"));
        view = { piece: p.get("piece"), artist: p.get("artist") };
        if (view.artist) { sel = {}; q = ""; qEl.value = ""; }
        writeAddress(true); paintProfile(); paintList(); paintStage();
        open("all");
        if (!profile.hidden) { $("#main").scrollTop = 0; $("h3", profile).focus({ preventScroll: true }); }
        return;
      }
      const b = e.target.closest("button");
      if (!b || b.closest("#mset-list")) return;
      if (b.dataset.mpick) pick(b.dataset.mpick);
      else if (b.dataset.add) add(b.dataset.add);
      else if (b.dataset.all != null) P.setList(visible.map((x) => x.id));
      else if (b.dataset.from) {
        const x = byId.get(b.dataset.from), near = [x, ...sk.similarTracks(cat.tracks, x, 9)];
        show({ name: t("Like {title}", x), ids: sk.orderSet(near, { from: x.id }).map((y) => y.id) }, true);
      }
    });

    // ---- the decks. Made at the first touch (a browser gives sound only then) and kept for the visit.
    const deckEls = $$(".deck[data-deck]"), fade = $("#mix-x"), mixSay = $("#mix-say"), autoBtn = $("#mix-auto");
    const D = () => window.__tlonixDecks;
    let unmix = null, unbeat = null;
    function decks() {
      if (!D()) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const safe = ctx.createDynamicsCompressor(); // two loud moments at once must not crackle
        safe.threshold.value = -3; safe.knee.value = 0; safe.ratio.value = 20; safe.attack.value = 0.002; safe.connect(ctx.destination);
        const audio = [new Audio(), new Audio()];
        audio.forEach((a) => { a.crossOrigin = "anonymous"; a.preload = "auto"; });
        const music = ctx.createGain(); // both decks together: it makes room for each kick
        music.connect(safe);
        window.__tlonixDecks = { ctx, audio, M: sk.createMixer({ audio, out: audio.map((a) => sk.webAudioDeck(ctx, a, music)), src: (x) => x.src || `audio/${x.id}.mp3` }), B: sk.createBeat({ ctx, to: safe, duck: music.gain }) };
      }
      const { ctx, M } = D();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      unbeat ??= D().B.subscribe((e) => (e === "step" ? paintSteps() : paintBeat()));
      unmix ??= M.subscribe((e) => { if (e === "time") { waves.forEach((w) => w.paint()); mkWave.paint(); } else { paintDecks(); paintMade(); } if (e === "error") mixSay.textContent = t("That file would not play."); });
      return M;
    }
    const state = (i) => D()?.M.deck(i) || { track: null, playing: false, position: 0, duration: 0, tone: 0, rate: 1, vinyl: false, effects: { drive: 0, echo: 0, space: 0 } };
    const waves = deckEls.map((el, i) => wave($(".deck-wave", el), { track: () => state(i).track, position: () => state(i).position, duration: () => state(i).duration, seek: (s) => decks().seek(i, s) }));
    const wheel = (x, end) => { const k = sk.parseKey(x?.key || x?.sound?.[end] || ""); return k ? sk.camelot(k) : ""; };
    function picks(i) {
      const el = $(".deck-picks", deckEls[i]), words = $(".deck-q", deckEls[i]).value.trim(), across = state(i ? 0 : 1).track;
      const here = new Set([state(0).track?.id, state(1).track?.id]);
      let list = sk.selectTracks(cat, {}, words).filter((x) => !here.has(x.id));
      if (across) list = list.map((x) => [sk.mixCost(across, x), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      else if (!words) list = sk.orderSet(list.filter((x) => x.era === "Contemporary"), { seed: day + i, seconds: 1200 });
      el.innerHTML = list.slice(0, 4).map((x) => `<li><button type="button" class="chip" data-put="${esc(x.id)}">${esc(x.title)} <span class="n">${esc(wheel(x, "keyIn"))}</span></button></li>`).join("") || `<li>${esc(t("Nothing matches."))}</li>`;
    }
    function paintDecks() {
      if (signal.aborted) return;
      const M = D()?.M, s = [state(0), state(1)];
      deckEls.forEach((el, i) => {
        const x = s[i].track;
        el.classList.toggle("playing", s[i].playing);
        el.classList.toggle("air", !!M && !!x && M.onAir() === i);
        $(".deck-play", el).setAttribute("aria-pressed", String(s[i].playing)); $(".deck-play", el).disabled = !x;
        $(".deck-title", el).textContent = x ? x.title : t("Empty");
        $(".deck-by", el).textContent = x ? x.composer : t("Choose a piece below");
        $(".deck-facts", el).textContent = x ? [keyName(x.key || x.sound?.keyIn), wheel(x, "keyIn"), x.sound?.bpm ? t("{n} beats a minute", { n: Math.round(x.sound.bpm) }) : "", ...(x.vibes || []).map(word)].filter(Boolean).join(" · ") : "";
        if (document.activeElement !== $(".deck-tone", el)) $(".deck-tone", el).value = String(s[i].tone);
        if (document.activeElement !== $(".deck-rate", el)) $(".deck-rate", el).value = String(s[i].rate);
        $$(".deck-fx", el).forEach((f) => { if (document.activeElement !== f) f.value = String(s[i].effects[f.dataset.fx]); });
        waves[i].paint();
        const ids = `${s[0].track?.id}/${s[1].track?.id}`;
        if (el.dataset.for !== ids) { el.dataset.for = ids; picks(i); }
      });
      if (!M) return;
      if (!M.blending() ? document.activeElement !== fade : true) fade.value = String(M.fader());
      autoBtn.setAttribute("aria-pressed", String(M.auto()));
      autoBtn.textContent = M.auto() ? t("Mixing by itself") : t("Let it mix");
      const air = M.onAir(), here = s[air].track, next = M.auto() ? (M.upcoming()[0] || null) : s[air ? 0 : 1].track;
      if (M.blending()) mixSay.textContent = t("Changing over…");
      else if (here && next) {
        const how = sk.transition(here, next);
        const why = { ending: t("it is left to end, then a breath"), "two-voices": t("two voices do not go over each other"), "far-keys": t("their keys clash, so better one after the other"), jump: t("they are too far apart to overlap"), "near-keys": t("their keys agree: they can sound together"), "same-air": t("they sound alike: they can overlap"), unmeasured: t("a short overlap is safe") }[how.because];
        mixSay.textContent = t("{here}, then {next}: {why}.", { here: here.title, next: next.title, why });
      } else mixSay.textContent = "";
    }
    /** The decks speak, so the page's player is quiet; and the other way round. */
    const hush = () => { if (P.playing()) P.pause(); };
    deckEls.forEach((el, i) => {
      on($(".deck-picks", el), "click", (e) => {
        const b = e.target.closest("[data-put]");
        if (!b) return;
        const M = decks();
        M.load(i, byId.get(b.dataset.put));
        $(".deck-q", el).value = "";
        paintDecks();
      });
      on($(".deck-q", el), "input", () => picks(i));
      on($(".deck-play", el), "click", () => { const M = decks(); if (state(i).playing) M.pause(i); else { hush(); M.play(i); } });
      on($(".deck-tone", el), "input", (e) => decks().setTone(i, Number(e.target.value)));
      on($(".deck-rate", el), "input", (e) => { const M = decks(); M.setRate(i, Number(e.target.value)); if (M.onAir() === i) sk.tuneBeat(D().B, M.deck(i)); });
      $$(".deck-fx", el).forEach((f) => on(f, "input", () => decks().setEffect(i, f.dataset.fx, Number(f.value))));
    });
    on(fade, "input", () => decks().setFader(Number(fade.value)));
    on($("#mix-now"), "click", () => { const M = decks(); hush(); if (!M.upcoming().length && !(state(0).track && state(1).track)) M.setPool(visible); M.blend(); });
    on($("#mix-stop"), "click", () => { if (D()) { D().M.stop(); D().B.stop(); } });
    on(autoBtn, "click", () => { const M = decks(); if (M.auto()) return M.setAuto(false); hush(); if (set) M.setList(tracksOf(set.ids)); else M.setPool(visible.length ? visible : cat.tracks); M.setAuto(true); });
    on($("#mset-mix"), "click", () => {
      const M = decks(), list = tracksOf(set.ids);
      hush(); M.stop(); M.setFader(0); M.load(0, list[0]); M.setList(list); M.setAuto(true);
      open("decks");
    });

    // ---- drums and effects: by words, by a press, or by hand on the keyboard. The arithmetic is soundkit's.
    const B = () => D()?.B;
    const touchSay = $("#touch-say"), padsEl = $("#pads"), stepsEl = $("#steps");
    const KEYS = { KeyA: "kick", KeyS: "snare", KeyD: "clap", KeyF: "hat", KeyG: "open", KeyH: "tom", KeyJ: "rim", KeyK: "ride" }; // by place, so any layout has them side by side
    const DRUM = { kick: t("Kick"), snare: t("Snare"), clap: t("Clap"), hat: t("Hat"), open: t("Open hat"), tom: t("Tom"), rim: t("Rim"), ride: t("Ride") };
    const EFFECT = { drive: t("distortion"), echo: t("echo"), space: t("space") };
    const touchWords = (() => {
      const out = { ...sk.TOUCHES }, put = (words, to) => words.split(",").forEach((w) => { if (w.trim()) out[w.trim().toLowerCase()] = to; });
      put(t("beat, beats, drums, rhythm"), { beat: true });
      put(t("bass"), { bass: true });
      put(t("distort, distorted, distortion, dirty"), { effects: { drive: 0.6 } });
      put(t("echo, delay"), { effects: { echo: 0.6 } });
      put(t("space, reverb, spacious, church"), { effects: { space: 0.6 } });
      put(t("slower, slowed, slow"), sk.TOUCHES.slowed);
      put(t("faster, sped up"), sk.TOUCHES.faster);
      put(t("underwater, muffled"), sk.TOUCHES.underwater);
      put(t("original, reset, clean"), { reset: true });
      // words that say nothing by themselves; English ones soundkit knows, and some of them mean something there ("no", "with")
      if (LANG !== "en") for (const w of `${t("something, some, music, for, a, an, the, and, with, to, my, me, very, please")}, ${t("add, put, make, more, little, bit, it, song")}`.split(",")) out[w.trim().toLowerCase()] ??= {};
      return out;
    })();
    $("#grooves").innerHTML = Object.keys(sk.GROOVES).map((g) => `<button type="button" class="chip" data-groove="${esc(g)}" aria-pressed="false">${esc(g[0].toUpperCase() + g.slice(1))}</button>`).join("");
    padsEl.innerHTML = Object.entries(KEYS).map(([code, d]) => `<button type="button" class="pad" data-drum="${d}"><kbd>${code.slice(3)}</kbd><span>${esc(DRUM[d])}</span></button>`).join("");
    stepsEl.innerHTML = Array.from({ length: sk.STEPS }, () => "<i></i>").join("");
    const stepEls = [...stepsEl.children];
    navigator.keyboard?.getLayoutMap?.().then((m) => Object.entries(KEYS).forEach(([code, d]) => { const k = m.get(code); if (k) $(`[data-drum="${d}"] kbd`, padsEl).textContent = k.toUpperCase(); })).catch(() => {});
    function paintBeat() {
      if (signal.aborted) return;
      const b = B(), g = b?.groove(), live = !!b?.playing();
      $$("[data-groove]").forEach((c) => c.setAttribute("aria-pressed", String(live && c.dataset.groove === g)));
      $("#beat-on").setAttribute("aria-pressed", String(live)); $("#beat-on").textContent = live ? t("Beat on") : t("Beat");
      $("#beat-bpm").textContent = String(Math.round(b?.bpm() ?? 90));
      $("#beat-bass").setAttribute("aria-pressed", String(b?.bass() ?? true));
      $("#beat-rec").setAttribute("aria-pressed", String(!!b?.recording())); $("#beat-rec").textContent = b?.recording() ? t("Keeping what you play") : t("Keep what I play");
      $("#beat-undo").disabled = $("#beat-clear").disabled = !b?.hasMine();
      if (b && document.activeElement !== $("#beat-level")) $("#beat-level").value = String(b.level());
      const mine = b?.mine() || {}, groove = g ? sk.GROOVES[g] : null;
      stepEls.forEach((el, i) => {
        el.classList.toggle("on", !!groove && sk.DRUMS.some((d) => d !== "hat" && sk.grooveHit(groove, d, i) > 0.5));
        el.classList.toggle("mine", sk.DRUMS.some((d) => mine[d]?.[i]));
      });
      paintSteps();
    }
    let lit = -1;
    function paintSteps() {
      const s = B()?.step() ?? -1;
      if (s === lit) return;
      stepEls[lit]?.classList.remove("now"); stepEls[s]?.classList.add("now"); lit = s;
    }
    /** What is heard comes onto a deck, where it can be changed: the piece on air, else the player's, from the same second. */
    let handing = false;
    function onDeck() {
      const M = decks(), air = M.onAir(), here = state(air);
      if (here.playing) return air;
      if (P.started() && (P.playing() || !here.track)) {
        const x = P.track(), at = P.position(), rest = P.list(), i = rest.indexOf(x.id), was = P.playing();
        handing = true; // the player fades out for a second and still counts as playing
        P.pause();
        M.setFader(0); M.load(0, x);
        if (i >= 0) M.setList(tracksOf(rest.slice(i)));
        const a = D().audio[0], go = () => M.seek(0, at);
        if (a.readyState > 0) go(); else a.addEventListener("loadedmetadata", go, { once: true });
        if (was) { M.play(0); if (i >= 0) M.setAuto(true); }
        return 0;
      }
      return air;
    }
    function told(touch, unknown) {
      const said = [];
      if (touch.reset) said.push(t("as it was"));
      if (typeof touch.beat === "string") said.push(touch.beat); else if (touch.beat) said.push(B().groove()); else if (touch.beat === false) said.push(t("no beat"));
      if (touch.bpm) said.push(t("{n} beats a minute", { n: touch.bpm }));
      if (touch.bass !== undefined && touch.beat === undefined) said.push(touch.bass ? t("bass") : t("no bass"));
      for (const [e, v] of Object.entries(touch.effects || {})) said.push(v ? EFFECT[e] : t("no {what}", { what: EFFECT[e] }));
      if (touch.rate) said.push(touch.rate < 1 ? t("slower") : t("faster"));
      if (touch.tone) said.push(touch.tone < 0 ? t("duller") : t("thinner"));
      return [said.length ? t("Done: {what}.", { what: said.join(", ") }) : "", unknown.length ? t("Not understood: {what}.", { what: unknown.join(", ") }) : ""].filter(Boolean).join(" ");
    }
    function alter(words) {
      open("decks");
      const { touch, unknown } = sk.readTouch(words, touchWords);
      if (sk.isEmptyTouch(touch)) { touchSay.textContent = words.trim() ? t("Try: add house beats, slower, with echo.") : ""; return; }
      const i = onDeck();
      sk.applyTouch(touch, { mixer: D().M, deck: i, beat: D().B });
      D().M.setTempo(D().B.bpm());
      if (touch.effects?.echo && !D().B.playing()) D().M.setTempo(state(i).track?.sound?.bpm || 90);
      touchSay.textContent = told(touch, unknown);
    }
    on($("#touch"), "submit", (e) => { e.preventDefault(); alter($("#touch-q").value); });
    on($("#grooves"), "click", (e) => {
      const g = e.target.closest("[data-groove]")?.dataset.groove;
      if (!g) return;
      const i = onDeck(), b = B();
      if (b.playing() && b.groove() === g) return b.stop();
      sk.applyTouch({ beat: g }, { mixer: D().M, deck: i, beat: b });
      D().M.setTempo(b.bpm());
    });
    on($("#beat-on"), "click", () => {
      const i = onDeck(), b = B();
      if (b.playing()) b.stop(); else if (!b.groove() && b.hasMine()) b.start(); else sk.applyTouch({ beat: true }, { mixer: D().M, deck: i, beat: b });
    });
    const tempo = (v) => { decks(); B().setBpm(v); D().M.setTempo(B().bpm()); };
    on($("#beat-less"), "click", () => tempo((B()?.bpm() ?? 90) - 1));
    on($("#beat-more"), "click", () => tempo((B()?.bpm() ?? 90) + 1));
    let taps = [];
    on($("#beat-tap"), "click", () => { const now = performance.now() / 1000; if (now - (taps.at(-1) ?? 0) > 2) taps = []; taps.push(now); const bpm = sk.tapTempo(taps); if (bpm) tempo(bpm); });
    on($("#beat-one"), "click", () => { decks(); B().restart(); });
    on($("#beat-bass"), "click", () => { decks(); B().setBass(!B().bass()); });
    on($("#beat-level"), "input", (e) => { decks(); B().setLevel(Number(e.target.value)); });
    on($("#beat-rec"), "click", () => { decks(); B().record(!B().recording()); });
    on($("#beat-undo"), "click", () => B()?.undo());
    on($("#beat-clear"), "click", () => B()?.clear());
    const strike = (d) => {
      decks(); B().hit(d);
      const p = $(`[data-drum="${d}"]`, padsEl);
      p.classList.remove("hit"); void p.offsetWidth; p.classList.add("hit");
    };
    on(padsEl, "pointerdown", (e) => { const d = e.target.closest("[data-drum]")?.dataset.drum; if (d) { e.preventDefault(); strike(d); } });
    on(padsEl, "click", (e) => { const d = e.target.closest("[data-drum]")?.dataset.drum; if (d && e.detail === 0) strike(d); }); // a press of Enter on a pad, which is no pointer
    signal.addEventListener("abort", () => { unbeat?.(); B()?.stop(); });
    document.addEventListener("keydown", (e) => {
      const d = KEYS[e.code];
      if (!d || app.dataset.now !== "decks" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input:not([type=range]), textarea, select")) return;
      e.preventDefault(); e.stopPropagation(); // before the page's own shortcuts
      strike(d);
    }, { signal, capture: true });

    // ---- new music: soundkit writes a score from a feeling and a number, and plays it into a file here. It goes on a
    // deck like any recording, so everything that changes a recording changes it too.
    const mkQ = $("#mk-q"), mkSay = $("#mk-say"), mkBar = $("#mk-bar"), mkGo = $("#mk-go");
    const PAST = "tlonix:made"; // [feeling, number, seconds, groove]: enough to make the same piece again
    const VOICE = { felt: t("soft piano"), bell: t("bells"), glass: t("glass"), reed: t("bowed strings"), pluck: t("plucked strings") };
    let made = null, making = false; // { track, score, file, ask }
    const past = () => { try { return JSON.parse(localStorage.getItem(PAST) || "[]").filter((x) => sk.FEELINGS.includes(x[0])); } catch { return []; } };
    const madeTitle = (feeling, seed) => t("{feeling} no. {n}", { feeling: word(feeling), n: seed });
    const mkState = () => { const i = made ? [0, 1].find((d) => state(d).track?.id === made.track.id) : undefined; return i === undefined ? null : { i, ...state(i) }; };
    const mkWave = wave($("#mk-wave"), { track: () => made?.track, position: () => mkState()?.position || 0, duration: () => made?.track.seconds || 0, seek: (s) => { const d = mkState(); if (d) decks().seek(d.i, s); } });
    function paintMade() {
      if (signal.aborted) return;
      $("#mk-card").hidden = !made;
      if (made) {
        const s = made.score, playing = !!mkState()?.playing;
        $("#mk-title").textContent = made.track.title;
        $("#mk-facts").textContent = [keyName(s.key), t("{n} beats a minute", { n: s.bpm }), VOICE[s.voice], s.drums?.groove].filter(Boolean).join(" · ");
        $("#mk-card").classList.toggle("playing", playing); $("#mk-play").setAttribute("aria-pressed", String(playing));
        mkWave.paint();
      }
      const all = past().filter((x) => madeTitle(x[0], x[1]) !== made?.track.title);
      $("#mk-past").hidden = !all.length;
      $("#mk-past-list").innerHTML = all.map((x, i) => `<button type="button" class="chip" data-past="${esc(JSON.stringify(x))}">${esc(madeTitle(x[0], x[1]))}</button>`).join("");
    }
    async function create(feeling, seed, seconds, groove) {
      if (making) return;
      making = true; mkGo.disabled = true; mkBar.value = 0; mkBar.hidden = false;
      mkSay.textContent = t("Writing {title}…", { title: madeTitle(feeling, seed) });
      decks(); // while the press still counts as one: a browser gives sound only then
      try {
        const score = sk.compose(feeling, { seed, seconds, groove: groove ?? undefined });
        const sound = await sk.renderScore(score, { progress: (p) => { mkBar.value = p; } });
        if (signal.aborted) return;
        const d = sound.getChannelData(0), n = Math.floor(d.length / 96);
        const loud = Array.from({ length: 96 }, (_, i) => { let q = 0; for (let j = i * n; j < (i + 1) * n; j += 7) q += d[j] * d[j]; return Math.sqrt(q); }), top = Math.max(...loud);
        const file = new Blob([sk.toWav(sound)], { type: "audio/" + "wav" });
        const before = made, playing = mkState();
        made = { score, file, ask: [feeling, seed, seconds, groove ?? null], track: { id: `made-${feeling}-${seed}-${seconds}-${groove ?? ""}`, title: madeTitle(feeling, seed), composer: t("Made here"), seconds: sound.duration, key: score.key, era: "Contemporary", mood: "Deep", genres: ["Electronic"], region: "Anywhere", vibes: [feeling], vocals: false, src: URL.createObjectURL(file), sound: { bpm: score.drums ? score.bpm : undefined, motion: score.drums ? 0.8 : 0.3, bright: score.bright, range: 0.5, timbre: Array(12).fill(0), wave: loud.map((v) => String.fromCharCode(97 + Math.round((v / top) * 25))).join("") } } };
        const M = decks(), to = playing ? playing.i : M.onAir();
        if (P.playing()) P.pause();
        M.setAuto(false); D().B.stop(); M.load(to, made.track); M.setFader(to); M.play(to);
        if (before) URL.revokeObjectURL(before.track.src);
        try { localStorage.setItem(PAST, JSON.stringify([made.ask, ...past().filter((x) => String(x) !== String(made.ask))].slice(0, 12))); } catch { /* storage refused: it is only not remembered */ }
        mkSay.textContent = "";
      } catch (e) {
        mkSay.textContent = t("That did not work. Try another one.");
        window.reportError?.(e);
      } finally { making = false; mkGo.disabled = false; mkBar.hidden = true; paintMade(); }
    }
    const anySeed = () => 1 + Math.floor(Math.random() * 999);
    function invent(words) {
      const { touch } = sk.readTouch(words, touchWords), wish = sk.readWish(words, cat, lexicon);
      const feeling = Object.entries(wish.feel).filter(([v]) => sk.FEELINGS.includes(v)).sort((a, b) => b[1] - a[1])[0]?.[0];
      const groove = typeof touch.beat === "string" ? touch.beat : touch.beat === false ? false : touch.beat ? sk.grooveFor(null) : null;
      if (!feeling && !groove && words.trim()) { mkSay.textContent = t("Name a feeling, or press one below."); return; }
      create(feeling || "Dreamlike", anySeed(), Number($("#mk-len").value), groove);
    }
    $("#mk-vibes").innerHTML = sk.FEELINGS.map((v) => `<button type="button" class="chip" data-make="${esc(v)}">${esc(word(v))}</button>`).join("");
    on($("#mk"), "submit", (e) => { e.preventDefault(); invent(mkQ.value); });
    on($("#mk-vibes"), "click", (e) => { const v = e.target.closest("[data-make]")?.dataset.make; if (v) { mkQ.value = word(v); create(v, anySeed(), Number($("#mk-len").value), null); } });
    on($("#mk-again"), "click", () => create(made.ask[0], anySeed(), made.ask[2], made.ask[3]));
    on($("#mk-past-list"), "click", (e) => { const b = e.target.closest("[data-past]"); if (b) create(...JSON.parse(b.dataset.past)); });
    on($("#mk-play"), "click", () => {
      const M = decks(), d = mkState();
      if (d?.playing) return M.pause(d.i);
      if (P.playing()) P.pause();
      if (d) { M.setFader(d.i); M.play(d.i); } else { M.load(0, made.track); M.setFader(0); M.play(0); }
    });
    on($("#mk-mix"), "click", () => open("decks"));
    on($("#mk-save"), "click", () => { const a = document.createElement("a"); a.href = made.track.src; a.download = `${made.track.title}.wav`; a.click(); });

    // ---- asked from outside the page: the desktop's command and Virgil (bitbaum/tlonix, music/shell)
    const ASKS = { play: (a) => { askQ.value = a.words; if (D()) { D().M.stop(); D().B.stop(); } make(a.words); }, make: (a) => { open("make"); mkQ.value = a.words; invent(a.words); }, change: (a) => { $("#touch-q").value = a.words; alter(a.words); }, pause: () => { if (D()) { D().M.stop(); D().B.stop(); } P.pause(); }, resume: () => { if (!P.playing()) P.toggle(); } };
    const asks = window.roomAsks || [];
    window.roomAsks = { push: (a) => ASKS[a?.do]?.(a) };

    const unsub = P.subscribe((ev) => {
      if (signal.aborted) return;
      if (ev === "time") return bar.paint();
      if (!P.playing()) handing = false;
      else if (!handing && D() && (state(0).playing || state(1).playing)) { D().M.stop(); D().B.stop(); }
      paintStage();
    });
    signal.addEventListener("abort", () => {
      unsub(); unmix?.();
      // leaving with the decks on: the piece on air goes on in the page's player
      const M = D()?.M;
      if (!M) return;
      const s = M.deck(M.onAir()), rest = M.upcoming().map((x) => x.id);
      M.stop();
      if (s.playing && s.track && byId.has(s.track.id)) {
        P.setList([s.track.id, ...rest]);
        // a file just asked for has no length yet; one that was already loaded will not say so again
        if (audio.readyState > 0) P.seek(s.position); else audio.addEventListener("loadedmetadata", () => P.seek(s.position), { once: true });
      }
    });

    if (!readAddress() && P.list().length) show({ name: t("Your set"), ids: P.list() }, false);
    paintKept(); paintDecks(); paintBeat(); paintMade();
    asks.forEach((a) => window.roomAsks.push(a));
    $("#ma-langs").innerHTML = LOCALES.map(([code, name]) => `<a href="${code === "en" ? "" : `${code}/`}music.html" lang="${code}"${code === LANG ? ' aria-current="page"' : ""}>${name}</a>`).join(" · ");
  }).catch((e) => window.reportError?.(e));
});
