// Music for reading: nine recordings, served from this site, that play only when asked.
// The order turns once a day (the same for everyone that day), so a second visit opens on a
// different piece. Licences and sources are in audio/CREDITS.txt and in every page's footer.
const TRACKS = [
  { file: "bach-goldberg-aria", title: "Goldberg Variations: Aria", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations" },
  { file: "satie-gymnopedie-1", title: "Gymnopédie No. 1", composer: "Erik Satie", performer: "Robin Alciatore (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg" },
  { file: "chopin-nocturne-op9-2", title: "Nocturne in E-flat major, Op. 9 No. 2", composer: "Frédéric Chopin", performer: "Frank Lévy (Musopen)", licence: "public domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac" },
  { file: "debussy-clair-de-lune", title: "Clair de lune", composer: "Claude Debussy", performer: "Laurens Goedhart", licence: "CC BY 3.0", licenceUrl: "https://creativecommons.org/licenses/by/3.0/", source: "https://commons.wikimedia.org/wiki/File:Clair_de_lune_(Claude_Debussy)_Suite_bergamasque.ogg" },
  { file: "bach-wtc-prelude-1", title: "Prelude in C major, BWV 846", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/bach-well-tempered-clavier-book-1" },
  { file: "satie-gnossienne-1", title: "Gnossienne No. 1", composer: "Erik Satie", performer: "La Pianista", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0/", source: "https://commons.wikimedia.org/wiki/File:Satie_-_Gnossienne_1.ogg" },
  { file: "chopin-nocturne-op37-1", title: "Nocturne in G minor, Op. 37 No. 1", composer: "Frédéric Chopin", performer: "Constantin Stephan (Musopen)", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://commons.wikimedia.org/wiki/File:Chopin-_Nocturne_op._37_no._1.ogg" },
  { file: "debussy-arabesque-1", title: "Arabesque No. 1", composer: "Claude Debussy", performer: "Patrizia Prati", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", source: "https://commons.wikimedia.org/wiki/File:Claude_Debussy_-_Premi%C3%A8re_Arabesque_-_Patrizia_Prati.ogg" },
  { file: "bach-goldberg-variation-13", title: "Goldberg Variations: Variation 13", composer: "J. S. Bach", performer: "Kimiko Ishizaka", licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://archive.org/details/OpenGoldbergVariations" },
];

(function music() {
  const list = $("[data-music-credits]");
  if (list) list.innerHTML = TRACKS.map((t) => `<li>${esc(t.title)}, ${esc(t.composer)}; played by ${esc(t.performer)}; <a href="${t.licenceUrl}">${esc(t.licence)}</a>, <a href="${t.source}">source</a></li>`).join("");
  const players = $$("[data-player]");
  if (!players.length) return;
  const audio = new Audio();
  audio.preload = "none";
  const KEY = "tlonix-music"; // where a piece was, so the next page can offer to go on

  const d = siteMoment().date, day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const order = TRACKS.map((t, i) => i);
  let seed = (Math.imul(day, 2654435761) >>> 0) || 1;
  for (let i = order.length - 1; i > 0; i--) { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; const j = seed % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }

  let pos = 0, resumeAt = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (saved && saved.day === day) { pos = saved.pos % order.length; resumeAt = saved.t || 0; }
  } catch { /* storage may be off; start at today's first piece */ }
  const track = () => TRACKS[order[pos]];

  const credit = (t) => `${esc(t.title)} · ${esc(t.composer)}, played by ${esc(t.performer)} · <a href="${t.licenceUrl}">${esc(t.licence)}</a> · <a href="${t.source}">source</a>`;
  function paint() {
    const t = track(), on = !audio.paused;
    players.forEach((p) => {
      const play = $(".pl-play", p), name = $(".pl-name", p), cr = $(".pl-credit", p);
      play.setAttribute("aria-pressed", String(on));
      play.setAttribute("aria-label", `${on ? "Pause" : "Play"}: ${t.title}, ${t.composer}`);
      p.classList.toggle("on", on);
      if (name) name.textContent = t.title;
      if (cr) cr.innerHTML = credit(t);
    });
  }
  function load() { audio.src = `audio/${track().file}.mp3`; }
  let raf;
  function fade(to, done) {
    cancelAnimationFrame(raf);
    const from = audio.volume, t0 = performance.now(), dur = 1500;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      audio.volume = from + (to - from) * k;
      if (k < 1) raf = requestAnimationFrame(step); else done?.();
    };
    raf = requestAnimationFrame(step);
  }
  function play() {
    if (!audio.src) { load(); if (resumeAt) audio.addEventListener("loadedmetadata", () => { audio.currentTime = resumeAt; resumeAt = 0; }, { once: true }); }
    audio.volume = 0;
    audio.play().then(() => fade(0.7)).catch(paint);
  }
  function toggle() { if (audio.paused) play(); else fade(0, () => audio.pause()); }
  function next(keepPlaying) {
    pos = (pos + 1) % order.length; resumeAt = 0;
    load();
    if (keepPlaying) play(); else paint();
  }
  players.forEach((p) => {
    p.hidden = false;
    $(".pl-play", p).addEventListener("click", toggle);
    $(".pl-next", p)?.addEventListener("click", () => next(!audio.paused));
  });
  audio.addEventListener("play", paint);
  audio.addEventListener("pause", paint);
  audio.addEventListener("ended", () => next(true));
  addEventListener("pagehide", () => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ day, pos, t: audio.currentTime || resumeAt })); } catch { /* nothing to keep */ }
  });
  paint();
})();
