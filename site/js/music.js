// Music for reading, served from this site, that plays only when asked. Grouped by mood; the daily order
// is the same for everyone that day. Licences and sources: audio/CREDITS.txt and every page's footer.
const TRACKS = [
  { file: "bach-goldberg-aria", title: "Goldberg Variations: Aria", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Morning", seconds: 298 },
  { file: "satie-gymnopedie-1", title: "Gymnopédie No. 1", composer: "Erik Satie", performer: "Robin Alciatore (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg", mood: "Rain", seconds: 181 },
  { file: "chopin-nocturne-op9-2", title: "Nocturne in E-flat major, Op. 9 No. 2", composer: "Frédéric Chopin", performer: "Frank Lévy (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac", mood: "Night", seconds: 270 },
  { file: "debussy-clair-de-lune", title: "Clair de lune", composer: "Claude Debussy", performer: "Laurens Goedhart", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg", mood: "Night", seconds: 303 },
  { file: "bach-wtc-prelude-1", title: "Prelude in C major, BWV 846", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/bach-well-tempered-clavier-book-1", mood: "Morning", seconds: 162 },
  { file: "satie-gnossienne-1", title: "Gnossienne No. 1", composer: "Erik Satie", performer: "La Pianista", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/", source: "https://commons.wikimedia.org/wiki/File:Satie_-_Gnossienne_1.ogg", mood: "Night", seconds: 218 },
  { file: "chopin-nocturne-op37-1", title: "Nocturne in G minor, Op. 37 No. 1", composer: "Frédéric Chopin", performer: "Constantin Stephan (Musopen)", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin-_Nocturne_op._37_no._1.ogg", mood: "Deep", seconds: 321 },
  { file: "debussy-arabesque-1", title: "Arabesque No. 1", composer: "Claude Debussy", performer: "Patrizia Prati", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", source: "https://commons.wikimedia.org/wiki/File:Claude_Debussy_-_Premi%C3%A8re_Arabesque_-_Patrizia_Prati.ogg", mood: "Morning", seconds: 291 },
  { file: "bach-goldberg-variation-13", title: "Goldberg Variations: Variation 13", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Rain", seconds: 254 },
  { file: "bach-goldberg-variation-15", title: "Goldberg Variations: Variation 15 (Canone alla Quinta)", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Deep", seconds: 273 },
  { file: "bach-goldberg-variation-21", title: "Goldberg Variations: Variation 21 (Canone alla Settima)", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Night", seconds: 235 },
  { file: "bach-wtc-prelude-8", title: "Prelude in E-flat minor, BWV 853", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/bach-well-tempered-clavier-book-1", mood: "Night", seconds: 238 },
  { file: "chopin-nocturne-op72-1", title: "Nocturne in E minor, Op. 72 No. 1", composer: "Frédéric Chopin", performer: "Luke Faulkner (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._19_in_E_minor,_Op._72_No._1_(Luke_Faulkner).flac", mood: "Night", seconds: 270 },
  { file: "chopin-nocturne-op27-1", title: "Nocturne in C-sharp minor, Op. 27 No. 1", composer: "Frédéric Chopin", performer: "Luke Faulkner (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._7_in_C-sharp_minor,_Op._27_No._1_(Luke_Faulkner).flac", mood: "Deep", seconds: 345 },
  { file: "chopin-nocturne-c-sharp-minor", title: "Nocturne in C-sharp minor, B. 49 (Lento con gran espressione)", composer: "Frédéric Chopin", performer: "Frank Lévy (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._20_in_C-sharp_minor,_B._49_(Frank_Levy).flac", mood: "Rain", seconds: 222 },
  { file: "chopin-prelude-op28-15", title: "Prelude in D-flat major, Op. 28 No. 15 (\"Raindrop\")", composer: "Frédéric Chopin", performer: "Ivan Ilić", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:Ivan_Ili%C4%87-Chopin_-_Prelude_no._15_in_D_flat_major.ogg", mood: "Rain", seconds: 264 },
  { file: "debussy-cathedrale-engloutie", title: "La Cathédrale engloutie", composer: "Claude Debussy", performer: "Ivan Ilić", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:La_Cath%C3%A9drale_engloutie_-_Claude_Debussy_-_performed_by_Ivan_Ilic.ogg", mood: "Deep", seconds: 325 },
  { file: "debussy-danse-sacree", title: "Danse sacrée", composer: "Claude Debussy", performer: "United States Marine Chamber Orchestra; Karen Grimsey, harp", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Danse_Sacr%C3%A9e.ogg", mood: "Morning", seconds: 290 },
  { file: "grieg-morning-mood", title: "Peer Gynt Suite No. 1: Morning Mood", composer: "Edvard Grieg", performer: "Musopen Symphony", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_I._Morning_Mood_(Musopen_Symphony).flac", mood: "Morning", seconds: 228 },
  { file: "grieg-holberg-air", title: "Holberg Suite, Op. 40: Air", composer: "Edvard Grieg", performer: "United States Marine Chamber Orchestra", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Grieg's_Suite_for_Strings,_Op._40,_%22From_Holberg%E2%80%99s_Time%22_-_IV._Air_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3", mood: "Rain", seconds: 317 },
  { file: "schubert-sonata-d664-andante", title: "Piano Sonata in A major, D. 664: Andante", composer: "Franz Schubert", performer: "Paul Pitman (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Schubert_-_Piano_Sonata_No._13_in_A_major,_D664_-_II._Andante_(Paul_Pitman).flac", mood: "Morning", seconds: 289 },
  { file: "suk-meditation", title: "Meditation on the Old Czech Chorale \"St Wenceslas\", Op. 35a", composer: "Josef Suk", performer: "Musopen String Quartet", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Suk_-_Meditation_on_the_Old_Czech_Chorale_Saint_Wenceslas,_Op._35a_(Musopen_String_Quartet).flac", mood: "Deep", seconds: 405 },
  { file: "scott-buckley-sleep", title: "Sleep", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/sleep/", mood: "Night", seconds: 181 },
  { file: "scott-buckley-she-moved-mountains", title: "She Moved Mountains", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/she-moved-mountains/", mood: "Night", seconds: 306 },
  { file: "scott-buckley-the-long-dark", title: "The Long Dark", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/the-long-dark/", mood: "Deep", seconds: 438 },
  { file: "scott-buckley-petrichor", title: "Petrichor", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/petrichor/", mood: "Rain", seconds: 269 },
  { file: "scott-buckley-tears-in-rain", title: "Tears in Rain", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/tears-in-rain/", mood: "Rain", seconds: 335 },
  { file: "scott-buckley-borealis", title: "Borealis", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/borealis/", mood: "Morning", seconds: 389 },
  { file: "scott-buckley-hymn-to-the-dawn", title: "Hymn to the Dawn", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/hymn-to-the-dawn/", mood: "Morning", seconds: 417 },
  { file: "chris-zabriskie-candlepower", title: "Candlepower", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/divider/", mood: "Deep", seconds: 335 },
  { file: "chris-zabriskie-cylinder-five", title: "Cylinder Five", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/cylinders/", mood: "Night", seconds: 174 },
  { file: "chris-zabriskie-cylinder-four", title: "Cylinder Four", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/cylinders/", mood: "Deep", seconds: 177 },
  { file: "lee-rosevere-cloudloop", title: "Cloudloop", composer: "Lee Rosevere", performer: "Lee Rosevere", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://archive.org/details/leerosevere_musicforpodcasts_6", mood: "Morning", seconds: 296 },
  { file: "lee-rosevere-decompress", title: "Decompress", composer: "Lee Rosevere", performer: "Lee Rosevere", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://archive.org/details/leerosevere_musicforpodcasts_5", mood: "Rain", seconds: 240 },
];
const MOODS = ["Night", "Rain", "Morning", "Deep"];

// One player for the whole visit. Soft navigation keeps this script and its <audio> alive from page to page;
// after a hard load the piece and the second it had reached come back from sessionStorage.
(function music() {
  const list = $("[data-music-credits]");
  const count = $("[data-music-count]");
  if (count) count.textContent = String(TRACKS.length);
  if (list) list.innerHTML = TRACKS.map((t) => `<li>${esc(t.title)}, ${esc(t.composer)}; played by ${esc(t.performer)}; <a href="${t.licenceUrl}">${esc(t.licence)}</a>, <a href="${t.source}">source</a></li>`).join("");
  const audio = new Audio();
  audio.preload = "none";
  const KEY = "tlonix-music";

  const d = siteMoment().date, day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  // today's order: the same for everyone today, different tomorrow
  const daily = TRACKS.map((t, i) => i);
  let seed = (Math.imul(day, 2654435761) >>> 0) || 1;
  for (let i = daily.length - 1; i > 0; i--) { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; const j = seed % (i + 1); [daily[i], daily[j]] = [daily[j], daily[i]]; }

  let cur = daily[0], resumeAt = 0, shuffle = false, started = false, wasPlaying = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    const i = saved ? TRACKS.findIndex((t) => t.file === saved.file) : -1;
    if (i >= 0) { cur = i; resumeAt = saved.t || 0; shuffle = !!saved.shuffle; started = !!saved.started; wasPlaying = !!saved.playing; }
  } catch { /* storage may be off: today's first piece */ }
  const track = () => TRACKS[cur];
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify({ file: track().file, t: audio.currentTime || resumeAt, shuffle, started, playing: !audio.paused })); } catch { /* not kept */ }
  }

  // ---- the pill: whenever music has been started, a corner of every page holds pause and next
  document.body.insertAdjacentHTML("beforeend", `
<div class="mpill" data-fc-avoid hidden>
  <button type="button" class="mp-play" aria-pressed="false"><svg class="ic i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.5 12z"/></svg><svg class="ic i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12"/></svg><span class="sr">Music</span></button>
  <button type="button" class="mp-name" aria-expanded="false" aria-controls="music-lib"><svg class="ic i-lib" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h10M5 12h10M5 17h6M18 6v9.5"/><circle cx="16.3" cy="16" r="1.8"/></svg><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="mp-title"></span></button>
  <button type="button" class="mp-next" aria-label="Next piece (N)"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5 14 12l-7.5 5.5zM17.5 6.5v11"/></svg></button>
</div>
<div class="mlib" id="music-lib" role="dialog" aria-label="Music" hidden>
  <div class="ml-head">
    <p class="ml-now"><span class="label">Playing</span><b class="ml-title"></b><span class="ml-credit"></span></p>
    <div class="ml-ctl">
      <button type="button" class="ml-play btn small" aria-pressed="false">Play</button>
      <button type="button" class="ml-shuffle btn small" aria-pressed="false">Shuffle</button>
      <button type="button" class="ml-today btn small">Today's order</button>
    </div>
  </div>
  <div class="ml-list">${MOODS.map((m) => {
    const items = TRACKS.map((t, i) => [t, i]).filter(([t]) => t.mood === m);
    return items.length ? `<section><h3 class="label">${m}</h3><ul>${items.map(([t, i]) => `<li><button type="button" data-track="${i}"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><b>${esc(t.title)}</b><small>${esc(t.composer)}${t.performer && t.performer !== t.composer ? ` · ${esc(t.performer)}` : ""}</small></button></li>`).join("")}</ul></section>` : "";
  }).join("")}</div>
  <p class="ml-foot">${TRACKS.length} recordings we may share, each with its licence: <a href="audio/CREDITS.txt">credits</a>. Keys: <kbd>M</kbd> play or pause, <kbd>N</kbd> next.</p>
</div>`);
  const pill = $(".mpill"), lib = $("#music-lib");

  const credit = (t) => `${esc(t.composer)}${t.performer && t.performer !== t.composer ? `, played by ${esc(t.performer)}` : ""} · <a href="${t.licenceUrl}">${esc(t.licence)}</a> · <a href="${t.source}">source</a>`;
  function paint() {
    const t = track(), on = !audio.paused;
    $$("[data-player]").forEach((p) => {
      p.hidden = false;
      const play = $(".pl-play", p), name = $(".pl-name", p), cr = $(".pl-credit", p);
      play.setAttribute("aria-pressed", String(on));
      play.setAttribute("aria-label", `${on ? "Pause" : "Play"} (M): ${t.title}, ${t.composer}`);
      p.classList.toggle("on", on);
      if (name) name.textContent = t.title;
      if (cr) cr.innerHTML = credit(t);
    });
    pill.hidden = false; // always there, in every state: one tap for sound, one for silence
    pill.classList.toggle("on", on);
    $(".mp-play", pill).setAttribute("aria-pressed", String(on));
    $(".mp-play .sr", pill).textContent = `${on ? "Pause" : "Play"} (M): ${t.title}`;
    $(".mp-title", pill).textContent = t.title;
    $(".mp-name", pill).setAttribute("aria-label", `All the music. Now: ${t.title}`);
    $(".ml-title", lib).textContent = t.title;
    $(".ml-credit", lib).innerHTML = credit(t);
    $(".ml-play", lib).textContent = on ? "Pause" : "Play";
    $(".ml-play", lib).setAttribute("aria-pressed", String(on));
    $(".ml-shuffle", lib).setAttribute("aria-pressed", String(shuffle));
    $$("[data-track]", lib).forEach((b) => { const me = +b.dataset.track === cur; b.classList.toggle("cur", me); b.classList.toggle("on", me && on); if (me) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.composer, album: t.performer || "" });
  }
  let raf;
  function fade(to, done) {
    cancelAnimationFrame(raf);
    const from = audio.volume, t0 = performance.now(), dur = 1200;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      audio.volume = Math.min(1, Math.max(0, from + (to - from) * k));
      if (k < 1) raf = requestAnimationFrame(step); else done?.();
    };
    raf = requestAnimationFrame(step);
  }
  function load(i) {
    cur = i; resumeAt = 0;
    audio.src = `audio/${track().file}.mp3`;
  }
  function play() {
    if (!audio.src) {
      audio.src = `audio/${track().file}.mp3`;
      if (resumeAt) audio.addEventListener("loadedmetadata", () => { audio.currentTime = resumeAt; resumeAt = 0; }, { once: true });
    }
    started = true;
    audio.volume = 0;
    return audio.play().then(() => fade(0.7)).catch(paint);
  }
  function toggle() { if (audio.paused) play(); else fade(0, () => audio.pause()); }
  function nextIndex() {
    if (shuffle && TRACKS.length > 1) { let j; do j = Math.floor(Math.random() * TRACKS.length); while (j === cur); return j; }
    return daily[(daily.indexOf(cur) + 1) % daily.length];
  }
  function next(keepPlaying) { load(nextIndex()); if (keepPlaying) play(); else paint(); save(); }
  function pick(i) { load(i); play(); save(); }

  // every player on every page, now and after soft navigation, through one listener
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button");
    if (!b) return;
    if (b.matches("[data-player] .pl-play, .mp-play, .ml-play")) toggle();
    else if (b.matches("[data-player] .pl-next, .mp-next")) next(!audio.paused);
    else if (b.matches("[data-track]")) pick(+b.dataset.track);
    else if (b.matches(".ml-shuffle")) { shuffle = !shuffle; paint(); save(); }
    else if (b.matches(".ml-today")) { shuffle = false; pick(daily[0]); }
    else if (b.matches(".mp-name, .pl-lib")) setLib(lib.hidden, b);
  });
  let opener = null;
  function setLib(open, from) {
    lib.hidden = !open;
    if (open) opener = from;
    $$('[aria-controls="music-lib"]').forEach((b) => b.setAttribute("aria-expanded", String(open)));
    lib.classList.toggle("from-dock", open && !!from?.closest(".dock"));
    if (open) ($(".cur", lib) || $("button", lib)).focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", (e) => { if (!lib.hidden && !lib.contains(e.target) && !e.target.closest('[aria-controls="music-lib"]')) setLib(false); });
  lib.addEventListener("keydown", (e) => { if (e.key === "Escape") { setLib(false); opener?.focus(); } });
  // M plays or pauses, N skips, wherever the reader is, unless they are typing
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (e.key === "m" || e.key === "M") { e.preventDefault(); toggle(); }
    else if ((e.key === "n" || e.key === "N") && started) { e.preventDefault(); next(!audio.paused); }
  });
  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", play);
    navigator.mediaSession.setActionHandler("pause", () => audio.pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => next(true));
  }
  audio.addEventListener("play", () => { paint(); save(); });
  audio.addEventListener("pause", () => { paint(); save(); });
  audio.addEventListener("ended", () => next(true));
  audio.addEventListener("waiting", () => pill.classList.add("loading"));
  audio.addEventListener("playing", () => pill.classList.remove("loading"));
  audio.addEventListener("error", () => { pill.classList.remove("loading"); paint(); });
  let lastSave = 0;
  audio.addEventListener("timeupdate", () => { if (performance.now() - lastSave > 4000) { lastSave = performance.now(); save(); } });
  addEventListener("pagehide", save);
  onPage((signal) => {
    paint();
    // on the first page the dock already holds the music: the pill waits until the dock scrolls away
    const dock = $(".dock");
    document.body.classList.remove("dock-in-view");
    if (!dock) return;
    const io = new IntersectionObserver(([e]) => document.body.classList.toggle("dock-in-view", e.isIntersecting));
    io.observe(dock);
    signal.addEventListener("abort", () => io.disconnect());
  });
  // a hard load in the middle of a piece: go on from where it was, if the browser lets us without a tap
  if (wasPlaying) play();
})();
