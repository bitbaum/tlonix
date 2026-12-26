// The Music page (music.html). Klangy itself is at https://klangy.orangecat.ch (bitbaum/klangy) and in a window on the
// desktop (music/ in this repository); this page shows it and leads there.
onPage(function klangy(signal) {
  const form = $("#wish");
  if (!form) return;
  const HOME = `https://klangy.orangecat.ch/${LOC}`, on = (el, type, fn) => el.addEventListener(type, fn, { signal });

  // Until 26 December 2026 this page was the player itself. A link somebody kept of it (a piece, a person, a set, a search)
  // goes on to the same place there.
  const asked = new URLSearchParams(location.search);
  if (["piece", "artist", "set", "q", "vibe", "mood", "region", "genre", "instrument", "era", "length", "instrumental"].some((k) => asked.has(k))) return location.replace(HOME + location.search);

  // A wish goes along behind the # of the link, the part no server is sent (Klangy: player/js/arrive.js).
  const wish = (words) => `${HOME}#ask=${encodeURIComponent(words)}`;
  $$('main a[href="https://klangy.orangecat.ch/"]').forEach((a) => { a.href = a.closest(".wish-ideas") ? wish(a.textContent) : HOME; });
  on(form, "submit", (e) => { e.preventDefault(); const box = $("input", form); location.assign(wish(box.value.trim() || box.placeholder)); });

  // Playlists and tracks that were kept here, in this browser, move over when the listener says so, once.
  const along = $("#wish-along"), DONE = "tlonix:took-along";
  const tracks = () => new Promise((ok) => {
    const r = indexedDB.open("tlonix-studio", 1);
    r.onupgradeneeded = () => r.transaction.abort(); // nobody made music here: no store is made either
    r.onerror = (e) => { e.preventDefault(); ok([]); };
    r.onsuccess = () => { const all = r.result.transaction("projects").objectStore("projects").getAll(); all.onsuccess = () => { ok(all.result); r.result.close(); }; all.onerror = () => ok([]); };
  });
  (async () => {
    if (localStorage.getItem(DONE)) return;
    const bag = {}, sets = JSON.parse(localStorage.getItem("tlonix:sets") || "[]");
    // a track with a recording of the listener's own in it stays: a sound is too large for a link
    const made = (await tracks()).filter((x) => !JSON.stringify(x.project).includes('"own:'));
    if (signal.aborted || (!sets.length && !made.length)) return;
    for (const key of ["sets", "taste", "adventure", "prefs"]) { const v = localStorage.getItem(`tlonix:${key}`); if (v !== null) bag[key] = v; }
    along.hidden = false;
    on($("button", along), "click", () => { localStorage.setItem(DONE, "1"); location.assign(`${HOME}#from-tlonix=${encodeURIComponent(JSON.stringify({ ...bag, made }))}`); });
  })().catch(() => {}); // storage is off: there is nothing to take along
});
