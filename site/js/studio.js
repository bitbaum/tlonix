// The studio: the Make view of the Listening Room (music.html). One sentence makes a whole track, from a recording or from a
// feeling; it is a project (plain data, @bitbaum/soundkit), so it can be changed by words, by a few big knobs, or taken apart
// in the timeline below. Everything happens on this computer: the sounds are made in js/studio-worker.js, projects and
// recordings of one's own are kept in this browser's IndexedDB, nothing is sent.
window.TlonixStudio = function studioPage({ signal, sk, cat, P, word, clock, lexicon, keyName, open, quiet, toDeck }) {
  const on = (el, type, fn, o) => el.addEventListener(type, fn, { signal, ...o });
  const byId = new Map(cat.tracks.map((x) => [x.id, x]));
  const STYLE = { "faded tape": t("faded tape"), "trip hop": t("trip hop"), "lo-fi beats": t("lo-fi beats"), "night garage": t("night garage"), "liquid drum and bass": t("liquid drum and bass"), jungle: t("jungle"), "deep house": t("deep house"),
    "dub techno": t("dub techno"), "melodic electronica": t("melodic electronica"), "broken machines": t("broken machines"), synthwave: t("synthwave"), "night drive cinema": t("night drive cinema"), "ambient drift": t("ambient drift") };
  const PART = { original: t("Recording"), cloud: t("Held sound"), drums: t("Drums"), bass: t("Bass"), chords: t("Chords"), lead: t("Tune"), noise: t("Noise"), mine: t("Mine") };
  const DRUM = { kick: t("Kick"), snare: t("Snare"), clap: t("Clap"), hat: t("Hat"), open: t("Open hat"), tom: t("Tom"), rim: t("Rim"), ride: t("Ride") };
  const KNOB = { cut: t("Thin out"), tone: t("Tone"), drive: t("Distort"), crush: t("Crush"), wow: t("Wobble"), chorus: t("Widen"), echo: t("Echo"), space: t("Space"), duck: t("Bow to the kick") };
  const PLAY = { felt: t("felt piano"), keys: t("electric piano"), bell: t("bells"), glass: t("glass"), pluck: t("plucked strings"), reed: t("bowed strings"), "tape pad": t("tape strings"), "warm pad": t("warm pad"), choir: t("choir"), strings: t("strings"), stab: t("stab"), lead: t("synth lead"), sub: t("deep bass"), "round bass": t("round bass"), "saw bass": t("sharp bass"), growl: t("growl") };
  const FEEL_STYLE = { Melancholic: "faded tape", Dreamlike: "ambient drift", Dark: "dub techno", Playful: "melodic electronica", Passionate: "synthwave", Serene: "ambient drift", Sacred: "ambient drift", Vast: "night drive cinema", Tender: "lo-fi beats", Psychedelic: "broken machines" };
  const say = $("#st-say"), bar = $("#st-bar"), card = $("#st-card"), pro = $("#st-pro"), q = $("#st-q");
  const anySeed = () => 1 + Math.floor(Math.random() * 9999);
  const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  // ---- what is kept on this computer
  const db = new Promise((ok) => {
    try {
      const r = indexedDB.open("tlonix-studio", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("projects", { keyPath: "id" }); r.result.createObjectStore("sources", { keyPath: "id" }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  const idb = async (store, mode, fn) => { const d = await db; if (!d) return undefined; return new Promise((ok) => { try { const r = fn(d.transaction(store, mode).objectStore(store)); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); } catch { ok(undefined); } }); };

  // ---- the worker, and the recordings it holds
  let worker = null, turnNo = 0;
  const waiting = new Map();
  function ask(job, more = {}, move = []) {
    if (!worker) {
      worker = new Worker(new URL("js/studio-worker.js", document.baseURI), { type: "module" });
      worker.onmessage = ({ data }) => { const w = waiting.get(data.n); waiting.delete(data.n); if (data.error) w?.no(new Error(data.error)); else w?.ok(data.out); };
      worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message || "worker")); waiting.clear(); };
    }
    return new Promise((ok, no) => { const n = ++turnNo; waiting.set(n, { ok, no }); worker.postMessage({ n, job, ...more }, move); });
  }
  const held = new Map(); // source id → promise; the three used last stay
  function source(id) {
    let p = held.get(id);
    if (p) { held.delete(id); held.set(id, p); return p; }
    p = (async () => {
      const own = id.startsWith("own:") ? await idb("sources", "readonly", (s) => s.get(id)) : null;
      if (id.startsWith("own:") && !own) throw new Error(t("That recording is no longer on this computer."));
      const bytes = own ? await own.file.arrayBuffer() : await fetch(new URL(`audio/${id}.mp3`, document.baseURI)).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); });
      const b = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(bytes);
      const channels = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => new Float32Array(b.getChannelData(i)));
      await ask("source", { id, channels, rate: b.sampleRate }, channels.map((c) => c.buffer));
      return { seconds: b.duration };
    })();
    held.set(id, p);
    p.catch(() => held.delete(id));
    const used = new Set(Object.values(now()?.sounds || {}).map((r) => r.source));
    for (const old of held.keys()) if (held.size > 3 && old !== id && !used.has(old)) { held.delete(old); ask("forget", { id: old }); }
    return p;
  }
  const heards = new Map();
  function heard(id) {
    let p = heards.get(id);
    if (!p) {
      p = (async () => {
        if (!id.startsWith("own:")) { const r = await fetch(new URL(`data/heard/${id}.json`, document.baseURI)).catch(() => null); if (r?.ok) return sk.unpackHeard(await r.json()); }
        else { const own = await idb("sources", "readonly", (s) => s.get(id)); if (own?.heard) return sk.unpackHeard(own.heard); }
        await source(id);
        const h = await ask("hear", { id });
        if (id.startsWith("own:")) { const own = await idb("sources", "readonly", (s) => s.get(id)); if (own) await idb("sources", "readwrite", (s) => s.put({ ...own, heard: sk.packHeard(h) })); }
        return h;
      })();
      heards.set(id, p); p.catch(() => heards.delete(id));
    }
    return p;
  }
  const names = new Map(); // own recordings: id → name
  const titleOf = (id) => byId.get(id)?.title || names.get(id) || t("My recording");
  const sourceOf = (id) => { const x = byId.get(id); return { id, title: titleOf(id), credits: x ? sk.creditsFor(x) : [] }; };

  // ---- the transport
  const st = sk.createStudio({ make: async (r, bpm) => { if (r.source) await source(r.source); return ask("make", { recipe: r, bpm }); } });
  let hist = null, id = "", feeling = null, lastKey = "", lastAt = 0, sel = { track: null, clip: null }, saveTimer = 0, rendering = false, peaks = new Map();
  const now = () => hist?.now ?? null;
  /** A change: heard at once, and one step to take back. A knob being dragged (`key`) is one step, not a hundred. */
  function commit(next, key = "") {
    if (!hist || next === hist.now) return Promise.resolve();
    const t0 = performance.now();
    if (key && key === lastKey && t0 - lastAt < 900) hist = { ...hist, now: next };
    else hist = sk.did(hist, next);
    lastKey = key; lastAt = t0;
    return apply();
  }
  function apply() {
    clearTimeout(saveTimer); saveTimer = setTimeout(keep, 900);
    const p = now();
    if (sel.track && !p.tracks.some((x) => x.id === sel.track)) sel = { track: null, clip: null };
    if (sel.clip && !sk.clipOf(p, sel.clip)) sel.clip = null;
    paint();
    return st.set(p).then(paintPeaks).catch(fail);
  }
  function fail(e) { say.textContent = e?.message && /[^\d]/.test(e.message) && e.message.length < 90 ? e.message : t("That did not work. Try another one."); bar.hidden = true; busy(false); window.reportError?.(e); }
  const busy = (yes) => { $("#st-go").disabled = yes; card.classList.toggle("busy", yes); };
  function keep() {
    const p = now();
    if (p) idb("projects", "readwrite", (s) => s.put({ id, name: p.name, project: p, feeling, names: [...names], at: Date.now() })).then(paintKept);
  }

  /** Open a project: a new one, or one from before. */
  async function take(p, o = {}) {
    quiet();
    const other = o.fresh || !hist;
    if (other) { st.pause(); id = o.id || `p${Date.now().toString(36)}`; hist = sk.startHistory(p); sel = { track: null, clip: null }; peaks = new Map(); }
    else hist = sk.did(hist, p);
    if ("feeling" in o) feeling = o.feeling;
    lastKey = "";
    card.hidden = false; busy(true); bar.hidden = false; bar.value = 0.15;
    const was = st.state().playing;
    paint();
    await st.set(p);
    if (now() !== p) return;
    busy(false); bar.hidden = true;
    if (other) st.seek(0);
    if (o.play !== false && !was) await st.play(0);
    keep(); paint(); paintPeaks();
  }
  const named = (p, what) => ({ ...p, name: t("{piece}, {style}", { piece: what, style: STYLE[p.style] || p.style }) });

  async function remix(ids, style, seed = anySeed(), o = {}) {
    st.context().resume?.(); // while the press still counts as one: a browser gives sound only then
    busy(true); bar.hidden = false; bar.value = 0.05;
    const [a, b] = ids;
    say.textContent = b ? t("Bringing {a} and {b} together…", { a: titleOf(a), b: titleOf(b) }) : t("Listening to {title}…", { title: titleOf(a) });
    try {
      const [h, over] = await Promise.all([heard(a), b ? heard(b) : null]);
      const p = sk.remix({ heard: h, style, seed, source: sourceOf(a), ...(b ? { over: { heard: over, source: sourceOf(b) } } : {}) });
      await take(named(p, b ? `${titleOf(a)} × ${titleOf(b)}` : titleOf(a)), { feeling: null, ...o });
      say.textContent = o.said || "";
    } catch (e) { fail(e); }
  }
  async function invent(feel, style, seed = anySeed(), o = {}) {
    st.context().resume?.();
    busy(true); bar.hidden = false; bar.value = 0.1;
    const title = t("{feeling} no. {n}", { feeling: word(feel), n: seed });
    say.textContent = t("Writing {title}…", { title });
    try {
      const s = sk.STYLES[style], score = sk.compose(feel, { seed, seconds: 150, ...(s.grooves[0] ? { groove: s.grooves[seed % s.grooves.length] } : {}) });
      await take(named(sk.projectFrom(score, style, title), title), { feeling: feel, ...o });
      say.textContent = o.said || "";
    } catch (e) { fail(e); }
  }

  /** The one sentence: a piece and a manner, a feeling, or only a manner. */
  function wish(text) {
    if (!text.trim()) return;
    const idea = sk.readIdea(text, cat.tracks, Object.fromEntries(Object.entries(STYLE).map(([k, v]) => [v, k])));
    const w = sk.readWish(idea.rest || text, cat, lexicon), feel = Object.entries(w.feel).filter(([v]) => sk.FEELINGS.includes(v)).sort((a, b) => b[1] - a[1])[0]?.[0];
    const style = idea.style, [best, ...others] = idea.tracks;
    $("#st-mean").hidden = true;
    if (best && !idea.unsure) {
      suggest(idea.second ? [] : others, style);
      return remix([best.id, idea.second?.id].filter(Boolean), style || "faded tape", anySeed(), { fresh: true, said: style ? "" : t("No manner named, so it is faded tape. Press another below.") });
    }
    if (feel) return invent(feel, style || FEEL_STYLE[feel], anySeed(), { fresh: true });
    if (best) { suggest(idea.tracks.slice(1), style); return remix([best.id], style || "faded tape", anySeed(), { fresh: true, said: t("Not sure which piece you meant: this is {title}.", { title: best.title }) }); }
    if (style) return now() ? restyle(style) : remix([P.track().id], style, anySeed(), { fresh: true });
    say.textContent = t("Name a piece, a feeling or a manner: Moonlight as deep house, something dark, synthwave.");
  }
  function suggest(list, style) {
    const el = $("#st-mean");
    el.hidden = !list.length;
    el.innerHTML = list.length ? `<span class="mf-label">${esc(t("Or did you mean"))}</span>${list.slice(0, 4).map((x) => `<button type="button" class="chip" data-mean="${esc(x.id)}" data-as="${esc(style || "")}">${esc(x.title)}</button>`).join("")}` : "";
  }
  const madeFrom = () => { const p = now(); return p?.from ? [p.from, p.sounds.second?.source].filter(Boolean) : null; };
  const allIn = (p) => [...new Set([p.from, ...p.tracks.flatMap((x) => x.clips.map((c) => p.sounds[c.sound]?.source))].filter(Boolean))];
  function restyle(style, seed = now().seed) { const from = madeFrom(); return from ? remix(from, style, seed) : invent(feeling || "Dreamlike", style, seed); }
  function change(text) {
    const p = now();
    if (!p) return wish(text);
    const more = Object.fromEntries(Object.entries(STYLE).map(([k, v]) => [v.toLowerCase(), k])), local = more[text.trim().toLowerCase()];
    const c = local ? { project: p, did: [], style: local } : sk.changeByWords(p, text);
    if (c.style) return restyle(c.style);
    $("#st-did").textContent = c.did.length ? t("Done.") : t("Try: no drums, slower, more echo on the bass, only the piano, shorter.");
    return c.did.length ? commit(c.project) : undefined;
  }

  // ---- the simple side
  const TRY = [[["satie-gymnopedie-1"], "faded tape"], [["bach-wtc-prelude-1"], "liquid drum and bass"], [["saint-saens-swan", "kora-solo"], "deep house"], [["chopin-nocturne-c-sharp-minor"], "night garage"], [["gesualdo-moro-lasso"], "ambient drift"], [["debussy-arabesque-1"], "melodic electronica"]].filter(([ids]) => ids.every((x) => byId.has(x)));
  const short = (x) => titleOf(x).replace(/,? \(.*| ?, (BWV|B\.|op\.|Op\.).*/, "");
  $("#st-try").innerHTML = TRY.map(([ids, s], i) => `<button type="button" class="chip" data-try="${i}">${esc(t("{piece}, {style}", { piece: ids.map(short).join(" × "), style: STYLE[s] }))}</button>`).join("")
    + ["Melancholic", "Dark"].map((f) => `<button type="button" class="chip" data-new="${f}">${esc(t("New: {feeling}, {style}", { feeling: word(f), style: STYLE[FEEL_STYLE[f]] }))}</button>`).join("");
  on($("#st-try"), "click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    $("#st-mean").hidden = true;
    if (b.dataset.new) invent(b.dataset.new, FEEL_STYLE[b.dataset.new], anySeed(), { fresh: true }); else { const [ids, s] = TRY[b.dataset.try]; remix(ids, s, anySeed(), { fresh: true }); }
  });
  on($("#st-mean"), "click", (e) => { const b = e.target.closest("[data-mean]"); if (b) remix([b.dataset.mean], b.dataset.as || now()?.style || "faded tape", anySeed(), { fresh: true }); });
  on($("#st-ask"), "submit", (e) => { e.preventDefault(); wish(q.value); });
  $("#st-styles").innerHTML = sk.STYLE_NAMES.map((s) => `<button type="button" class="chip" data-style="${esc(s)}" aria-pressed="false">${esc(STYLE[s])}</button>`).join("");
  on($("#st-styles"), "click", (e) => { const s = e.target.closest("[data-style]")?.dataset.style; if (s && now()) restyle(s); });
  on($("#st-change"), "submit", (e) => { e.preventDefault(); change($("#st-c").value); });
  on($("#st-again"), "click", () => restyle(now().style, anySeed()));
  on($("#st-play"), "click", () => { if (!now()) return; quiet(); st.toggle(); });
  on($("#st-undo"), "click", () => { hist = sk.undone(hist); lastKey = ""; apply(); });
  on($("#st-redo"), "click", () => { hist = sk.redone(hist); lastKey = ""; apply(); });
  // six knobs for the whole; each reads and writes the project, so the strips below agree with them
  const roles = (r, f) => (p, v) => ({ ...p, tracks: p.tracks.map((x) => (r.includes(x.role) ? f(x, v) : x)) }), master = (k) => ({ get: (p) => p.master[k], set: (p, v) => ({ ...p, master: { ...p.master, [k]: v } }) });
  const loudest = (p, r) => Math.max(0, ...p.tracks.filter((x) => r.includes(x.role)).map((x) => x.gain));
  const gains = (r) => ({ get: (p) => loudest(p, r) / 1.2, set: (p, v) => { const was = loudest(p, r); return roles(r, (x) => ({ ...x, mute: false, gain: was ? Math.min(2, (x.gain * v * 1.2) / was) : v * 1.2 }))(p); }, off: (p) => !p.tracks.some((x) => r.includes(x.role)) });
  const MACRO = [[t("Recording"), gains(["original"])], [t("Drums"), gains(["drums"])], [t("Dream"), { get: (p) => p.master.space, set: (p, v) => ({ ...p, master: { ...p.master, space: v, echo: Math.max(p.master.echo, v * 0.7) } }) }], [t("Dirt"), master("drive")], [t("Age"), master("wow")],
    [t("Light"), { get: (p) => (p.master.tone + 1) / 2, set: (p, v) => ({ ...p, master: { ...p.master, tone: v * 2 - 1 } }) }]];
  $("#st-macros").innerHTML = MACRO.map(([n], i) => `<label>${esc(n)}<input type="range" min="0" max="1" step="0.01" data-macro="${i}"></label>`).join("");
  on($("#st-macros"), "input", (e) => { const i = e.target.dataset.macro; if (i) commit(MACRO[i][1].set(now(), Number(e.target.value)), `m${i}`); });
  const setBpm = (v) => commit({ ...now(), bpm: Math.min(200, Math.max(45, v)) }, "bpm");
  on($("#st-slower"), "click", () => setBpm(now().bpm - 2)); on($("#st-faster"), "click", () => setBpm(now().bpm + 2));
  on($("#st-lower"), "click", () => commit(sk.transpose(now(), -1))); on($("#st-higher"), "click", () => commit(sk.transpose(now(), 1)));

  // the whole piece at a glance: a row for each part, and where it is now
  const map = $("#st-map");
  const COLOUR = { original: 1, mine: 1, cloud: 2, chords: 3, lead: 4, bass: 5, drums: 6, noise: 7 };
  function paintMap() {
    const p = now(), rows = p.tracks.filter((x) => x.clips.length);
    map.innerHTML = `<svg viewBox="0 0 ${p.beats} ${rows.length * 10}" preserveAspectRatio="none" aria-hidden="true">${rows.map((x, i) => `<path class="lane c${COLOUR[x.role]}${x.mute ? " off" : ""}" d="${x.clips.map((c) => `M${c.at.toFixed(2)} ${i * 10 + 1}h${Math.max(0.1, c.beats - 0.12).toFixed(2)}v8h-${Math.max(0.1, c.beats - 0.12).toFixed(2)}z`).join("")}"/>`).join("")}</svg><i class="st-head"></i><div class="st-names" aria-hidden="true">${p.sections.map((s) => `<span style="inset-inline-start:${(100 * s.at) / p.beats}%;width:${(100 * s.beats) / p.beats}%">${esc(sectionName(s.name))}</span>`).join("")}</div>`;
    map.setAttribute("aria-valuemax", String(Math.round(sk.projectSeconds(p))));
  }
  const SECTION = { Intro: t("Intro"), Tune: t("Tune"), Beat: t("Beat"), Full: t("Full"), "Other side": t("Other side"), Break: t("Break"), "Cut up": t("Cut up"), Everything: t("Everything"), Outro: t("Outro"), Build: t("Build"), Drop: t("Drop"), Rise: t("Rise"), Flip: t("Flip"), Dawn: t("Dawn"), Low: t("Low"), Wide: t("Wide"), Still: t("Still"), Dusk: t("Dusk") };
  const sectionName = (n) => SECTION[n] || (/^Part \d+$/.test(n) ? t("Part {n}", { n: n.slice(5) }) : n);
  const beatAt = (el, e) => { const r = el.getBoundingClientRect(); return (Math.min(r.width, Math.max(0, e.clientX - r.left)) / (r.width || 1)) * now().beats; };
  on(map, "click", (e) => st.seek(beatAt(map, e)));
  on(map, "keydown", (e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); st.seek(st.position() + by * now().metre); });

  function paint() {
    if (signal.aborted) return;
    const p = now(), s = st.state();
    card.hidden = !p; $("#st-more").hidden = !p;
    if (!p) return;
    $("#st-title").textContent = p.name;
    $("#st-facts").textContent = [keyName(p.key), t("{n} beats a minute", { n: Math.round(p.bpm) }), clock(sk.projectSeconds(p))].filter(Boolean).join(" · ");
    $("#st-bpm").textContent = String(Math.round(p.bpm));
    const from = allIn(p).length ? allIn(p) : null;
    $("#st-credits").innerHTML = from ? t("Made from {pieces}.", { pieces: from.map((x) => byId.has(x) ? `<a href="?piece=${esc(x)}" data-go>${esc(titleOf(x))}</a>` : esc(titleOf(x))).join(", ") }) + (p.credits.length ? ` <span>${esc(p.credits.join(" "))}</span>` : "") : esc(t("Written here: no recording in it. It is yours, for anything."));
    $$("[data-style]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.style === p.style)));
    $$("[data-macro]").forEach((r) => { const m = MACRO[r.dataset.macro][1]; r.disabled = !!m.off?.(p); if (document.activeElement !== r) r.value = String(m.get(p)); });
    $("#st-undo").disabled = !hist.past.length; $("#st-redo").disabled = !hist.next.length;
    paintState(s); paintMap();
    if (!pro.hidden) paintPro();
  }
  function paintState(s = st.state()) {
    card.classList.toggle("playing", s.playing); $("#st-play").setAttribute("aria-pressed", String(s.playing));
    if (s.making) { bar.hidden = false; bar.value = Math.max(bar.value, 0.15 + (0.85 * s.making.done) / (s.making.of || 1)); } else if (!rendering && !card.classList.contains("busy")) bar.hidden = true;
    $("#pr-rec").setAttribute("aria-pressed", String(s.recording || !!mic)); $("#pr-loop").setAttribute("aria-pressed", String(!!s.loop)); $("#pr-click").setAttribute("aria-pressed", String(s.metronome));
    $("#pr-play").setAttribute("aria-pressed", String(s.playing)); $("#pr-play").textContent = s.playing ? t("Pause") : t("Play");
  }
  st.subscribe(() => paintState());
  let frame = 0;
  function follow() {
    frame = requestAnimationFrame(follow);
    const p = now();
    if (!p || app.dataset.now !== "make") return;
    const at = st.position(), part = at / p.beats;
    map.style.setProperty("--p", part.toFixed(5));
    if (Math.abs(at - follow.last) < 0.02) return;
    follow.last = at;
    map.setAttribute("aria-valuenow", String(Math.round((at * 60) / p.bpm)));
    if (!pro.hidden) {
      lanes.style.setProperty("--at", at.toFixed(3));
      $("#pr-pos").textContent = `${Math.floor(at / p.metre) + 1}.${Math.floor(at % p.metre) + 1}`;
      for (const [k, el] of meters) el.style.setProperty("--l", st.level(k).toFixed(3));
      if (st.state().playing) { const x = at * zoom, box = scroller, left = box.scrollLeft, seen = box.clientWidth - headWidth(); if (x < left || x > left + seen - 40) box.scrollLeft = x - 40; }
      const c = sel.clip && sk.clipOf(p, sel.clip)?.clip;
      if (c && c.kind !== "sound") $("#pr-edit").style.setProperty("--in", at >= c.at && at < c.at + c.beats ? (((at - c.at) % c.loop) / c.loop).toFixed(4) : "-1");
    }
  }
  follow.last = -1;
  const app = $("#ma");
  follow();

  // ---- saving: the file, its parts, the project
  const down = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]+/g, " ").trim(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const comment = (p) => p.credits.join(" ");
  async function render(p, tracks, told) { return sk.renderProject(p, await st.sounds(), { progress: told, ...(tracks ? { tracks, level: null } : {}) }); }
  async function working(what, fn) {
    if (rendering || !now()) return;
    rendering = true; bar.hidden = false; bar.value = 0; say.textContent = what;
    try { await fn((x) => { bar.value = x; }); say.textContent = ""; } catch (e) { fail(e); } finally { rendering = false; bar.hidden = true; }
  }
  on($("#st-save"), "click", () => working(t("Writing the file…"), async (told) => { const p = now(), b = await render(p, null, told); down(new Blob([sk.toWav(b, { title: p.name, comment: comment(p) })], { type: "audio/" + "wav" }), `${p.name}.wav`); }));
  on($("#st-deck"), "click", () => working(t("Putting it on a deck…"), async (told) => {
    const p = now(), b = await render(p, null, told);
    st.pause();
    toDeck({ id: `made-${id}-${hist.past.length}`, title: p.name, credits: p.credits, composer: t("Made here"), seconds: b.duration, key: p.key, era: "Contemporary", mood: "Deep", genres: ["Electronic"], region: "Anywhere", vibes: feeling ? [feeling] : [], vocals: false, src: URL.createObjectURL(new Blob([sk.toWav(b)], { type: "audio/" + "wav" })) }, b, p.bpm);
  }));
  on($("#pr-stems"), "click", () => working(t("Writing every part…"), async (told) => {
    const p = now(), files = [], list = p.tracks.filter((x) => x.clips.length);
    // three at a time: as many as a small computer has room for
    const part = list.map(() => 0), wait = [...list.entries()], sounds = await st.sounds();
    await Promise.all([0, 1, 2].map(async () => {
      for (let n = wait.shift(); n; n = wait.shift()) {
        const [i, x] = n, b = await sk.renderProject(p, sounds, { tracks: [x.id], level: null, atOnce: 1, progress: (v) => { part[i] = v; told(part.reduce((a, y) => a + y, 0) / list.length); } });
        files[i] = [`${String(i + 1).padStart(2, "0")} ${x.name}.wav`, sk.toWav(b)];
      }
    }));
    files.push(["project.json", new TextEncoder().encode(JSON.stringify(p))], ["CREDITS.txt", new TextEncoder().encode(p.credits.join("\n") || t("Written here: no recording in it. It is yours, for anything."))]);
    down(zip(files), `${p.name}.zip`);
  }));
  on($("#pr-out"), "click", () => { const p = now(); down(new Blob([JSON.stringify(p)], { type: "application/json" }), `${p.name}.json`); });
  on($("#pr-in"), "change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    try { const p = JSON.parse(await f.text()), bad = sk.checkProject(p); if (bad.length) throw new Error(t("That is not a project this studio can open.")); await take(p, { fresh: true, feeling: null, play: false }); } catch (x) { fail(x instanceof SyntaxError ? new Error(t("That is not a project this studio can open.")) : x); }
  });
  /** A zip with nothing compressed: sound hardly gets smaller. */
  function zip(files) {
    const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const crc = (d) => { let c = ~0; for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
    const parts = [], dir = []; let at = 0;
    const head = (sig, l) => { const v = new DataView(new ArrayBuffer(l)); v.setUint32(0, sig, true); return v; };
    for (const [name, d] of files) {
      const n = new TextEncoder().encode(name.replace(/[\\/]/g, " ")), c = crc(d), h = head(0x04034b50, 30), k = head(0x02014b50, 46);
      h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
      k.setUint16(4, 20, true); k.setUint16(6, 20, true); k.setUint16(8, 0x800, true); k.setUint32(16, c, true); k.setUint32(20, d.length, true); k.setUint32(24, d.length, true); k.setUint16(28, n.length, true); k.setUint32(42, at, true);
      parts.push(h, n, d); dir.push(k, n); at += 30 + n.length + d.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), z = head(0x06054b50, 22);
    z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, at, true);
    return new Blob([...parts, ...dir, z], { type: "application/zip" });
  }

  // ---- a recording of one's own: a file, or the microphone. It stays on this computer.
  async function own(file, name) {
    const sid = `own:${Date.now().toString(36)}`;
    names.set(sid, name);
    await idb("sources", "readwrite", (s) => s.put({ id: sid, name, file }));
    if (!(await idb("sources", "readonly", (s) => s.count(sid)))) { // storage refused: it lives as long as the page
      const b = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await file.arrayBuffer());
      const channels = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => new Float32Array(b.getChannelData(i)));
      held.set(sid, ask("source", { id: sid, channels, rate: b.sampleRate }, channels.map((c) => c.buffer)).then(() => ({ seconds: b.duration })));
    }
    return sid;
  }
  on($("#st-file"), "change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    if (f.size > 120e6) { say.textContent = t("That file is too large: up to 120 MB."); return; }
    st.context().resume?.();
    try { const sid = await own(f, f.name.replace(/\.\w+$/, "").slice(0, 60)); await remix([sid], now()?.style || "faded tape", anySeed(), { fresh: true }); } catch (x) { fail(x instanceof DOMException ? new Error(t("That file is no sound this browser can read.")) : x); }
  });
  let mic = null;
  async function sing() {
    if (mic) return mic.stop();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch { say.textContent = t("The microphone was not allowed."); return; }
    const rec = new MediaRecorder(stream), bits = []; let from = 0;
    mic = rec; quiet();
    rec.ondataavailable = (e) => bits.push(e.data);
    rec.onstart = () => { from = st.position(); };
    rec.onstop = async () => {
      mic = null; stream.getTracks().forEach((x) => x.stop()); st.pause(); paintState(); say.textContent = "";
      try {
        const sid = await own(new Blob(bits, { type: rec.mimeType }), t("My recording")), { seconds } = await source(sid);
        const late = (stream.getAudioTracks()[0]?.getSettings().latency ?? 0.02) * (now().bpm / 60);
        await commit(sk.addRecording(now(), { source: sid, name: t("My recording"), seconds, at: Math.max(0, from - late) }));
      } catch (x) { fail(x); }
    };
    if (!st.state().playing) await st.play();
    rec.start(); paintState();
    say.textContent = t("Recording. Use headphones, or the music is recorded too.");
  }
  on($("#pr-mic"), "click", sing);

  // ---- taking it apart: the timeline
  const scroller = $("#pr-scroll"), lanes = $("#pr-lanes"), meters = new Map();
  let zoom = 14, snap = 1;
  const headWidth = () => $(".pr-hd", lanes)?.offsetWidth || 150;
  const snapTo = (b) => (snap ? Math.round(b / snap) * snap : b);
  function clipArt(c, p) {
    if (c.kind === "sound") {
      const pk = peaks.get(c.sound); if (!pk) return "";
      const a = Math.floor(c.from * 8), n = Math.max(1, Math.ceil(c.beats * 8)), l = pk.slice(a, a + n); if (c.reverse) l.reverse();
      return `<svg viewBox="0 0 ${n} 20" preserveAspectRatio="none" aria-hidden="true"><path d="${l.map((v, i) => `M${i + 0.5} ${(10 - v * 9).toFixed(1)}V${(10 + v * 9).toFixed(1)}`).join("")}"/></svg>`;
    }
    const list = c.kind === "notes" ? c.notes : c.hits, lo = c.kind === "notes" ? Math.min(...c.notes.map((x) => x.note)) : 0, span = c.kind === "notes" ? Math.max(6, Math.max(...c.notes.map((x) => x.note)) - lo) : 7;
    let d = "";
    for (let r = 0; r * c.loop < c.beats && r < 64; r++) for (const x of list) { const at = r * c.loop + x.at; if (at >= c.beats) continue; const y = c.kind === "notes" ? 18 - (16 * (x.note - lo)) / span : 3 + 2 * sk.DRUMS.indexOf(x.drum); d += `M${at.toFixed(2)} ${y.toFixed(1)}h${Math.min(x.beats || 0.18, c.beats - at).toFixed(2)}`; }
    return `<svg class="art-n" viewBox="0 0 ${c.beats} 20" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  async function paintPeaks() {
    if (pro.hidden || !now()) return;
    const p = now(), s = await st.sounds(); let news = false;
    for (const [k, b] of s) {
      const key = sk.soundKey(p.sounds[k], p.bpm); if (peaks.get(k)?.key === key) continue;
      const d = b.getChannelData(0), per = (b.sampleRate * 60) / p.bpm / 8, out = [];
      for (let x = 0; x < d.length; x += per) { let top = 0; for (let j = Math.floor(x), z = Math.min(d.length, x + per); j < z; j += 5) top = Math.max(top, Math.abs(d[j])); out.push(top); }
      out.key = key; peaks.set(k, out); news = true;
    }
    if (news && p === now()) paintLanes();
  }
  function paintPro() { paintLanes(); paintStrip(); paintEdit(); paintHands(); }
  function paintLanes() {
    const p = now(), l = st.state().loop;
    lanes.style.setProperty("--bw", `${zoom}px`); lanes.style.setProperty("--beats", p.beats); lanes.style.setProperty("--m", p.metre);
    lanes.innerHTML = `<div class="pr-row pr-ruler"><div class="pr-hd"></div><div class="pr-lane" id="pr-rule">${p.sections.map((s, i) => `<button type="button" class="pr-sec" data-sec="${i}" style="--x:${s.at};--w:${s.beats}">${esc(sectionName(s.name))}</button>`).join("")}${l ? `<i class="pr-loop" style="--x:${l.from};--w:${l.to - l.from}"></i>` : ""}</div></div>`
      + p.tracks.map((x) => `<div class="pr-row${sel.track === x.id ? " on" : ""}" data-track="${esc(x.id)}"><div class="pr-hd"><button type="button" class="pr-name" data-sel="${esc(x.id)}" aria-pressed="${sel.track === x.id}">${esc(trackName(x))}</button><i class="pr-meter" data-m="${esc(x.id)}"></i><span class="pr-ms"><button type="button" data-mute="${esc(x.id)}" aria-pressed="${x.mute}" aria-label="${esc(t("Mute {part}", { part: trackName(x) }))}">M</button><button type="button" data-solo="${esc(x.id)}" aria-pressed="${x.solo}" aria-label="${esc(t("Only {part}", { part: trackName(x) }))}">S</button></span></div><div class="pr-lane" data-lane="${esc(x.id)}">${x.clips.map((c) => `<button type="button" class="pr-clip c${COLOUR[x.role]}${sel.clip === c.id ? " on" : ""}" data-clip="${esc(c.id)}" style="--x:${+c.at.toFixed(4)};--w:${+c.beats.toFixed(4)}" aria-label="${esc(t("{part}, bar {n}", { part: trackName(x), n: Math.floor(c.at / p.metre) + 1 }))}">${clipArt(c, p)}<i class="pr-grip" data-grip></i></button>`).join("")}</div></div>`).join("") + `<i class="pr-now"></i>`;
    meters.clear(); $$("[data-m]", lanes).forEach((el) => meters.set(el.dataset.m, el));
    $("#pr-cut").disabled = $("#pr-double").disabled = $("#pr-del").disabled = !sel.clip;
  }
  const NAMED = { Recording: t("Recording"), "Recording, far away": t("Recording, far away"), "Second recording": t("Second recording"), "Held sound": t("Held sound"), Chords: t("Chords"), Tune: t("Tune"), Bass: t("Bass"), Drums: t("Drums"), Crackle: t("Crackle"), "Tape hiss": t("Tape hiss"), Rain: t("Rain") };
  const trackName = (x) => NAMED[x.name] || x.name;
  on(lanes, "click", (e) => {
    const b = e.target.closest("button"), p = now(); if (!b) return;
    if (b.dataset.sel) { sel = { track: b.dataset.sel, clip: null }; paintPro(); }
    else if (b.dataset.mute) commit(sk.withTrack(p, b.dataset.mute, (x) => ({ ...x, mute: !x.mute })));
    else if (b.dataset.solo) commit(sk.withTrack(p, b.dataset.solo, (x) => ({ ...x, solo: !x.solo })));
    else if (b.dataset.clip && e.detail === 0) choose(b.dataset.clip);
  });
  const choose = (cid) => { sel = { track: sk.clipOf(now(), cid)?.track.id ?? null, clip: cid }; paintPro(); $(`[data-clip="${CSS.escape(cid)}"]`, lanes)?.focus({ preventScroll: true }); };
  let drag = null;
  on(lanes, "pointerdown", (e) => {
    if (e.button) return;
    const c = e.target.closest("[data-clip]"), rule = e.target.closest("#pr-rule");
    if (c) { const f = sk.clipOf(now(), c.dataset.clip); drag = { el: c, clip: f.clip, track: f.track.id, x: e.clientX, y: e.clientY, grip: !!e.target.closest("[data-grip]"), moved: false }; }
    else if (rule) drag = { rule, a: beatAt(rule, e), x: e.clientX, moved: false };
    else { const lane = e.target.closest("[data-lane]"); if (lane) { sel = { track: lane.dataset.lane, clip: null }; st.seek(snapTo(beatAt(lane, e))); paintPro(); } return; }
    if (e.pointerType !== "touch" || drag.clip?.id === sel.clip) lanes.setPointerCapture(e.pointerId); // a finger scrolls, unless the clip was chosen first
  });
  on(lanes, "pointermove", (e) => {
    if (!drag) return;
    const by = (e.clientX - drag.x) / zoom;
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 5 && Math.abs(e.clientY - (drag.y ?? e.clientY)) < 8) return;
    drag.moved = true;
    if (drag.rule) { const b = snapTo(beatAt(drag.rule, e)), a = snapTo(drag.a); drag.loop = { from: Math.min(a, b), to: Math.max(a, b) }; return; }
    if (drag.grip) { drag.beats = Math.max(0.25, snapTo(drag.clip.at + drag.clip.beats + by) - drag.clip.at); drag.el.style.setProperty("--w", drag.beats); }
    else { drag.at = Math.max(0, snapTo(drag.clip.at + by)); drag.el.style.setProperty("--x", drag.at); drag.to = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest?.("[data-track]")?.dataset.track).find(Boolean); }
  });
  on(lanes, "pointerup", (e) => {
    const d = drag; drag = null; if (!d) return;
    if (d.rule) { if (d.loop && d.loop.to - d.loop.from >= 0.5) { st.loop(d.loop); paintLanes(); } else { st.seek(snapTo(d.a)); const s = e.target.closest?.("[data-sec]"); if (s) $("#pr-pos").focus?.(); } return; }
    if (!d.moved) return choose(d.clip.id);
    sel = { track: d.track, clip: d.clip.id };
    if (d.grip) commit(sk.sizeClip(now(), d.clip.id, d.beats)); else commit(sk.moveClip(now(), d.clip.id, d.at, d.to));
  });
  on(lanes, "pointercancel", () => { if (drag) { drag = null; paintLanes(); } });
  const cutClip = () => { const c = sel.clip && sk.clipOf(now(), sel.clip)?.clip; if (!c) return; const at = st.position(); commit(sk.splitClip(now(), c.id, at > c.at && at < c.at + c.beats ? (snap ? Math.round(at * 4) / 4 : at) : c.at + c.beats / 2)); };
  const doubled = () => sel.clip && commit(sk.doubleClip(now(), sel.clip));
  const gone = () => { if (sel.clip) commit(sk.withClip(now(), sel.clip, () => null)); };
  on($("#pr-cut"), "click", cutClip); on($("#pr-double"), "click", doubled); on($("#pr-del"), "click", gone);
  on($("#pr-snap"), "change", (e) => { snap = Number(e.target.value); });
  on($("#pr-in-z"), "click", () => { zoom = Math.min(80, zoom * 1.4); paintLanes(); }); on($("#pr-out-z"), "click", () => { zoom = Math.max(2, zoom / 1.4); paintLanes(); });
  on($("#pr-play"), "click", () => { quiet(); st.toggle(); });
  on($("#pr-click"), "click", () => st.metronome(!st.state().metronome));
  const here = () => now().sections.find((s) => st.position() >= s.at && st.position() < s.at + s.beats) ?? now().sections[0];
  on($("#pr-loop"), "click", () => { const s = here(); st.loop(st.state().loop || !s ? null : { from: s.at, to: s.at + s.beats }); paintLanes(); });
  on($("#pr-twice"), "click", () => { const s = here(); if (s) commit(sk.repeatBeats(now(), s.at, s.at + s.beats)); });
  on($("#pr-less"), "click", () => { const s = here(); if (s && now().sections.length > 1) commit(sk.cutBeats(now(), s.at, s.at + s.beats)); });
  on($("#pr-add"), "change", async (e) => {
    const v = e.target.value, p = now(); e.target.value = "";
    const NEW = { drums: { name: "Drums", role: "drums", kit: "round" }, bass: { name: "Bass", role: "bass", instrument: "round bass" }, chords: { name: "Chords", role: "chords", instrument: "warm pad" }, lead: { name: "Tune", role: "lead", instrument: "felt" } }[v];
    if (!NEW) return;
    const next = sk.addTrack(p, NEW), x = next.tracks.at(-1); if (next === p) return;
    // an empty clip where it stands, so there is something to draw in
    const at = Math.floor(st.position() / p.metre) * p.metre, len = Math.min(p.metre * 4, Math.max(p.metre, p.beats - at)), cid = sk.freshId("c");
    sel = { track: x.id, clip: cid };
    commit(sk.withTrack(next, x.id, (y) => ({ ...y, clips: [{ id: cid, at, beats: len, loop: len, ...(v === "drums" ? { kind: "drums", hits: [] } : { kind: "notes", notes: [] }) }] })));
  });
  // a second recording, fitted by its harmony, from the bar where it stands
  $("#pr-pieces").innerHTML = cat.tracks.map((x) => `<option value="${esc(`${x.title} · ${x.composer}`)}"></option>`).join("");
  on($("#pr-piece"), "change", async (e) => {
    const v = e.target.value, x = cat.tracks.find((y) => `${y.title} · ${y.composer}` === v) || sk.selectTracks(cat, {}, v)[0], p = now(); if (!x) return;
    e.target.value = ""; say.textContent = t("Fitting {title}…", { title: x.title });
    try {
      const b = await heard(x.id), first = Object.values(p.sounds).find((r) => r.make === "loop"), a = first && p.from ? await heard(p.from) : null;
      let l = { from: b.phrases[0]?.from ?? 0, beats: b.phrases[0]?.beats ?? 16, semitones: 0 };
      if (a) { const at = a.beats.findIndex((s) => s >= first.marks[0] - 0.02); l = sk.layerOver(a, { from: Math.max(0, at), beats: first.marks.length - 1 }, b, { shift: first.semitones }); }
      else { const root = sk.NAMES.indexOf(p.key.split(" ")[0]), up = (((root - b.key.root) % 12) + 12) % 12; l.semitones = up > 6 ? up - 12 : up; }
      const per = [0.5, 1, 2, 4].reduce((m, k) => (Math.abs(Math.log2(p.bpm / (b.bpm * k))) < Math.abs(Math.log2(p.bpm / (b.bpm * m))) ? k : m), 1), sid = sk.freshId("s"), at = Math.floor(st.position() / p.metre) * p.metre;
      const marks = b.beats.slice(l.from, l.from + l.beats + 1), beats = (marks.length - 1) * per;
      const next = sk.addTrack({ ...p, sounds: { ...p.sounds, [sid]: { name: x.title, source: x.id, semitones: l.semitones, make: "loop", marks, per } }, credits: [...new Set([...p.credits, ...sk.creditsFor(x)])] },
        { name: x.title, role: "original", gain: 0.8, fx: { cut: 0.4, space: 0.3 }, clips: [{ id: sk.freshId("c"), kind: "sound", sound: sid, at, beats, from: 0, gain: 1, in: 0.02, out: 0.06 }] });
      sel = { track: next.tracks.at(-1).id, clip: next.tracks.at(-1).clips[0]?.id }; say.textContent = "";
      await commit(next);
    } catch (y) { fail(y); }
  });

  // ---- one part's strip: what plays it, how loud, and nine knobs
  const strip = $("#pr-strip");
  const track = () => now()?.tracks.find((x) => x.id === sel.track);
  function paintStrip() {
    const x = track(); strip.hidden = !x; if (!x) return;
    if (strip.contains(document.activeElement) && strip.dataset.for === x.id && document.activeElement.type === "range") return;
    strip.dataset.for = x.id;
    const opt = (list, v, name) => list.map((k) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(name(k))}</option>`).join("");
    const slide = (k, label, v, lo, hi) => `<label${x.moves?.[k]?.length ? ' class="moves"' : ""}>${esc(label)}<input type="range" min="${lo}" max="${hi}" step="0.01" value="${v}" data-k="${k}"></label>`;
    strip.innerHTML = `<div class="pr-strip-head"><b>${esc(trackName(x))}</b>${x.instrument ? `<select data-play aria-label="${esc(t("Instrument"))}">${opt(sk.INSTRUMENTS, x.instrument, (k) => PLAY[k])}</select>` : ""}${x.kit ? `<select data-kit aria-label="${esc(t("Drums"))}">${opt(sk.KITS, x.kit, (k) => k)}</select>` : ""}<button type="button" class="btn small quiet" data-still ${Object.values(x.moves || {}).some((l) => l?.length) ? "" : "hidden"}>${esc(t("Stop its knobs moving"))}</button><button type="button" class="btn small quiet" data-away>${esc(t("Remove this part"))}</button></div>
      <div class="deck-knobs">${slide("gain", t("Loudness"), x.gain, 0, 1.6)}${slide("pan", t("Side"), x.pan, -1, 1)}${sk.KNOBS.map((k) => slide(k, KNOB[k], x.fx[k], k === "tone" ? -1 : 0, 1)).join("")}</div>`;
  }
  on(strip, "input", (e) => {
    const k = e.target.dataset.k, x = track(); if (!k || !x) return;
    const v = Number(e.target.value);
    if (k !== "pan") st.turn(x.id, k, v);
    // moved by hand, a knob that ran by itself stops; while recording its new way is kept instead
    commit(sk.withTrack(now(), x.id, (y) => { const moves = { ...y.moves }; if (!st.state().recording) delete moves[k]; return k === "gain" || k === "pan" ? { ...y, [k]: v, moves } : { ...y, fx: { ...y.fx, [k]: v }, moves }; }), `${x.id}${k}`);
  });
  on(strip, "change", (e) => { const x = track(); if (e.target.matches("[data-play]")) commit(sk.withTrack(now(), x.id, (y) => ({ ...y, instrument: e.target.value }))); else if (e.target.matches("[data-kit]")) commit(sk.withTrack(now(), x.id, (y) => ({ ...y, kit: e.target.value }))); });
  on(strip, "click", (e) => { const x = track(); if (e.target.closest("[data-still]")) commit(sk.withTrack(now(), x.id, (y) => ({ ...y, moves: {} }))); else if (e.target.closest("[data-away]")) commit({ ...now(), tracks: now().tracks.filter((y) => y.id !== x.id) }); });

  // ---- one clip: steps for drums, a roll for notes, how a slice of sound is played
  const edit = $("#pr-edit");
  const clip = () => (sel.clip ? sk.clipOf(now(), sel.clip)?.clip : null);
  const withNotes = (key, by) => commit(sk.withClip(now(), sel.clip, (c) => ({ ...c, [key]: by(c[key]) })));
  let roll = null;
  function paintEdit() {
    const c = clip(), p = now(); edit.hidden = !c; if (!c) { edit.innerHTML = ""; return; }
    const x = edit.firstElementChild?.scrollLeft || 0;
    if (c.kind === "drums") {
      const n = Math.min(128, Math.ceil(c.loop * 4)), at = new Map(c.hits.map((h) => [`${h.drum} ${Math.round(h.at * 4) % n}`, h.loud]));
      edit.innerHTML = `<div class="pr-steps" style="--n:${n};--m:${p.metre * 4}">${sk.DRUMS.map((d) => `<div class="pr-steprow"><span>${esc(DRUM[d])}</span>${Array.from({ length: n }, (_, i) => { const v = at.get(`${d} ${i}`); return `<button type="button" data-step="${i}" data-d="${d}" aria-pressed="${v !== undefined}" aria-label="${esc(`${DRUM[d]} ${i + 1}`)}"${v !== undefined ? ` style="--v:${v.toFixed(2)}"` : ""}${i % 4 ? "" : ' class="b"'}></button>`; }).join("")}</div>`).join("")}<i class="pr-in"></i></div><p class="beats-hint">${esc(t("Press a step to put a drum there, again to take it away."))}</p>`;
    } else if (c.kind === "notes") {
      const ns = c.notes.map((y) => y.note), mid = track()?.role === "bass" ? 38 : 62, lo = Math.min(...(ns.length ? ns : [mid - 5])) - 4, hi = Math.max(...(ns.length ? ns : [mid + 7])) + 4;
      roll = { lo, hi, loop: c.loop };
      const scale = inKey(p.key);
      edit.innerHTML = `<div class="pr-roll" style="--n:${hi - lo + 1};--beats:${c.loop};--m:${p.metre}"><div class="pr-keys">${Array.from({ length: hi - lo + 1 }, (_, i) => `<span class="${scale.has((hi - i) % 12) ? "in" : ""}">${(hi - i) % 12 === 0 || i === hi - lo ? sk.NAMES[(hi - i) % 12] + (Math.floor((hi - i) / 12) - 1) : ""}</span>`).join("")}</div><div class="pr-grid" id="pr-grid">${c.notes.map((y, i) => `<i class="pr-note" data-note="${i}" style="--x:${y.at};--w:${Math.min(y.beats, c.loop - y.at)};--y:${hi - y.note};--v:${y.loud}"><i data-long></i></i>`).join("")}<i class="pr-in"></i></div></div><p class="beats-hint">${esc(t("Press in the grid for a note, press a note to take it away; drag it, or its end."))}</p>`;
    } else edit.innerHTML = `<div class="beats-row"><button type="button" class="chip" data-back aria-pressed="${!!c.reverse}">${esc(t("Backwards"))}</button><label class="beats-level">${esc(t("Loudness"))} <input type="range" min="0" max="2" step="0.02" value="${c.gain}" data-c="gain"></label><label class="beats-level">${esc(t("Fade in"))} <input type="range" min="0" max="${Math.min(16, c.beats)}" step="0.05" value="${c.in}" data-c="in"></label><label class="beats-level">${esc(t("Fade out"))} <input type="range" min="0" max="${Math.min(16, c.beats)}" step="0.05" value="${c.out}" data-c="out"></label></div>`;
    if (edit.firstElementChild) edit.firstElementChild.scrollLeft = x;
  }
  const inKey = (key) => { const [r, m] = key.split(" "), root = sk.NAMES.indexOf(r); return new Set((m === "minor" ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((x) => (x + root) % 12)); };
  on(edit, "click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.step !== undefined) {
      const i = Number(b.dataset.step), d = b.dataset.d, had = b.getAttribute("aria-pressed") === "true";
      if (!had && sel.track) st.strike(sel.track, d, 0.8);
      withNotes("hits", (l) => had ? l.filter((h) => h.drum !== d || Math.round(h.at * 4) % Math.ceil(clip().loop * 4) !== i) : [...l, { drum: d, at: i / 4, loud: 0.85 }].sort((x, y) => x.at - y.at)).then(() => $(`[data-step="${i}"][data-d="${d}"]`, edit)?.focus({ preventScroll: true }));
    } else if (b.hasAttribute("data-back")) commit(sk.withClip(now(), sel.clip, (c) => ({ ...c, reverse: !c.reverse })));
  });
  on(edit, "input", (e) => { const k = e.target.dataset.c; if (k) commit(sk.withClip(now(), sel.clip, (c) => ({ ...c, [k]: Number(e.target.value) })), `${sel.clip}${k}`); });
  let pull = null;
  on(edit, "pointerdown", (e) => {
    const g = e.target.closest("#pr-grid"); if (!g || e.button) return;
    const n = e.target.closest("[data-note]"), r = g.getBoundingClientRect(), beat = r.width / roll.loop, row = r.height / (roll.hi - roll.lo + 1);
    const note = roll.hi - Math.floor((e.clientY - r.top) / row), at = Math.floor(((e.clientX - r.left) / beat) * 4) / 4;
    pull = { n, i: n ? Number(n.dataset.note) : -1, long: e.target.hasAttribute("data-long"), x: e.clientX, y: e.clientY, beat, row, note, at, was: n ? clip().notes[Number(n.dataset.note)] : null };
    if (n) edit.setPointerCapture(e.pointerId);
    st.press(sel.track, pull.was?.note ?? note); setTimeout(() => st.release(sel.track, pull?.was?.note ?? note), 220);
  });
  on(edit, "pointermove", (e) => {
    if (!pull?.n) return;
    const dx = Math.round(((e.clientX - pull.x) / pull.beat) * 4) / 4, dy = pull.long ? 0 : Math.round((pull.y - e.clientY) / pull.row);
    if (!dx && !dy && !pull.next) return;
    const w = pull.was, top = roll.loop;
    pull.next = pull.long ? { ...w, beats: Math.max(0.125, Math.min(top - w.at, w.beats + dx)) } : { ...w, at: Math.max(0, Math.min(top - 0.25, w.at + dx)), note: Math.max(12, Math.min(120, w.note + dy)) };
    pull.n.style.setProperty("--x", pull.next.at); pull.n.style.setProperty("--w", pull.next.beats); pull.n.style.setProperty("--y", roll.hi - pull.next.note);
  });
  on(edit, "pointerup", () => {
    const d = pull; pull = null; if (!d) return;
    if (d.was) { st.release(sel.track, d.was.note); withNotes("notes", (l) => d.next ? l.map((x, i) => (i === d.i ? d.next : x)) : l.filter((_, i) => i !== d.i)); }
    else withNotes("notes", (l) => [...l, { at: d.at, beats: 0.5, note: d.note, loud: 0.75 }].sort((a, b) => a.at - b.at));
  });

  // ---- by hand: pads for drums, a keyboard for everything with notes; what is played while recording goes into the piece
  const hands = $("#pr-hands"), PADS = { KeyA: "kick", KeyS: "snare", KeyD: "clap", KeyF: "hat", KeyG: "open", KeyH: "tom", KeyJ: "rim", KeyK: "ride" };
  const KEYS = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL"];
  let octave = 0; const legend = new Map(); // code → what the key says on this keyboard
  navigator.keyboard?.getLayoutMap?.().then((m) => { m.forEach((v, k) => legend.set(k, v.toUpperCase())); hands.dataset.for = ""; if (now() && !pro.hidden) paintHands(); }).catch(() => {});
  const says = (c) => legend.get(c) || c.slice(3);
  const player = () => { const x = track(); return x && (x.kit || x.instrument) ? x : now()?.tracks.find((y) => y.kit) || now()?.tracks.find((y) => y.instrument) || null; };
  const base = (x) => (x.role === "bass" ? 36 : 60) + octave * 12;
  function paintHands() {
    const x = player(), key = x ? `${x.id}${x.kit || ""}${x.instrument ? octave : ""}${now().key}` : "none";
    if (hands.dataset.for === key) return; hands.dataset.for = key;
    if (!x) { hands.innerHTML = ""; return; }
    const scale = inKey(now().key);
    hands.innerHTML = `<p class="mf-label">${esc(t("Play it: {part}", { part: trackName(x) }))}</p>` + (x.kit ? `<div class="pads">${Object.entries(PADS).map(([c, d]) => `<button type="button" class="pad" data-pad="${d}"><kbd>${esc(says(c))}</kbd><span>${esc(DRUM[d])}</span></button>`).join("")}</div>`
      : `<div class="pr-piano">${KEYS.map((c, i) => { const n = base(x) + i; return `<button type="button" class="${[1, 3, 6, 8, 10].includes(n % 12) ? "black" : "white"}${scale.has(n % 12) ? " in" : ""}" data-key="${n}" aria-label="${sk.NAMES[n % 12]}"><kbd>${esc(says(c))}</kbd></button>`; }).join("")}</div><div class="beats-row"><button type="button" class="btn small quiet" data-oct="-1">${esc(t("Lower"))}</button><button type="button" class="btn small quiet" data-oct="1">${esc(t("Higher"))}</button><p class="beats-hint">${esc(t("The marked keys belong to the key of the piece."))}</p></div>`);
  }
  const lit = (el) => { if (!el) return; el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); };
  const beatPad = (d) => { const x = player(); if (x?.kit) { st.strike(x.id, d); lit($(`[data-pad="${d}"]`, hands)); } };
  const downKeys = new Map();
  const press = (n, from) => { const x = player(); if (!x?.instrument || downKeys.has(from)) return; downKeys.set(from, [x.id, n]); st.press(x.id, n); $(`[data-key="${n}"]`, hands)?.classList.add("down"); };
  const lift = (from) => { const h = downKeys.get(from); if (!h) return; downKeys.delete(from); st.release(...h); $(`[data-key="${h[1]}"]`, hands)?.classList.remove("down"); };
  on(hands, "pointerdown", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.pad) { e.preventDefault(); beatPad(b.dataset.pad); } else if (b.dataset.key) { e.preventDefault(); press(Number(b.dataset.key), `p${e.pointerId}`); } });
  for (const ev of ["pointerup", "pointercancel"]) addEventListener(ev, (e) => lift(`p${e.pointerId}`), { signal });
  on(hands, "click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.oct) { octave = Math.max(-2, Math.min(2, octave + Number(b.dataset.oct))); paintHands(); } else if (e.detail === 0 && b.dataset.pad) beatPad(b.dataset.pad); else if (e.detail === 0 && b.dataset.key) { press(Number(b.dataset.key), "enter"); setTimeout(() => lift("enter"), 300); } });
  const typing = (e) => e.target.closest?.("input:not([type=range]), textarea, select");
  const active = () => app.dataset.now === "make" && now();
  document.addEventListener("keydown", (e) => {
    if (!active() || typing(e)) return;
    const mod = e.ctrlKey || e.metaKey, take1 = () => { e.preventDefault(); e.stopPropagation(); };
    if (mod && e.code === "KeyZ") { take1(); $(e.shiftKey ? "#st-redo" : "#st-undo").click(); return; }
    if (mod || e.altKey) return;
    if (e.code === "Space" && !e.target.closest?.("button, a, summary")) { take1(); quiet(); st.toggle(); return; }
    if (pro.hidden) return;
    if ((e.key === "Delete" || e.key === "Backspace") && sel.clip) { take1(); gone(); return; }
    if (sel.clip && e.target.dataset?.clip && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { take1(); const c = clip(), cid = c.id; commit(sk.moveClip(now(), cid, c.at + (e.key === "ArrowLeft" ? -1 : 1) * (snap || 0.25))).then(() => $(`[data-clip="${CSS.escape(cid)}"]`, lanes)?.focus({ preventScroll: true })); return; }
    const x = player(); if (!x) return;
    if (x.kit && PADS[e.code]) { take1(); if (!e.repeat) beatPad(PADS[e.code]); }
    else if (x.instrument && KEYS.includes(e.code)) { take1(); if (!e.repeat) press(base(x) + KEYS.indexOf(e.code), e.code); }
  }, { signal, capture: true });
  document.addEventListener("keyup", (e) => lift(e.code), { signal });
  addEventListener("blur", () => [...downKeys.keys()].forEach(lift), { signal });

  async function rec() {
    if (mic) return mic.stop();
    if (!st.state().recording) { quiet(); say.textContent = t("Recording: play the pads or keys, turn the knobs. Press again to stop."); return st.record(); }
    const got = st.stopRecording(), any = got && [got.hits, got.notes, got.moves].some((x) => Object.keys(x).length);
    say.textContent = any ? t("Kept. Take it back with undo.") : "";
    if (any) await commit(sk.layDown(now(), got, { grid: Number($("#pr-grid-q").value) }));
  }
  on($("#pr-rec"), "click", rec);
  on($("#st-more"), "click", () => openPro(pro.hidden));
  function openPro(yes) { pro.hidden = !yes; $("#st-more").setAttribute("aria-expanded", String(yes)); $("#st-more").textContent = yes ? t("Close it up") : t("Open it up"); if (yes) { const p = now(); zoom = Math.max(3, Math.min(14, (scroller.clientWidth - 160) / p.beats)); paintPro(); paintPeaks(); pro.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }

  // ---- made before
  async function paintKept() {
    const all = ((await idb("projects", "readonly", (s) => s.getAll())) || []).sort((a, b) => b.at - a.at);
    if (signal.aborted) return;
    for (const x of all.slice(40)) idb("projects", "readwrite", (s) => s.delete(x.id));
    const list = all.filter((x) => x.id !== id).slice(0, 12);
    $("#st-past").hidden = !list.length;
    $("#st-past-list").innerHTML = list.map((x) => `<button type="button" class="chip" data-kept-p="${esc(x.id)}">${esc(x.name)}</button>`).join("");
  }
  on($("#st-past-list"), "click", async (e) => {
    const x = await idb("projects", "readonly", (s) => s.get(e.target.closest("[data-kept-p]")?.dataset.keptP || ""));
    if (!x) return;
    for (const [k, v] of x.names || []) names.set(k, v);
    try { await take(x.project, { fresh: true, id: x.id, feeling: x.feeling }); } catch (y) { fail(y); }
  });
  paintKept();
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); if (mic) mic.stop(); clearTimeout(saveTimer); keep(); st.close(); worker?.terminate(); });
  return {
    pause: () => { if (st.state().playing) st.pause(); },
    playing: () => st.state().playing,
    wish: (text) => { open("make"); q.value = text; return wish(text); },
    change, has: () => !!now(),
    remixOf: (pieces, style) => { open("make"); $("#st-mean").hidden = true; return remix(pieces, style || "faded tape", anySeed(), { fresh: true }); },
    peek: () => ({ project: now(), state: st.state(), at: st.position(), level: st.level("") }),
  };
};
