// Where are you? The sky starts from a guess made from the time zone. Here the visitor can name a city
// (from a list that comes with the site: data/cities.json, GeoNames, CC BY 4.0) or, only on that click,
// let the browser say where it is. Whatever is chosen is rounded to 0.1 degree (about 10 km) at once and kept
// in this browser. The only thing that ever leaves it is that rounded cell, to this site's own /api/weather.
onPage((signal) => {
  const hosts = $$("[data-place]");
  if (!hosts.length) return;
  let cities = null;
  const load = () => (cities ||= fetch("data/cities.json").then((r) => r.json()).then((d) => d.cities).catch(() => []));
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const round = (x) => Math.round(x * 10) / 10;
  const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

  function search(list, q) {
    const f = fold(q.trim());
    if (!f) return [];
    const scored = [];
    list.forEach((c, rank) => {
      const names = [fold(c[0]), c[5] ? fold(c[5]) : null].filter(Boolean), country = fold(c[1]);
      let s = 0;
      for (const n of names) {
        if (n === f) s = Math.max(s, 100);
        else if (n.startsWith(f)) s = Math.max(s, 80);
        else if (n.split(/[\s-]/).some((w) => w.startsWith(f))) s = Math.max(s, 60);
        else if (n.includes(f)) s = Math.max(s, 40);
        else { // letters in order, for a typo-tolerant guess
          let i = 0; for (const ch of n) if (ch === f[i]) i++;
          if (i === f.length && f.length > 2) s = Math.max(s, 20);
        }
      }
      if (!s && country.startsWith(f)) s = 10;
      if (s) scored.push([s - rank / 1000, c]);
    });
    return scored.sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, c]) => c);
  }
  function nearest(list, lat, lon) {
    let best = null, bd = Infinity;
    for (const c of list) { const d = (c[2] - lat) ** 2 + ((c[3] - lon) * Math.cos((lat * Math.PI) / 180)) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function choose(p) {
    try { if (p) localStorage.setItem(PLACE_KEY, JSON.stringify(p)); else localStorage.removeItem(PLACE_KEY); } catch { /* not kept */ }
    dispatchEvent(new CustomEvent("tlonix:place"));
    paint();
  }
  const label = () => chosenPlace()?.name || t("Where are you?");

  hosts.forEach((host, i) => {
    const id = `place-pop-${i}`;
    host.innerHTML = `
<button type="button" class="place-btn" data-own-pop aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/></svg><span class="place-name"></span></button>
<div class="pop place-pop" id="${id}" role="dialog" aria-label="${esc(t("Where are you?"))}" hidden>
  <p class="pop-title">${esc(t("Where are you?"))}</p>
  <label class="sr" for="${id}-q">${esc(t("A city"))}</label>
  <input id="${id}-q" class="place-q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(t("Type a city"))}">
  <ul class="place-res" role="listbox" aria-label="${esc(t("Cities"))}"></ul>
  <div class="place-acts">
    <button type="button" class="btn small place-geo">${esc(t("Use my location"))}</button>
    <button type="button" class="btn small quiet place-forget">${esc(t("Forget my place"))}</button>
  </div>
  <p class="place-note">${esc(t("Kept only in this browser, rounded to about 10 km. To ask the weather, only that rounded cell goes to this site's own server."))}</p>
  <p class="place-say" role="status"></p>
</div>`;
    const q = $(".place-q", host), res = $(".place-res", host), say = $(".place-say", host);
    const btn = $(".place-btn", host), pop = $(".place-pop", host);
    const open = (on) => { pop.hidden = !on; btn.setAttribute("aria-expanded", String(on)); if (on) { load(); setTimeout(() => q.focus(), 30); } };
    btn.addEventListener("click", () => open(pop.hidden));
    document.addEventListener("click", (e) => { if (!pop.hidden && !host.contains(e.target)) open(false); }, { signal });
    host.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { open(false); btn.focus(); } });
    q.addEventListener("input", async () => {
      const list = await load(), hits = search(list, q.value);
      res.innerHTML = hits.map((c) => `<li><button type="button" role="option" data-c='${esc(JSON.stringify(c.slice(0, 5)))}'><b>${esc(c[0])}</b> <span>${esc(c[1])}</span></button></li>`).join("");
      say.textContent = !q.value.trim() || hits.length ? "" : t("No city by that name here. Try a larger one near you.");
    });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("button", res)?.click(); } else if (e.key === "ArrowDown") { e.preventDefault(); $("button", res)?.focus(); } });
    res.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-c]");
      if (!b) return;
      const [name, country, lat, lon, tz] = JSON.parse(b.dataset.c);
      choose({ name, country, lat: round(lat), lon: round(lon), tz });
      say.textContent = t("The sky over {name}.", { name });
      q.value = ""; res.innerHTML = "";
    });
    $(".place-geo", host).addEventListener("click", () => {
      if (!navigator.geolocation) { say.textContent = t("This browser cannot say where it is."); return; }
      say.textContent = t("Asking the browser…");
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = round(pos.coords.latitude), lon = round(pos.coords.longitude), near = nearest(await load(), lat, lon);
        choose({ name: near ? t("Near {city}", { city: near[0] }) : t("Here"), country: near?.[1], lat, lon, tz: browserTz() });
        say.textContent = t("The sky over where you are.");
      }, (e) => {
        // 1: the visitor or the browser said no; 2 and 3: it was allowed, and found nothing
        say.textContent = e.code === 1 ? t("Your browser does not let this site see where you are. You can allow it next to the address bar, or type a city.") : t("Your browser could not find out where you are. Type a city instead.");
      }, { maximumAge: 6e5, timeout: 15000 });
    });
    $(".place-forget", host).addEventListener("click", () => { choose(null); say.textContent = t("Forgotten. The sky is guessed from your time zone again."); });
  });
  function paint() {
    const c = chosenPlace();
    hosts.forEach((host) => {
      $(".place-name", host).textContent = label();
      $(".place-btn", host).classList.toggle("set", !!c);
      $(".place-forget", host).hidden = !c;
    });
  }
  paint();
  addEventListener("tlonix:place", paint, { signal });
});
