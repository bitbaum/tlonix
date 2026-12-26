// Music for reading, served from this site, that plays only when asked. The catalogue is data (data/music.json:
// each piece with its licence, source, mood, genres, region, era and whether anyone sings); the queue, the seed of
// the day, the filters and the player are @bitbaum/soundkit (js/vendor/soundkit.js). This file owns what a person
// sees, and the odds: the hour, the weather over the visitor's sky, the season and the World on screen tilt the draw
// toward a mood. Licences and sources: audio/CREDITS.txt (written from the catalogue) and every page's footer.
// what a mood, a feeling, a genre, a region or an instrument is called on the page (the names in data/music.json are the data's)
const MUSIC_WORD = { Night: t("Night"), Rain: t("Rain"), Morning: t("Morning"), Deep: t("Deep"), Classical: t("Classical"), Ambient: t("Ambient"),
  Piano: t("Piano"), Opera: t("Opera"), Choral: t("Choral"), Electronic: t("Electronic"), "Early music": t("Early music"), World: t("World"),
  Techno: t("Techno"), House: t("House"), "Drum & Bass": t("Drum & Bass"), Dubstep: t("Dubstep"), IDM: t("IDM"),
  Europe: t("Europe"), "Eastern Europe": t("Eastern Europe"), Caucasus: t("Caucasus"), "Middle East": t("Middle East"), "North Africa": t("North Africa"),
  "Sub-Saharan Africa": t("Sub-Saharan Africa"), "Central Asia": t("Central Asia"), "South Asia": t("South Asia"), "East Asia": t("East Asia"),
  "Southeast Asia": t("Southeast Asia"), "North America": t("North America"), "Latin America": t("Latin America"), Caribbean: t("Caribbean"), Oceania: t("Oceania"),
  Passionate: t("Passionate"), Psychedelic: t("Psychedelic"), Dreamlike: t("Dreamlike"), Melancholic: t("Melancholic"), Tender: t("Tender"), Serene: t("Serene"), Sacred: t("Sacred"), Vast: t("Vast"), Dark: t("Dark"), Playful: t("Playful"),
  Medieval: t("Medieval"), Renaissance: t("Renaissance"), Baroque: t("Baroque"), Romantic: t("Romantic"), Modern: t("Modern"), Contemporary: t("Contemporary"), Traditional: t("Traditional"),
  piano: t("piano"), synthesizer: t("synthesizer"), orchestra: t("orchestra"), choir: t("choir"), "string orchestra": t("string orchestra"), "string quartet": t("string quartet"), cello: t("cello"), voice: t("voice"), harp: t("harp"), organ: t("organ"), harpsichord: t("harpsichord"), celesta: t("celesta"), "wind band": t("wind band"), guqin: t("guqin"), erhu: t("erhu"), duduk: t("duduk"), viola: t("viola"), "bamboo flute": t("bamboo flute"), violin: t("violin"), sarod: t("sarod"), sitar: t("sitar"), veena: t("veena"), gamelan: t("gamelan"), "bamboo xylophone": t("bamboo xylophone"), setar: t("setar"), "low whistle": t("low whistle"), qin: t("qin"), shakuhachi: t("shakuhachi"), koto: t("koto"), kora: t("kora") };
// what each World asks of the music (after the "music" words in its manifest, worlds/<id>/manifest.json):
// the moods it favours and the genres it favours; own: the piece written for it, which the first press of play there starts (press())
const WORLD_MUSIC = {
  lake: { name: t("the Lake of stars"), moods: ["Night", "Deep"], genres: ["Piano", "Ambient"] },
  neurons: { name: t("the Neuron forest"), moods: ["Night"], genres: ["Electronic", "Ambient"] },
  cathedral: { name: t("the cathedral"), moods: ["Deep"], genres: ["Early music", "Classical"] },
  garden: { name: t("the Molecule garden"), moods: ["Morning", "Deep"], genres: ["Piano", "Ambient"] },
  forking: { name: t("the garden of forking paths"), moods: ["Night", "Deep"], genres: ["Piano", "Classical"] },
  playa: { name: "Uqbar", moods: ["Morning", "Deep"], genres: ["Ambient", "World"] },
  rotorelief: { name: t("the wheel over the sea"), moods: ["Night", "Deep"], genres: ["Ambient", "Electronic"] },
  babel: { name: t("the Library of Babel"), moods: ["Night", "Deep"], genres: ["Early music", "Classical"] },
  foundry: { name: t("the steam works"), moods: ["Night", "Deep"], genres: ["Ambient", "Electronic"] },
  brutalist: { name: t("Rain quarter"), moods: ["Rain", "Night"], genres: ["Ambient", "Electronic"] },
  village: { name: t("Hearth lane"), moods: ["Morning", "Night"], genres: ["Piano", "Classical"] },
  cyclical: { name: t("the cyclical night"), moods: ["Night", "Deep"], genres: ["Ambient", "Electronic"], own: "tlonix-the-cyclical-night" },
};

// One player for the whole visit. Soft navigation keeps this script and its <audio> alive from page to page;
// after a hard load the piece and the second it had reached come back from sessionStorage.
// The next piece is drawn by weighted chance with a seed of the day, so the draw is the same for everyone today;
// nothing repeats until everything has played. A piece chosen by hand sticks (then the list goes on in order)
// until "Surprise me". A listener can narrow by mood, region and genre, ask for instrumental music only, and send a
// piece away for good ("Not for me").
(function music() {
  let P = null, sk = null, cat = null; // the player, the package and the catalogue, once they have arrived

  // ---- the odds (the app's; soundkit only multiplies them)
  function context() {
    const sky = $(".sky")?.skyState, d = siteMoment().date, h = d.getHours() + d.getMinutes() / 60;
    const alt = sky ? sky.sunAlt : h < 6 || h > 20 ? -20 : 20;
    const time = alt < -6 ? "night" : alt < 14 ? (h < 13 ? "morning" : "evening") : "day";
    const wx = sky?.weather || "clear";
    const south = (typeof guessPlace === "function" ? guessPlace().lat : 45) < 0, m = (d.getMonth() + (south ? 6 : 0)) % 12;
    const season = m === 11 || m < 2 ? "winter" : m < 5 ? "spring" : m < 8 ? "summer" : "autumn";
    const world = WORLD_MUSIC[document.documentElement.dataset.world] || null;
    return { time, wx, season, world };
  }
  function weigh(tk, c) {
    let w = 1;
    const mood = (m, k) => { if (tk.mood === m) w *= k; };
    if (c.wx === "rain" || c.wx === "snow") mood("Rain", 3.5);
    if (c.wx === "fog" || c.wx === "cloudy") { mood("Deep", 1.6); mood("Rain", 1.6); }
    if (c.time === "night") { mood("Night", 2.6); mood("Deep", 2); }
    if (c.time === "evening") { mood("Night", 1.7); mood("Deep", 1.6); }
    if (c.time === "morning") mood("Morning", 3);
    if (c.time === "day") { mood("Morning", 1.8); mood("Rain", 1.2); }
    if (c.season === "winter") { mood("Deep", 1.3); mood("Night", 1.2); }
    if (c.season === "autumn") mood("Rain", 1.3);
    if (c.season === "spring" || c.season === "summer") mood("Morning", 1.25);
    // whoever is here reads: music to dance to seldom comes by chance, only when it is picked
    if (tk.genres?.some((g) => ["Techno", "House", "Drum & Bass", "Dubstep"].includes(g))) w *= 0.1;
    if (c.world) { if (c.world.moods.includes(tk.mood)) w *= 2; if (tk.genres?.some((g) => c.world.genres.includes(g))) w *= 2.5; if (c.world.own === tk.id) w *= 60; }
    return w;
  }
  // the quiet reason, in a few words, naming only what tilted the odds toward this piece
  function reason(tk, c) {
    if (c.world && (c.world.moods.includes(tk.mood) || tk.genres?.some((g) => c.world.genres.includes(g)))) return t("for {world}", { world: c.world.name });
    const at = { night: t("at night"), evening: t("in the evening"), morning: t("in the morning"), day: t("by day") }[c.time];
    if (tk.mood === "Rain" && (c.wx === "rain" || c.wx === "snow")) return c.wx === "rain" ? t("for rain {at}", { at }) : t("for snow {at}", { at });
    if ((tk.mood === "Deep" || tk.mood === "Rain") && (c.wx === "fog" || c.wx === "cloudy")) return c.wx === "fog" ? t("for a foggy sky {at}", { at }) : t("for a grey sky {at}", { at });
    if (tk.mood === "Night" && (c.time === "night" || c.time === "evening")) return c.season === "winter" ? t("for a winter night") : c.time === "night" ? t("for the night") : t("for the evening");
    if (tk.mood === "Deep" && c.time === "night") return t("for the deep of the night");
    if (tk.mood === "Morning" && (c.time === "morning" || c.time === "day")) {
      if (c.time === "day") return t("for the day");
      return { spring: t("for a spring morning"), summer: t("for a summer morning"), autumn: t("for an autumn morning"), winter: t("for a winter morning") }[c.season] || t("in the morning");
    }
    return t("by chance");
  }

  // ---- the pill: a corner of every page holds play, next and the library, with a hairline of progress.
  // Drawn at once (the Worlds bar moves it into its slot as it loads); filled when the catalogue arrives.
  document.body.insertAdjacentHTML("beforeend", `
<div class="mpill" data-fc-avoid hidden>
  <button type="button" class="mp-play" aria-pressed="false"><svg class="ic i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.5 12z"/></svg><svg class="ic i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12"/></svg><span class="sr">${esc(t("Music"))}</span></button>
  <button type="button" class="mp-next" aria-label="${esc(t("Next piece (N)"))}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5 14 12l-7.5 5.5zM17.5 6.5v11"/></svg></button>
  <button type="button" class="mp-name" aria-expanded="false" aria-controls="music-lib"><svg class="ic i-lib" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h10M5 12h10M5 17h6M18 6v9.5"/><circle cx="16.3" cy="16" r="1.8"/></svg><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="mp-title"></span></button>
  <i class="mp-prog" aria-hidden="true"></i>
</div>
<div class="mlib" id="music-lib" role="dialog" aria-label="${esc(t("Music"))}" hidden>
  <div class="ml-head">
    <div class="ml-row">
      <button type="button" class="ml-play" aria-pressed="false" aria-label="${esc(t("Play (M)"))}"><svg class="ic i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.5 12z"/></svg><svg class="ic i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12"/></svg></button>
      <p class="ml-now"><span class="ml-line"><span class="ml-run"><b class="ml-title"></b><span class="ml-by"></span></span></span></p>
      <span class="ml-time" aria-hidden="true">0:00 / 0:00</span>
    </div>
    <div class="ml-bar" role="slider" tabindex="0" aria-label="${esc(t("Position in the piece"))}" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><i class="ml-fill"></i><i class="ml-knob"></i></div>
    <div class="ml-meta"><span class="ml-credit"></span><button type="button" class="ml-gbtn" aria-expanded="false" aria-controls="ml-genres"><span class="ml-glabel">${esc(t("Filter"))}</span><span class="ml-gsel">${esc(t("Surprise me"))}</span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button></div>
    <div class="ml-genres" id="ml-genres" role="group" aria-label="${esc(t("Filter"))}" hidden></div>
  </div>
  <div class="ml-list"></div>
  <p class="ml-foot"></p>
</div>`);
  const pill = $(".mpill"), lib = $("#music-lib"), bar = $(".ml-bar", lib), filters = $("#ml-genres", lib);
  const word = (w) => MUSIC_WORD[w] || w;

  const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function paintTime(at = P.position()) {
    const dur = P.duration(), p = dur ? Math.min(1, at / dur) : 0;
    pill.style.setProperty("--p", p.toFixed(4)); lib.style.setProperty("--p", p.toFixed(4));
    $(".ml-time", lib).textContent = `${clock(at)} / ${clock(dur)}`;
    bar.setAttribute("aria-valuemax", String(Math.round(dur))); bar.setAttribute("aria-valuenow", String(Math.round(at)));
    bar.setAttribute("aria-valuetext", `${clock(at)} of ${clock(dur)}`);
  }
  function seek(to) { P.seek(to); paintTime(Math.max(0, Math.min(P.duration() - 0.5, to))); }

  const RIGHTS_LABEL = { pd: t("Public domain"), cc0: t("Public domain dedication"), by: t("Free with attribution"), "by-sa": t("Free with share-alike") };
  const rightsLabel = (tk) => { const p = sk.parseLicence(tk.licence.id); return RIGHTS_LABEL[p.family] || p.label; };
  const licence = (tk) => `<a href="${esc(sk.licenceUrl(tk.licence))}">${esc(rightsLabel(tk))}</a>`;
  const credit = (tk) => `${esc(tk.composer)}${tk.performer && tk.performer !== tk.composer ? `, ${esc(t("played by {name}", { name: tk.performer }))}` : ""} · ${licence(tk)} · <a href="${esc(tk.source)}">${esc(t("source"))}</a>`;
  const by = (tk) => tk.performer || tk.composer || "";
  // a title too long for its row stays on one line; hovering it lets it run past, once, slowly
  function fit() {
    const line = $(".ml-line", lib), run = $(".ml-run", lib);
    const over = Math.max(0, run.scrollWidth - line.clientWidth);
    line.classList.toggle("long", over > 2);
    line.style.setProperty("--over", `${-over}px`);
    line.style.setProperty("--run", `${Math.max(4, over / 28)}s`);
  }
  // the listener's narrowing, in words: "Night, East Asia" or "Surprise me"
  function summary(sel) {
    const parts = [...(sel.vibe || []), ...(sel.mood || []), ...(sel.region || []), ...(sel.genre || [])].map(word);
    if (sel.instrumental?.length) parts.push(t("Instrumental only"));
    return parts.length ? parts.join(", ") : t("Surprise me");
  }
  function paint() {
    if (!P) return;
    const tk = P.track(), on = P.playing(), q = P.queue(), sel = P.selection(), given = P.list().length === 1 && tk.id === ownPiece();
    const why = given ? reason(tk, context()) : q.why, manual = q.manual && !given;
    $$("[data-player]").forEach((p) => {
      p.hidden = false;
      const play = $(".pl-play", p), name = $(".pl-name", p), cr = $(".pl-credit", p);
      play.setAttribute("aria-pressed", String(on));
      play.setAttribute("aria-label", on ? t("Pause (M): {title}, {composer}", tk) : t("Play (M): {title}, {composer}", tk));
      p.classList.toggle("on", on);
      if (name) name.textContent = tk.title;
      if (cr) cr.innerHTML = credit(tk);
    });
    pill.hidden = false; // always there, in every state: one tap for sound, one for silence
    pill.classList.toggle("on", on);
    $(".mp-play", pill).setAttribute("aria-pressed", String(on));
    $(".mp-play .sr", pill).textContent = on ? t("Pause (M): {title}", tk) : t("Play (M): {title}", tk);
    $(".mp-title", pill).textContent = by(tk) ? `${tk.title} · ${by(tk)}` : tk.title;
    $(".mp-name", pill).setAttribute("aria-label", why && !manual ? t("All the music. Now: {title}, {why}", { title: tk.title, why }) : t("All the music. Now: {title}", tk));
    $(".ml-title", lib).textContent = tk.title;
    $(".ml-by", lib).textContent = by(tk) ? ` · ${by(tk)}` : "";
    $(".ml-credit", lib).innerHTML = credit(tk) + (manual ? ` · ${esc(t("your choice"))}` : why ? ` · ${esc(why)}` : "") + ` · <button type="button" class="ml-hide">${esc(t("Not for me"))}</button>`;
    $(".ml-play", lib).setAttribute("aria-label", on ? t("Pause (M): {title}", tk) : t("Play (M): {title}", tk));
    $(".ml-play", lib).setAttribute("aria-pressed", String(on));
    $(".ml-gsel", lib).textContent = summary(sel);
    if (!lib.hidden) fit();
    // each choice says how many pieces it would leave; one that would leave none is shown but cannot be pressed
    const counts = sk.selectionCounts(cat, sel);
    $$("[data-f]", filters).forEach((b) => {
      const pressed = !!sel[b.dataset.f]?.includes(b.dataset.v);
      b.setAttribute("aria-pressed", String(pressed));
      const n = b.dataset.f === "instrumental" ? sk.selectTracks(cat, { ...sel, instrumental: ["1"] }).length : counts[b.dataset.f]?.[b.dataset.v] ?? 0;
      b.disabled = !pressed && n === 0;
    });
    $(".ml-surprise", lib).setAttribute("aria-pressed", String(!sk.isNarrowed(sel) && !manual));
    const allowed = new Set(sk.selectTracks(cat, sel).map((x) => x.id)), hidden = new Set(q.hidden);
    const all = !allowed.size; // a narrowing that leaves nothing plays everything, and shows everything
    $$("[data-track]", lib).forEach((b) => {
      const id = b.dataset.track, me = id === tk.id;
      b.closest("li").hidden = !all && !allowed.has(id);
      b.classList.toggle("cur", me); b.classList.toggle("on", me && on); b.classList.toggle("away", hidden.has(id));
      if (me) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
    $$(".ml-list section", lib).forEach((s) => { s.hidden = !$$("li:not([hidden])", s).length; });
    paintTime();
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: tk.title, artist: tk.composer, album: tk.performer || "" });
  }

  // Play or pause. In a World with a piece of its own, the first press starts that piece, whatever was paused before;
  // after it the draw goes on as ever. Music already playing is left alone, and so is a listener who sent the piece
  // away, narrowed it out, or has already pressed play in this World.
  let met = false;
  document.addEventListener("tlonix:world", () => { met = !!P?.playing(); });
  const ownPiece = () => WORLD_MUSIC[document.documentElement.dataset.world]?.own;
  function press() {
    const own = ownPiece();
    if (own && !met && !P.playing() && !P.queue().hidden.includes(own) && P.pool().some((tk) => tk.id === own)) {
      if (P.track().id === own) P.play(); else P.setList([own]);
    } else P.toggle();
    met = true;
  }

  // every player on every page, now and after soft navigation, through one listener
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button");
    if (!b || !P) return;
    if (b.matches("[data-player] .pl-play, .mp-play, .ml-play")) press();
    else if (b.matches("[data-player] .pl-next, .mp-next")) P.next();
    else if (b.matches("[data-track]")) { met = true; if (P.queue().hidden.includes(b.dataset.track)) P.unhide(b.dataset.track); P.pick(b.dataset.track); }
    else if (b.matches("[data-f]")) P.setSelection(sk.toggle(P.selection(), b.dataset.f, b.dataset.v));
    else if (b.matches(".ml-surprise")) { P.setSelection({}); P.surprise(); }
    else if (b.matches(".ml-hide")) P.hide();
    else if (b.matches(".mp-name, .pl-lib")) setLib(lib.hidden, b);
    else if (b.matches(".ml-gbtn")) { filters.hidden = !filters.hidden; b.setAttribute("aria-expanded", String(!filters.hidden)); }
  });
  // the progress line: click or drag anywhere on it
  let dragging = false;
  const at = (e) => { const r = bar.getBoundingClientRect(); return (Math.min(r.width, Math.max(0, e.clientX - r.left)) / (r.width || 1)) * P.duration(); };
  bar.addEventListener("pointerdown", (e) => { if (!P) return; dragging = true; bar.setPointerCapture(e.pointerId); paintTime(at(e)); });
  bar.addEventListener("pointermove", (e) => { if (dragging) paintTime(at(e)); });
  bar.addEventListener("pointerup", (e) => { if (!dragging) return; dragging = false; seek(at(e)); });
  bar.addEventListener("pointercancel", () => { dragging = false; if (P) paintTime(); });
  let opener = null;
  function setLib(open, from) {
    lib.hidden = !open;
    if (open) opener = from;
    $$('[aria-controls="music-lib"]').forEach((b) => b.setAttribute("aria-expanded", String(open)));
    lib.classList.toggle("from-dock", open && !!from?.closest(".dock"));
    if (open) { paint(); ($(".cur", lib) || $("button", lib)).focus({ preventScroll: true }); }
  }
  document.addEventListener("pointerdown", (e) => { if (!lib.hidden && !lib.contains(e.target) && !e.target.closest('[aria-controls="music-lib"]')) setLib(false); });
  lib.addEventListener("keydown", (e) => { if (e.key === "Escape") { setLib(false); opener?.focus(); } });
  // with the player in focus, the arrows move ten seconds (and Home/End to the ends of the line)
  document.addEventListener("keydown", (e) => {
    if (!P || e.metaKey || e.ctrlKey || e.altKey || !e.target.closest?.(".mpill, #music-lib, [data-player]") || e.target.closest("input, select, textarea")) return;
    const k = e.key, onBar = e.target === bar;
    if (k === "ArrowLeft" || k === "ArrowRight" || (onBar && (k === "ArrowUp" || k === "ArrowDown" || k === "Home" || k === "End"))) {
      e.preventDefault(); e.stopImmediatePropagation();
      const p = P.position();
      seek(k === "Home" ? 0 : k === "End" ? P.duration() : p + (k === "ArrowRight" || k === "ArrowUp" ? 10 : -10));
    }
  }, true);
  // M plays or pauses, N skips, wherever the reader is, unless they are typing
  document.addEventListener("keydown", (e) => {
    if (!P || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (e.key === "m" || e.key === "M") { e.preventDefault(); press(); }
    else if ((e.key === "n" || e.key === "N") && P.started()) { e.preventDefault(); P.next(); }
  });

  // ---- the catalogue arrives: the library, the filters, the player
  const store = (name) => { try { return window[name]; } catch { return null; } };
  // before soundkit the site kept its own keys; a listener's genres and a visit in progress carry over once
  function carryOver(session, local) {
    try {
      if (local && !local.getItem("tlonix:prefs")) {
        const g = JSON.parse(local.getItem("tlonix-genres") || "[]");
        if (g.length) local.setItem("tlonix:prefs", JSON.stringify({ selection: { genre: g } }));
      }
      local?.removeItem("tlonix-genres");
      const v = JSON.parse(session?.getItem("tlonix-music") || "null");
      if (v && !session.getItem("tlonix:visit")) session.setItem("tlonix:visit", JSON.stringify({ current: v.file, t: v.t, started: v.started, playing: v.playing, manual: v.manual, step: v.step, played: v.played, why: v.why }));
      session?.removeItem("tlonix-music");
    } catch { /* storage may be off */ }
  }
  function build() {
    const used = sk.usedValues(cat);
    const list = $("[data-music-credits]"), count = $("[data-music-count]");
    if (count) count.textContent = String(cat.tracks.length);
    if (list) list.innerHTML = cat.tracks.map((tk) => `<li>${esc(tk.title)}, ${esc(tk.composer)}${tk.performer ? `; ${esc(t("played by {name}", { name: tk.performer }))}` : ""}; ${licence(tk)}, <a href="${esc(tk.source)}">${esc(t("source"))}</a></li>`).join("");
    const group = (f, label, values) => values.length > 1 ? `<div class="ml-fgroup" role="group" aria-label="${esc(label)}"><span class="label">${esc(label)}</span>${values.map((v) => `<button type="button" class="chip" data-f="${f}" data-v="${esc(v)}" aria-pressed="false">${esc(word(v))}</button>`).join("")}</div>` : "";
    filters.innerHTML = group("vibe", t("Feeling"), used.vibes) + group("mood", t("Mood"), used.moods) + group("region", t("Region"), used.regions) + group("genre", t("Genre"), used.genres)
      + `<div class="ml-fgroup">${cat.tracks.some((x) => x.vocals) ? `<button type="button" class="chip" data-f="instrumental" data-v="1" aria-pressed="false">${esc(t("Instrumental only"))}</button>` : ""}<button type="button" class="chip ml-surprise" aria-pressed="false">${esc(t("Surprise me"))}</button></div>`;
    $(".ml-list", lib).innerHTML = used.moods.map((m) => {
      const items = cat.tracks.filter((tk) => tk.mood === m);
      return `<section><h3 class="label">${esc(word(m))}</h3><ul>${items.map((tk) => `<li><button type="button" data-track="${esc(tk.id)}"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><b>${esc(tk.title)}</b><small>${esc(tk.composer)}${tk.performer && tk.performer !== tk.composer ? ` · ${esc(tk.performer)}` : ""}</small></button></li>`).join("")}</ul></section>`;
    }).join("");
    $(".ml-foot", lib).innerHTML = t("{n} recordings free to share, each with its source: {page} · {credits}. Keys: {m} play or pause, {next} next, {arrows} ten seconds.", { n: cat.tracks.length, page: `<a href="${esc(local("music.html"))}">${esc(t("Klangy"))}</a>`, credits: `<a href="audio/CREDITS.txt">${esc(t("credits"))}</a>`, m: "<kbd>M</kbd>", next: "<kbd>N</kbd>", arrows: "<kbd>←</kbd> <kbd>→</kbd>" });
  }
  let resolveReady;
  window.TlonixSound = { ready: new Promise((r) => { resolveReady = r; }) };
  function start() {
    const session = store("sessionStorage"), local = store("localStorage");
    carryOver(session, local);
    // the moment is read once per draw, not once per piece weighed
    let ctx = null, ctxAt = 0;
    const now = () => { const n = performance.now(); if (!ctx || n - ctxAt > 1000) { ctx = context(); ctxAt = n; } return ctx; };
    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    // what this listener likes: learned from what is played, kept in this browser, sent nowhere
    const taste = sk.tasteStore(local, "tlonix:taste"), rec = sk.recommender(cat.tracks);
    let odds = null, oddsAt = -1;
    const likes = (tk) => { const n = performance.now(); if (!odds || n - oddsAt > 1000) { const q = P?.queue(); odds = rec.odds(taste.all(), { liked: q?.liked, hidden: q?.hidden }); oddsAt = n; } return odds(tk); };
    P = sk.createPlayer({
      catalogue: cat, audio, key: "tlonix", session, local,
      src: (tk) => `audio/${tk.id}.mp3`,
      now: () => siteMoment().date,
      weight: (tk) => weigh(tk, now()) * likes(tk),
      reason: (tk) => reason(tk, now()),
      order: () => $$("[data-track]", lib).map((b) => b.dataset.track),
    });
    P.cue(); // the piece named at first is the one the first press plays
    build();
    resolveReady({ P, sk, cat, audio, word, rightsLabel, licence, credit, clock, seek, taste, rec, moment: (tk) => weigh(tk, now()) });
    // a piece counts when it is left: how much of it was really heard, jumps not included
    let on = null;
    const listen = (e) => {
      const tk = P.track(), at = P.position();
      if (on && on.id !== tk.id) { if (!on.told) tell(); on = null; }
      on ??= { id: tk.id, of: tk.seconds, heard: 0, at, chosen: P.queue().manual && !P.list().length };
      if (e === "time") { const d = at - on.at; if (d > 0 && d < 1.5) on.heard += d; on.at = at; }
    };
    const tell = () => { taste.played(on.id, { heard: on.heard, of: on.of, chosen: on.chosen && on.heard >= 5, day: sk.dayNumber(siteMoment().date) }); on.told = true; };
    addEventListener("pagehide", () => { if (on && !on.told && on.heard > 0.7 * on.of) tell(); });
    P.subscribe(listen);
    P.subscribe((e) => {
      if (e === "time") { if (!dragging) paintTime(); }
      else if (e === "loading") pill.classList.add("loading");
      else if (e === "ready") pill.classList.remove("loading");
      else { if (e === "error") pill.classList.remove("loading"); paint(); }
    });
    if ("mediaSession" in navigator) {
      navigator.mediaSession.setActionHandler("play", () => P.play());
      navigator.mediaSession.setActionHandler("pause", () => audio.pause());
      navigator.mediaSession.setActionHandler("nexttrack", () => P.next(true));
      navigator.mediaSession.setActionHandler("previoustrack", () => P.previous());
      try { navigator.mediaSession.setActionHandler("seekto", (d) => seek(d.seekTime)); } catch { /* older browsers */ }
    }
    addEventListener("pagehide", () => P.save());
    onPage((signal) => {
      paint();
      // on the first page the dock already holds the music: the pill waits until the dock scrolls away
      const dock = $(".dock");
      document.body.classList.remove("dock-away"); // hidden until the dock is known to be gone, so the two never stand together
      if (!dock) return;
      const io = new IntersectionObserver(([e]) => document.body.classList.toggle("dock-away", !e.isIntersecting));
      io.observe(dock);
      signal.addEventListener("abort", () => io.disconnect());
    });
    // a hard load in the middle of a piece: go on from where it was, if the browser lets us without a tap
    if (P.wasPlaying()) P.play();
  }
  Promise.all([
    import(new URL("js/vendor/soundkit.js", document.baseURI).href),
    fetch(new URL("data/music.json", document.baseURI)).then((r) => { if (!r.ok) throw new Error(`data/music.json: ${r.status}`); return r.json(); }),
    // the measurements make sets and likeness better; the music plays without them
    fetch(new URL("data/music-sound.json", document.baseURI)).then((r) => r.ok ? r.json() : null).catch(() => null),
  ]).then(([kit, data, sound]) => { sk = kit; cat = sk.defineCatalogue(data); if (sound) cat = sk.withSound(cat, sound.tracks); start(); }).catch((e) => window.reportError?.(e));
})();
