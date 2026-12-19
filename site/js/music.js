// Music for reading, served from this site, that plays only when asked. Each piece has a mood and genres;
// the next one is drawn by weighted chance (below). Licences and sources: audio/CREDITS.txt and every page's footer.
const TRACKS = [
  { file: "bach-goldberg-aria", title: "Goldberg Variations: Aria", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Morning", genres: ["Piano", "Classical"], seconds: 298 },
  { file: "satie-gymnopedie-1", title: "Gymnopédie No. 1", composer: "Erik Satie", performer: "Robin Alciatore (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg", mood: "Rain", genres: ["Piano", "Classical"], seconds: 181 },
  { file: "chopin-nocturne-op9-2", title: "Nocturne in E-flat major, Op. 9 No. 2", composer: "Frédéric Chopin", performer: "Frank Lévy (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac", mood: "Night", genres: ["Piano", "Classical"], seconds: 270 },
  { file: "debussy-clair-de-lune", title: "Clair de lune", composer: "Claude Debussy", performer: "Laurens Goedhart", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg", mood: "Night", genres: ["Piano", "Classical"], seconds: 303 },
  { file: "bach-wtc-prelude-1", title: "Prelude in C major, BWV 846", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/bach-well-tempered-clavier-book-1", mood: "Morning", genres: ["Piano", "Classical"], seconds: 162 },
  { file: "satie-gnossienne-1", title: "Gnossienne No. 1", composer: "Erik Satie", performer: "La Pianista", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/", source: "https://commons.wikimedia.org/wiki/File:Satie_-_Gnossienne_1.ogg", mood: "Night", genres: ["Piano", "Classical"], seconds: 218 },
  { file: "chopin-nocturne-op37-1", title: "Nocturne in G minor, Op. 37 No. 1", composer: "Frédéric Chopin", performer: "Constantin Stephan (Musopen)", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin-_Nocturne_op._37_no._1.ogg", mood: "Deep", genres: ["Piano", "Classical"], seconds: 321 },
  { file: "debussy-arabesque-1", title: "Arabesque No. 1", composer: "Claude Debussy", performer: "Patrizia Prati", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", source: "https://commons.wikimedia.org/wiki/File:Claude_Debussy_-_Premi%C3%A8re_Arabesque_-_Patrizia_Prati.ogg", mood: "Morning", genres: ["Piano", "Classical"], seconds: 291 },
  { file: "bach-goldberg-variation-13", title: "Goldberg Variations: Variation 13", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Rain", genres: ["Piano", "Classical"], seconds: 254 },
  { file: "bach-goldberg-variation-15", title: "Goldberg Variations: Variation 15 (Canone alla Quinta)", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Deep", genres: ["Piano", "Classical"], seconds: 273 },
  { file: "bach-goldberg-variation-21", title: "Goldberg Variations: Variation 21 (Canone alla Settima)", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations", mood: "Night", genres: ["Piano", "Classical"], seconds: 235 },
  { file: "bach-wtc-prelude-8", title: "Prelude in E-flat minor, BWV 853", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/bach-well-tempered-clavier-book-1", mood: "Night", genres: ["Piano", "Classical"], seconds: 238 },
  { file: "chopin-nocturne-op72-1", title: "Nocturne in E minor, Op. 72 No. 1", composer: "Frédéric Chopin", performer: "Luke Faulkner (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._19_in_E_minor,_Op._72_No._1_(Luke_Faulkner).flac", mood: "Night", genres: ["Piano", "Classical"], seconds: 270 },
  { file: "chopin-nocturne-op27-1", title: "Nocturne in C-sharp minor, Op. 27 No. 1", composer: "Frédéric Chopin", performer: "Luke Faulkner (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._7_in_C-sharp_minor,_Op._27_No._1_(Luke_Faulkner).flac", mood: "Deep", genres: ["Piano", "Classical"], seconds: 345 },
  { file: "chopin-nocturne-c-sharp-minor", title: "Nocturne in C-sharp minor, B. 49 (Lento con gran espressione)", composer: "Frédéric Chopin", performer: "Frank Lévy (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._20_in_C-sharp_minor,_B._49_(Frank_Levy).flac", mood: "Rain", genres: ["Piano", "Classical"], seconds: 222 },
  { file: "chopin-prelude-op28-15", title: "Prelude in D-flat major, Op. 28 No. 15 (\"Raindrop\")", composer: "Frédéric Chopin", performer: "Ivan Ilić", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:Ivan_Ili%C4%87-Chopin_-_Prelude_no._15_in_D_flat_major.ogg", mood: "Rain", genres: ["Piano", "Classical"], seconds: 264 },
  { file: "debussy-cathedrale-engloutie", title: "La Cathédrale engloutie", composer: "Claude Debussy", performer: "Ivan Ilić", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:La_Cath%C3%A9drale_engloutie_-_Claude_Debussy_-_performed_by_Ivan_Ilic.ogg", mood: "Deep", genres: ["Piano", "Classical"], seconds: 325 },
  { file: "debussy-danse-sacree", title: "Danse sacrée", composer: "Claude Debussy", performer: "United States Marine Chamber Orchestra; Karen Grimsey, harp", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Danse_Sacr%C3%A9e.ogg", mood: "Morning", genres: ["Classical"], seconds: 290 },
  { file: "grieg-morning-mood", title: "Peer Gynt Suite No. 1: Morning Mood", composer: "Edvard Grieg", performer: "Musopen Symphony", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_I._Morning_Mood_(Musopen_Symphony).flac", mood: "Morning", genres: ["Classical"], seconds: 228 },
  { file: "grieg-holberg-air", title: "Holberg Suite, Op. 40: Air", composer: "Edvard Grieg", performer: "United States Marine Chamber Orchestra", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Grieg's_Suite_for_Strings,_Op._40,_%22From_Holberg%E2%80%99s_Time%22_-_IV._Air_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3", mood: "Rain", genres: ["Classical"], seconds: 317 },
  { file: "schubert-sonata-d664-andante", title: "Piano Sonata in A major, D. 664: Andante", composer: "Franz Schubert", performer: "Paul Pitman (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Schubert_-_Piano_Sonata_No._13_in_A_major,_D664_-_II._Andante_(Paul_Pitman).flac", mood: "Morning", genres: ["Piano", "Classical"], seconds: 289 },
  { file: "suk-meditation", title: "Meditation on the Old Czech Chorale \"St Wenceslas\", Op. 35a", composer: "Josef Suk", performer: "Musopen String Quartet", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Suk_-_Meditation_on_the_Old_Czech_Chorale_Saint_Wenceslas,_Op._35a_(Musopen_String_Quartet).flac", mood: "Deep", genres: ["Classical"], seconds: 405 },
  { file: "scott-buckley-sleep", title: "Sleep", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/sleep/", mood: "Night", genres: ["Ambient"], seconds: 181 },
  { file: "scott-buckley-she-moved-mountains", title: "She Moved Mountains", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/she-moved-mountains/", mood: "Night", genres: ["Ambient"], seconds: 306 },
  { file: "scott-buckley-the-long-dark", title: "The Long Dark", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/the-long-dark/", mood: "Deep", genres: ["Ambient"], seconds: 438 },
  { file: "scott-buckley-petrichor", title: "Petrichor", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/petrichor/", mood: "Rain", genres: ["Ambient"], seconds: 269 },
  { file: "scott-buckley-tears-in-rain", title: "Tears in Rain", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/tears-in-rain/", mood: "Rain", genres: ["Ambient"], seconds: 335 },
  { file: "scott-buckley-borealis", title: "Borealis", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/borealis/", mood: "Morning", genres: ["Ambient"], seconds: 389 },
  { file: "scott-buckley-hymn-to-the-dawn", title: "Hymn to the Dawn", composer: "Scott Buckley", performer: "Scott Buckley", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://www.scottbuckley.com.au/library/hymn-to-the-dawn/", mood: "Morning", genres: ["Ambient"], seconds: 417 },
  { file: "chris-zabriskie-candlepower", title: "Candlepower", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/divider/", mood: "Deep", genres: ["Ambient", "Electronic"], seconds: 335 },
  { file: "chris-zabriskie-cylinder-five", title: "Cylinder Five", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/cylinders/", mood: "Night", genres: ["Ambient", "Electronic"], seconds: 174 },
  { file: "chris-zabriskie-cylinder-four", title: "Cylinder Four", composer: "Chris Zabriskie", performer: "Chris Zabriskie", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://chriszabriskie.com/cylinders/", mood: "Deep", genres: ["Ambient", "Electronic"], seconds: 177 },
  { file: "lee-rosevere-cloudloop", title: "Cloudloop", composer: "Lee Rosevere", performer: "Lee Rosevere", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://archive.org/details/leerosevere_musicforpodcasts_6", mood: "Morning", genres: ["Electronic", "Ambient"], seconds: 296 },
  { file: "lee-rosevere-decompress", title: "Decompress", composer: "Lee Rosevere", performer: "Lee Rosevere", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://archive.org/details/leerosevere_musicforpodcasts_5", mood: "Rain", genres: ["Electronic", "Ambient"], seconds: 240 },
];
const MOODS = ["Night", "Rain", "Morning", "Deep"];
const GENRES = ["Classical", "Ambient", "Piano", "Jazz", "Electronic", "Early music", "World"];
// what each World asks of the music (after the "music" words in its manifest, worlds/<id>/manifest.json):
// the moods it favours and the genres it favours
const WORLD_MUSIC = {
  lake: { name: "the Lake of stars", moods: ["Night", "Deep"], genres: ["Piano", "Ambient"] },
  neurons: { name: "the Neuron forest", moods: ["Night"], genres: ["Electronic", "Ambient"] },
  cathedral: { name: "the cathedral", moods: ["Deep"], genres: ["Early music", "Classical"] },
  garden: { name: "the Molecule garden", moods: ["Morning", "Deep"], genres: ["Piano", "Ambient"] },
  forking: { name: "the garden of forking paths", moods: ["Night", "Deep"], genres: ["Piano", "Classical"] },
  playa: { name: "Uqbar", moods: ["Morning", "Deep"], genres: ["Ambient", "World"] },
  rotorelief: { name: "the wheel over the sea", moods: ["Night", "Deep"], genres: ["Ambient", "Electronic"] },
  babel: { name: "the Library of Babel", moods: ["Night", "Deep"], genres: ["Early music", "Classical"] },
};

// One player for the whole visit. Soft navigation keeps this script and its <audio> alive from page to page;
// after a hard load the piece and the second it had reached come back from sessionStorage.
// The next piece is drawn by weighted chance: the hour, the weather over the visitor's sky, the season and the
// World on screen tilt the odds toward a mood; a seed of the day makes the draw the same for everyone today;
// nothing repeats until everything has played. A piece chosen by hand sticks (then the list goes on in order)
// until "Surprise me".
(function music() {
  const list = $("[data-music-credits]");
  const count = $("[data-music-count]");
  if (count) count.textContent = String(TRACKS.length);
  if (list) list.innerHTML = TRACKS.map((t) => `<li>${esc(t.title)}, ${esc(t.composer)}; played by ${esc(t.performer)}; <a href="${t.licenceUrl}">${esc(t.licence)}</a>, <a href="${t.source}">source</a></li>`).join("");
  const audio = new Audio();
  audio.preload = "none";
  const KEY = "tlonix-music", GKEY = "tlonix-genres";
  const d0 = siteMoment().date, day = Math.floor((d0.getTime() - d0.getTimezoneOffset() * 60000) / 86400000);
  const has = GENRES.filter((g) => TRACKS.some((t) => t.genres?.includes(g)));

  let cur = 0, resumeAt = 0, started = false, wasPlaying = false, manual = false, step = 0, played = [], why = "", fresh = true;
  let genres = new Set();
  try { genres = new Set((JSON.parse(localStorage.getItem(GKEY) || "[]") || []).filter((g) => has.includes(g))); } catch { /* none */ }
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    const i = saved ? TRACKS.findIndex((t) => t.file === saved.file) : -1;
    if (i >= 0) { cur = i; resumeAt = saved.t || 0; started = !!saved.started; wasPlaying = !!saved.playing; manual = !!saved.manual; step = saved.step || 0; played = saved.played || []; why = saved.why || ""; fresh = false; }
  } catch { /* storage may be off */ }
  const track = () => TRACKS[cur];
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify({ file: track().file, t: audio.currentTime || resumeAt, started, playing: !audio.paused, manual, step, played: played.slice(-60), why })); } catch { /* not kept */ }
  }
  const seeded = (a) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const inGenres = (t) => !genres.size || t.genres?.some((g) => genres.has(g));

  // ---- the odds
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
  function weigh(t, c) {
    let w = 1;
    const mood = (m, k) => { if (t.mood === m) w *= k; };
    if (c.wx === "rain" || c.wx === "snow") mood("Rain", 3.5);
    if (c.wx === "fog" || c.wx === "cloudy") { mood("Deep", 1.6); mood("Rain", 1.6); }
    if (c.time === "night") { mood("Night", 2.6); mood("Deep", 2); }
    if (c.time === "evening") { mood("Night", 1.7); mood("Deep", 1.6); }
    if (c.time === "morning") mood("Morning", 3);
    if (c.time === "day") { mood("Morning", 1.8); mood("Rain", 1.2); }
    if (c.season === "winter") { mood("Deep", 1.3); mood("Night", 1.2); }
    if (c.season === "autumn") mood("Rain", 1.3);
    if (c.season === "spring" || c.season === "summer") mood("Morning", 1.25);
    if (c.world) { if (c.world.moods.includes(t.mood)) w *= 2; if (t.genres?.some((g) => c.world.genres.includes(g))) w *= 2.5; }
    return w;
  }
  // the quiet reason, in a few words, naming only what tilted the odds toward this piece
  function reason(t, c) {
    if (c.world && (c.world.moods.includes(t.mood) || t.genres?.some((g) => c.world.genres.includes(g)))) return `for ${c.world.name}`;
    const at = { night: "at night", evening: "in the evening", morning: "in the morning", day: "by day" }[c.time];
    if (t.mood === "Rain" && (c.wx === "rain" || c.wx === "snow")) return `for ${c.wx} ${at}`;
    if ((t.mood === "Deep" || t.mood === "Rain") && (c.wx === "fog" || c.wx === "cloudy")) return `for a ${c.wx === "fog" ? "foggy" : "grey"} sky ${at}`;
    if (t.mood === "Night" && (c.time === "night" || c.time === "evening")) return c.season === "winter" ? "for a winter night" : `for the ${c.time}`;
    if (t.mood === "Deep" && c.time === "night") return "for the deep of the night";
    if (t.mood === "Morning" && (c.time === "morning" || c.time === "day")) return c.time === "morning" ? `for a ${c.season} morning` : "for the day";
    return "by chance";
  }
  function choose() {
    const c = context();
    let pool = TRACKS.map((t, i) => i).filter((i) => inGenres(TRACKS[i]) && i !== cur);
    if (!pool.length) pool = TRACKS.map((t, i) => i).filter((i) => i !== cur);
    let unheard = pool.filter((i) => !played.includes(TRACKS[i].file));
    if (!unheard.length) { played = played.filter((f) => !pool.some((i) => TRACKS[i].file === f)); unheard = pool; }
    const w = unheard.map((i) => weigh(TRACKS[i], c)), sum = w.reduce((a, b) => a + b, 0);
    const r = seeded((Math.imul(day + 1, 2654435761) ^ Math.imul(step + 1, 40503)) >>> 0) * sum; // today's seed, this step
    step++;
    let k = 0;
    for (let acc = w[0]; acc < r && k < w.length - 1; acc += w[++k]);
    why = reason(TRACKS[unheard[k]], c);
    return unheard[k];
  }
  // a hand-picked piece: the list goes on in its own order, within the chosen genres
  function following() {
    const order = $$("[data-track]", lib).map((b) => +b.dataset.track).filter((i) => inGenres(TRACKS[i]));
    return order.length ? order[(order.indexOf(cur) + 1) % order.length] : (cur + 1) % TRACKS.length;
  }

  // ---- the pill: a corner of every page holds play, the library and next, with a hairline of progress
  document.body.insertAdjacentHTML("beforeend", `
<div class="mpill" data-fc-avoid hidden>
  <button type="button" class="mp-play" aria-pressed="false"><svg class="ic i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4L18.5 12z"/></svg><svg class="ic i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6v12M15.5 6v12"/></svg><span class="sr">Music</span></button>
  <button type="button" class="mp-name" aria-expanded="false" aria-controls="music-lib"><svg class="ic i-lib" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h10M5 12h10M5 17h6M18 6v9.5"/><circle cx="16.3" cy="16" r="1.8"/></svg><span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="mp-title"></span></button>
  <button type="button" class="mp-next" aria-label="Next piece (N)"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5 14 12l-7.5 5.5zM17.5 6.5v11"/></svg></button>
  <i class="mp-prog" aria-hidden="true"></i>
</div>
<div class="mlib" id="music-lib" role="dialog" aria-label="Music" hidden>
  <div class="ml-head">
    <p class="ml-now"><span class="label">Playing <span class="ml-why"></span></span><b class="ml-title"></b><span class="ml-credit"></span></p>
    <div class="ml-seek"><span class="ml-el">0:00</span><div class="ml-bar" role="slider" tabindex="0" aria-label="Position in the piece" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><i class="ml-fill"></i><i class="ml-knob"></i></div><span class="ml-tot">0:00</span></div>
    <div class="ml-ctl">
      <button type="button" class="ml-play btn small" aria-pressed="false">Play</button>
      <div class="ml-genres" role="group" aria-label="Genres">${has.map((g) => `<button type="button" class="chip" data-genre="${g}" aria-pressed="false">${g}</button>`).join("")}<button type="button" class="chip ml-surprise" aria-pressed="false">Surprise me</button></div>
    </div>
  </div>
  <div class="ml-list">${MOODS.map((m) => {
    const items = TRACKS.map((t, i) => [t, i]).filter(([t]) => t.mood === m);
    return items.length ? `<section><h3 class="label">${m}</h3><ul>${items.map(([t, i]) => `<li><button type="button" data-track="${i}"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><b>${esc(t.title)}</b><small>${esc(t.composer)}${t.performer && t.performer !== t.composer ? ` · ${esc(t.performer)}` : ""}</small></button></li>`).join("")}</ul></section>` : "";
  }).join("")}</div>
  <p class="ml-foot">${TRACKS.length} recordings we may share, each with its licence: <a href="audio/CREDITS.txt">credits</a>. Keys: <kbd>M</kbd> play or pause, <kbd>N</kbd> next, <kbd>←</kbd> <kbd>→</kbd> ten seconds.</p>
</div>`);
  const pill = $(".mpill"), lib = $("#music-lib"), bar = $(".ml-bar", lib);

  const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const duration = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track().seconds || 0);
  const position = () => (audio.src && audio.readyState > 0 ? audio.currentTime : resumeAt);
  function paintTime(at = position()) {
    const dur = duration(), p = dur ? Math.min(1, at / dur) : 0;
    pill.style.setProperty("--p", p.toFixed(4)); lib.style.setProperty("--p", p.toFixed(4));
    $(".ml-el", lib).textContent = clock(at); $(".ml-tot", lib).textContent = clock(dur);
    bar.setAttribute("aria-valuemax", String(Math.round(dur))); bar.setAttribute("aria-valuenow", String(Math.round(at)));
    bar.setAttribute("aria-valuetext", `${clock(at)} of ${clock(dur)}`);
  }
  function seek(to) {
    to = Math.max(0, Math.min(duration() - 0.5, to));
    if (audio.src && audio.readyState > 0) audio.currentTime = to; else resumeAt = to;
    paintTime(to); save();
  }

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
    $(".mp-name", pill).setAttribute("aria-label", `All the music. Now: ${t.title}${why && !manual ? `, ${why}` : ""}`);
    $(".ml-title", lib).textContent = t.title;
    $(".ml-credit", lib).innerHTML = credit(t);
    $(".ml-why", lib).textContent = manual ? "· your choice" : why ? `· ${why}` : "";
    $(".ml-play", lib).textContent = on ? "Pause" : "Play";
    $(".ml-play", lib).setAttribute("aria-pressed", String(on));
    $$("[data-genre]", lib).forEach((b) => b.setAttribute("aria-pressed", String(genres.has(b.dataset.genre))));
    $(".ml-surprise", lib).setAttribute("aria-pressed", String(!genres.size && !manual));
    $$("[data-track]", lib).forEach((b) => {
      const me = +b.dataset.track === cur;
      b.closest("li").hidden = !inGenres(TRACKS[+b.dataset.track]);
      b.classList.toggle("cur", me); b.classList.toggle("on", me && on);
      if (me) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
    $$(".ml-list section", lib).forEach((s) => { s.hidden = !$$("li:not([hidden])", s).length; });
    paintTime();
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.composer, album: t.performer || "" });
  }
  let raf;
  function fade(to, done) {
    cancelAnimationFrame(raf);
    const from = audio.volume, t0 = performance.now(), dur = 1200;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      audio.volume = Math.min(1, Math.max(0, from + (to - from) * k));
      if (k < 1) raf = requestAnimationFrame(tick); else done?.();
    };
    raf = requestAnimationFrame(tick);
  }
  function load(i) {
    cur = i; resumeAt = 0;
    if (!played.includes(track().file)) played.push(track().file);
    audio.src = `audio/${track().file}.mp3`;
  }
  function play() {
    // the very first press of a visit draws a piece for this moment, unless one was chosen by hand
    if (fresh && !manual) { cur = choose(); fresh = false; }
    if (!audio.src) {
      audio.src = `audio/${track().file}.mp3`;
      if (!played.includes(track().file)) played.push(track().file);
      if (resumeAt) audio.addEventListener("loadedmetadata", () => { audio.currentTime = resumeAt; resumeAt = 0; }, { once: true });
    }
    started = true;
    audio.volume = 0;
    return audio.play().then(() => fade(0.7)).catch(paint);
  }
  function toggle() { if (audio.paused) play(); else fade(0, () => audio.pause()); }
  function next(keepPlaying) { fresh = false; load(manual ? following() : choose()); if (keepPlaying) play(); else paint(); save(); }
  function pick(i) { manual = true; fresh = false; why = ""; load(i); play(); save(); }
  function setGenres(chosen) {
    genres = chosen;
    try { localStorage.setItem(GKEY, JSON.stringify([...genres])); } catch { /* not kept */ }
    manual = false;
    // the piece on now stays if it belongs; otherwise the next one is drawn from the new set
    if (!inGenres(track())) { if (audio.paused) { fresh = false; load(choose()); } else next(true); }
    paint(); save();
  }

  // every player on every page, now and after soft navigation, through one listener
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("button");
    if (!b) return;
    if (b.matches("[data-player] .pl-play, .mp-play, .ml-play")) toggle();
    else if (b.matches("[data-player] .pl-next, .mp-next")) next(!audio.paused);
    else if (b.matches("[data-track]")) pick(+b.dataset.track);
    else if (b.matches("[data-genre]")) { const g = new Set(genres); g.has(b.dataset.genre) ? g.delete(b.dataset.genre) : g.add(b.dataset.genre); setGenres(g); }
    else if (b.matches(".ml-surprise")) { setGenres(new Set()); if (!audio.paused) next(true); }
    else if (b.matches(".mp-name, .pl-lib")) setLib(lib.hidden, b);
  });
  // the progress line: click or drag anywhere on it
  let dragging = false;
  const at = (e) => { const r = bar.getBoundingClientRect(); return (Math.min(r.width, Math.max(0, e.clientX - r.left)) / (r.width || 1)) * duration(); };
  bar.addEventListener("pointerdown", (e) => { dragging = true; bar.setPointerCapture(e.pointerId); paintTime(at(e)); });
  bar.addEventListener("pointermove", (e) => { if (dragging) paintTime(at(e)); });
  bar.addEventListener("pointerup", (e) => { if (!dragging) return; dragging = false; seek(at(e)); });
  bar.addEventListener("pointercancel", () => { dragging = false; paintTime(); });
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
    if (e.metaKey || e.ctrlKey || e.altKey || !e.target.closest?.(".mpill, #music-lib, [data-player]") || e.target.closest("input, select, textarea")) return;
    const k = e.key, onBar = e.target === bar;
    if (k === "ArrowLeft" || k === "ArrowRight" || (onBar && (k === "ArrowUp" || k === "ArrowDown" || k === "Home" || k === "End"))) {
      e.preventDefault(); e.stopImmediatePropagation();
      const p = position();
      seek(k === "Home" ? 0 : k === "End" ? duration() : p + (k === "ArrowRight" || k === "ArrowUp" ? 10 : -10));
    }
  }, true);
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
    try { navigator.mediaSession.setActionHandler("seekto", (d) => seek(d.seekTime)); } catch { /* older browsers */ }
  }
  audio.addEventListener("play", () => { paint(); save(); });
  audio.addEventListener("pause", () => { paint(); save(); });
  audio.addEventListener("ended", () => next(true));
  audio.addEventListener("waiting", () => pill.classList.add("loading"));
  audio.addEventListener("playing", () => pill.classList.remove("loading"));
  audio.addEventListener("error", () => { pill.classList.remove("loading"); paint(); });
  audio.addEventListener("loadedmetadata", () => paintTime());
  let lastSave = 0;
  audio.addEventListener("timeupdate", () => {
    if (!dragging) paintTime();
    if (performance.now() - lastSave > 4000) { lastSave = performance.now(); save(); }
  });
  addEventListener("pagehide", save);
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
  if (wasPlaying) play();
})();
