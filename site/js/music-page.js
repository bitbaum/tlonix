// Dedicated listening room (/music.html), driven by the single shared @bitbaum/soundkit player from js/music.js.
// Keeps audio uninterrupted across soft navigation and exposes a clean Web Audio analyser seam for future Studio DSP.
onPage((signal) => {
  const stage = $("#music-stage");
  if (!stage || !window.TlonixSound) return;

  const playBtn = $("#ms-play"), nextBtn = $("#ms-next"), surpBtn = $("#ms-surprise"), hideBtn = $("#ms-hide");
  const titleEl = $("#ms-title"), subEl = $("#ms-sub"), whyEl = $("#ms-why"), rightsEl = $("#ms-rights");
  const posEl = $("#ms-pos"), durEl = $("#ms-dur"), barEl = $("#ms-bar"), fillEl = $(".mstage-fill", barEl);
  const filtersEl = $("#ms-filters"), clearBtn = $("#ms-clear"), qEl = $("#ms-q"), countEl = $("#ms-count"), listEl = $("#ms-list");
  const viz = $("#ms-viz");

  let query = "";
  let dragging = false;
  let raf = 0;

  // Lazy Web Audio analyser attached once to the shared <audio> element (zero double playback)
  function ensureAnalyser(audio) {
    if (window.__tlonixAnalyser) return window.__tlonixAnalyser;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      window.__tlonixAnalyser = { ctx, analyser, bins: new Uint8Array(analyser.frequencyBinCount) };
      return window.__tlonixAnalyser;
    } catch {
      return null;
    }
  }

  window.TlonixSound.ready.then(({ P, sk, cat, audio, word, rightsLabel, licence, clock, seek }) => {
    if (signal.aborted) return;

    const used = sk.usedValues(cat);
    const groupHtml = (field, label, values) => values.length > 1
      ? `<div class="mf-group" role="group" aria-label="${esc(label)}"><p class="mf-label">${esc(label)}</p><div class="mf-chips">${values.map((v) => `<button type="button" class="chip" data-mf="${field}" data-mv="${esc(v)}" aria-pressed="false">${esc(word(v))}</button>`).join("")}</div></div>`
      : "";
    filtersEl.innerHTML =
      groupHtml("genre", t("Genre"), used.genres) +
      groupHtml("region", t("Region"), used.regions) +
      groupHtml("mood", t("Mood"), used.moods) +
      (cat.tracks.some((x) => x.vocals)
        ? `<div class="mf-group"><button type="button" class="chip" data-mf="instrumental" data-mv="1" aria-pressed="false">${esc(t("Instrumental only"))}</button></div>`
        : "");

    function paintTime(at = P.position()) {
      const dur = P.duration(), p = dur ? Math.min(1, at / dur) : 0;
      posEl.textContent = clock(at);
      durEl.textContent = clock(dur);
      fillEl.style.width = `${(p * 100).toFixed(2)}%`;
      barEl.setAttribute("aria-valuemax", String(Math.round(dur)));
      barEl.setAttribute("aria-valuenow", String(Math.round(at)));
    }

    function matchesQuery(tk) {
      if (!query) return true;
      const hay = [tk.title, tk.composer, tk.performer, tk.region, tk.mood, ...(tk.genres || []), ...(tk.instruments || [])].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(query);
    }

    function render() {
      const tk = P.track(), on = P.playing(), q = P.queue(), sel = P.selection();
      stage.classList.toggle("playing", on);
      playBtn.setAttribute("aria-pressed", String(on));
      playBtn.setAttribute("aria-label", on ? t("Pause (M): {title}", tk) : t("Play (M): {title}", tk));
      titleEl.textContent = tk.title;
      subEl.textContent = [tk.composer, tk.performer && tk.performer !== tk.composer ? tk.performer : "", tk.region ? word(tk.region) : "", word(tk.mood)].filter(Boolean).join(" · ");
      whyEl.textContent = q.manual ? t("Your choice") : q.why ? t("Chosen {why}", { why: q.why }) : t("Now playing");
      rightsEl.innerHTML = `${licence(tk)} · <a href="${esc(tk.source)}">${esc(t("Source record"))}</a>${tk.licence.basis ? ` · <span>${esc(tk.licence.basis)}</span>` : ""}`;

      const counts = sk.selectionCounts(cat, sel);
      $$("[data-mf]", filtersEl).forEach((b) => {
        const pressed = !!sel[b.dataset.mf]?.includes(b.dataset.mv);
        b.setAttribute("aria-pressed", String(pressed));
        const n = b.dataset.mf === "instrumental"
          ? sk.selectTracks(cat, { ...sel, instrumental: ["1"] }).length
          : counts[b.dataset.mf]?.[b.dataset.mv] ?? 0;
        b.disabled = !pressed && n === 0;
      });
      clearBtn.hidden = !sk.isNarrowed(sel) && !query;

      const selected = sk.selectTracks(cat, sel);
      const visible = (selected.length ? selected : cat.tracks).filter(matchesQuery);
      const hiddenSet = new Set(q.hidden);
      countEl.textContent = t("{n} of {total} recordings", { n: visible.length, total: cat.tracks.length });

      listEl.innerHTML = visible.length
        ? visible.map((item) => {
            const cur = item.id === tk.id, away = hiddenSet.has(item.id);
            const meta = [item.composer, item.performer && item.performer !== item.composer ? item.performer : ""].filter(Boolean).join(" · ");
            const tags = [item.region ? word(item.region) : "", ...(item.genres || []).map(word)].filter(Boolean).join(" · ");
            return `<li class="mtrack${cur ? " cur" : ""}${cur && on ? " on" : ""}${away ? " away" : ""}">
              <button type="button" class="mtrack-btn" data-mpick="${esc(item.id)}"${cur ? ' aria-current="true"' : ""}>
                <span class="mtrack-state" aria-hidden="true">${cur && on ? "❚❚" : "▶"}</span>
                <span class="mtrack-body">
                  <strong class="mtrack-title">${esc(item.title)}</strong>
                  <span class="mtrack-meta">${esc(meta)}</span>
                </span>
                <span class="mtrack-tags">${esc(tags)}</span>
                <span class="mtrack-right">${esc(rightsLabel(item))}</span>
              </button>
              <a class="mtrack-src" href="${esc(item.source)}">${esc(t("Source"))}</a>
            </li>`;
          }).join("")
        : `<li class="mtrack-empty">${esc(t("No recordings match that search. Try clearing a filter."))}</li>`;

      paintTime();
    }

    // Minimal moon-gold frequency hairline
    function drawViz() {
      if (signal.aborted) return;
      const ctx2d = viz.getContext("2d");
      if (!ctx2d) return;
      const w = viz.width, h = viz.height;
      ctx2d.clearRect(0, 0, w, h);
      const an = P.playing() ? window.__tlonixAnalyser : null;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#e8c07a";
      if (an && P.playing()) {
        if (an.ctx.state === "suspended") an.ctx.resume().catch(() => {});
        an.analyser.getByteFrequencyData(an.bins);
        const bars = 48, step = w / bars;
        ctx2d.fillStyle = accent;
        for (let i = 0; i < bars; i++) {
          const v = an.bins[i] / 255;
          const bh = Math.max(2, v * (h - 6));
          ctx2d.globalAlpha = 0.25 + v * 0.65;
          ctx2d.fillRect(i * step + 2, h - bh, Math.max(2, step - 4), bh);
        }
        ctx2d.globalAlpha = 1;
        raf = requestAnimationFrame(drawViz);
      } else {
        ctx2d.fillStyle = accent;
        ctx2d.globalAlpha = 0.18;
        ctx2d.fillRect(0, h - 2, w, 1.5);
        ctx2d.globalAlpha = 1;
        raf = 0;
      }
    }

    function kickViz() {
      if (reduceMotion) return;
      if (P.playing()) {
        ensureAnalyser(audio);
        if (!raf) raf = requestAnimationFrame(drawViz);
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
        drawViz();
      }
    }

    playBtn.addEventListener("click", () => { ensureAnalyser(audio); P.toggle(); }, { signal });
    nextBtn.addEventListener("click", () => P.next(), { signal });
    surpBtn.addEventListener("click", () => { query = ""; qEl.value = ""; P.setSelection({}); P.surprise(); }, { signal });
    hideBtn.addEventListener("click", () => P.hide(), { signal });
    clearBtn.addEventListener("click", () => { query = ""; qEl.value = ""; P.setSelection({}); render(); }, { signal });
    qEl.addEventListener("input", () => { query = qEl.value.trim().toLowerCase(); render(); }, { signal });

    filtersEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mf]");
      if (!b) return;
      P.setSelection(sk.toggle(P.selection(), b.dataset.mf, b.dataset.mv));
    }, { signal });

    listEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mpick]");
      if (!b) return;
      ensureAnalyser(audio);
      const id = b.dataset.mpick;
      if (P.queue().hidden.includes(id)) P.unhide(id);
      if (P.track().id === id) P.toggle();
      else P.pick(id);
    }, { signal });

    const at = (e) => { const r = barEl.getBoundingClientRect(); return (Math.min(r.width, Math.max(0, e.clientX - r.left)) / (r.width || 1)) * P.duration(); };
    barEl.addEventListener("pointerdown", (e) => { dragging = true; barEl.setPointerCapture(e.pointerId); paintTime(at(e)); }, { signal });
    barEl.addEventListener("pointermove", (e) => { if (dragging) paintTime(at(e)); }, { signal });
    barEl.addEventListener("pointerup", (e) => { if (!dragging) return; dragging = false; seek(at(e)); }, { signal });
    barEl.addEventListener("pointercancel", () => { dragging = false; paintTime(); }, { signal });
    barEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); seek(P.position() + 10); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); seek(P.position() - 10); }
    }, { signal });

    const unsub = P.subscribe((ev) => {
      if (signal.aborted) return;
      if (ev === "time") { if (!dragging) paintTime(); }
      else { render(); kickViz(); }
    });
    signal.addEventListener("abort", () => { unsub(); cancelAnimationFrame(raf); });

    render();
    drawViz();
  }).catch(() => {});
});
