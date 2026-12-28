// The site's seam, kept exactly: a classic script that defines
//
//   TlonixWorlds.mount(canvas, { dprMax }) -> { set(id), state(skyState), resize(), frame(t), safe(), stop() }
//
// (see js/worlds-stage.js on the site) with the Worlds engine behind it. Replacing js/worlds.js by
// this file is the whole integration: <script src="worlds/adapter.js" defer></script>.
//
// skyState is the detail of the sky's "sky:state" event. The engine loads asynchronously (ES module,
// shader text); until a World is ready its canvas stays clear, so the sky simply shows.
const TlonixWorlds = (() => {
  const base = new URL("./", document.currentScript.src).href;
  const engine = import(`${base}engine.js`);
  const visitors = import(`${base}lib/visitors.js`); // who passes by, and how they are drawn
  const api = { ids: [], today: null, visitors, entry: (id) => engine.then((E) => E.byId(id)), ready: engine.then((E) => { api.ids = E.WORLDS.map((w) => w.id); api.today = E.worldOfDay().id; return api; }), mount };
  // ids the site's markup may still carry, and the World that answers to them
  const ALIAS = { forest: "neurons" };

  function mount(canvas, { dprMax = 1.5, tier = "auto" } = {}) {
    let id = null, handle = null, st = null, turn = 0, E = null, comp = null;
    const port = () => canvas.clientHeight > canvas.clientWidth;
    const push = () => {
      if (!handle || !st) return;
      const c = comp?.[port() ? "portrait" : "landscape"] || {};
      const sky = E.fromSiteSky(st, { width: canvas.clientWidth, height: canvas.clientHeight, horizon: c.horizon, fov: c.fov });
      handle.setSky({ ...sky, source: st.canvases ? { canvases: st.canvases, bleed: st.bleed || 0 } : undefined });
    };
    return {
      set(next) {
        next = ALIAS[next] || next;
        if (next === id) return;
        id = next; const mine = ++turn;
        handle?.destroy(); handle = null;
        canvas.getContext("webgl2")?.clear(0x4000); // COLOR_BUFFER_BIT: nothing of the last World lingers
        engine.then(async (mod) => {
          E = mod;
          const h = await mod.mount(canvas, { world: next, tier, maxDpr: dprMax, driven: true, base });
          if (mine !== turn) return h.destroy(); // another World was chosen meanwhile
          handle = h; comp = h.manifest.composition; push();
          h.render((performance.now() / 1000) % 3600);
          canvas.dispatchEvent(new CustomEvent("world:ready", { bubbles: true, detail: { id: next, mode: h.mode } }));
        }).catch((e) => console.error(e));
      },
      state(s) { st = s; push(); },
      resize() { handle?.resize(); },
      // t in seconds, as the page's clock has it; the World's own clock is slow and wraps hourly
      frame(t) { handle?.render(t % 3600); },
      safe() { return handle?.safe() || api.safeOf?.(id, port()) || [[0.06, 0.12]]; },
      stop() { turn++; handle?.destroy(); handle = null; id = null; },
    };
  }
  // before a World has loaded, its safe spots can still be answered from the registry
  engine.then((E) => { api.safeOf = (id, portrait) => E.byId(id)?.composition?.[portrait ? "portrait" : "landscape"]?.safe; });
  return api;
})();
