// Small simulations of the real thing, run in the page: nothing is installed and nothing is sent.

/* ------------------------------------------------------------------ generations: change, roll back, change again */
onPage(function generations() {
  const root = $("#gens");
  if (!root) return;
  const CHANGES = [
    ["+ services.ollama.enable = true;", t("a local model runner")],
    ["+ home.packages = [ pkgs.blender ];", "Blender"],
    ["+ networking.networkmanager.wifi.powersave = false;", t("steadier Wi-Fi")],
    ["+ programs.steam.enable = true;", "Steam"],
    ["+ time.timeZone = \"Europe/Lisbon\";", t("a new time zone")],
    ["- services.flatpak.enable = true;", t("no more Flatpak")],
  ];
  const start = Number(root.dataset.start) || 38, base = start - 2;
  // each generation: its number, its parent, the change that made it, and the lane it is drawn on. It opens with a
  // little history, so there is something to see before the first click.
  const gens = [
    { n: base, parent: null, change: ["(installed)", t("the system as installed")], lane: 0 },
    { n: base + 1, parent: base, change: CHANGES[0], lane: 0 },
    { n: start, parent: base + 1, change: CHANGES[1], lane: 0 },
  ];
  let current = start, next = 2;
  const list = $(".gens-list", root), tree = $(".gens-tree", root), now = $(".gens-now", root);
  const byN = (n) => gens.find((g) => g.n === n);
  const NS = "http://www.w3.org/2000/svg";

  function draw() {
    // the line itself, and in plain words for a narrow screen
    list.innerHTML = gens.slice().reverse().map((g) => `<li class="${g.n === current ? "on" : ""}"><span class="g-n">${g.n}</span><code>${esc(g.change[0])}</code><span class="g-what">${esc(g.change[1])}</span>${g.n === current ? `<span class="g-cur">${esc(t("running"))}</span>` : ""}</li>`).join("");
    // drawn at the size it is shown, so its numbers stay readable on a phone; the history spans the whole card
    const w = Math.max(280, Math.round(tree.clientWidth || 640)), last = Math.max(...gens.map((g) => g.n)) - base;
    const step = (w - 40) / Math.max(2, last), lanes = Math.max(...gens.map((g) => g.lane)) + 1, h = 34 + lanes * 34;
    tree.setAttribute("viewBox", `0 0 ${w} ${h}`);
    tree.innerHTML = "";
    const x = (g) => 20 + (g.n - base) * step, y = (g) => 26 + g.lane * 34;
    const onPath = new Set();
    for (let g = byN(current); g; g = g.parent == null ? null : byN(g.parent)) onPath.add(g.n);
    gens.forEach((g) => {
      if (g.parent == null) return;
      const p = byN(g.parent), path = document.createElementNS(NS, "path");
      path.setAttribute("d", `M${x(p)} ${y(p)} C${x(p) + step * 0.6} ${y(p)} ${x(g) - step * 0.6} ${y(g)} ${x(g)} ${y(g)}`);
      path.setAttribute("class", onPath.has(g.n) ? "edge on" : "edge");
      tree.appendChild(path);
    });
    gens.forEach((g) => {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", x(g)); c.setAttribute("cy", y(g)); c.setAttribute("r", g.n === current ? 6 : 4);
      c.setAttribute("class", g.n === current ? "node cur" : onPath.has(g.n) ? "node on" : "node");
      tree.appendChild(c);
      const label = document.createElementNS(NS, "text");
      label.setAttribute("x", x(g)); label.setAttribute("y", y(g) - 12); label.setAttribute("text-anchor", "middle");
      label.textContent = g.n;
      tree.appendChild(label);
    });
    $("[data-act=back]", root).disabled = byN(current).parent == null;
  }
  function change() {
    const c = CHANGES[next++ % CHANGES.length];
    const n = Math.max(...gens.map((g) => g.n)) + 1, parent = byN(current);
    // a new branch opens when the change grows from an older generation, not the newest
    const sibling = gens.some((g) => g.parent === parent.n);
    const lane = sibling ? Math.max(...gens.map((g) => g.lane)) + 1 : parent.lane;
    gens.push({ n, parent: parent.n, change: c, lane });
    current = n;
    now.textContent = t("Built and switched: generation {n} adds {what}. Generation {parent} is still in the boot menu.", { n, what: c[1], parent: parent.n });
    draw();
  }
  function back() {
    const g = byN(current);
    if (g.parent == null) return;
    current = g.parent;
    now.textContent = t("Rolled back to generation {n}. Nothing was rebuilt; generation {kept} is kept, and you can return to it.", { n: current, kept: g.n });
    draw();
  }
  $("[data-act=change]", root).addEventListener("click", change);
  $("[data-act=back]", root).addEventListener("click", back);
  now.textContent = t("Generation {n} is running.", { n: start });
  draw();
  // the drawing follows the card's width
  let rw = 0;
  new ResizeObserver(() => { const cw = Math.round(tree.clientWidth); if (cw && cw !== rw) { rw = cw; draw(); } }).observe(tree);
});

/* ------------------------------------------------------------------ the guide's stills: one window at a time, a step every few seconds while in view */
onPage(function stills(signal) {
  for (const fig of $$("[data-stills]")) {
    const imgs = $$(".stills-frame img", fig), steps = $$(".stills-steps button", fig);
    let i = 0, timer = 0, seen = false, held = false;
    const show = (k) => {
      i = (k + imgs.length) % imgs.length;
      imgs.forEach((im, j) => im.classList.toggle("on", j === i));
      steps.forEach((b, j) => b.setAttribute("aria-current", String(j === i)));
    };
    const run = () => { clearInterval(timer); if (seen && !held && !reduceMotion) timer = setInterval(() => show(i + 1), 3600); };
    steps.forEach((b, j) => b.addEventListener("click", () => { held = true; clearInterval(timer); show(j); }, { signal }));
    fig.addEventListener("pointerenter", () => clearInterval(timer), { signal });
    fig.addEventListener("pointerleave", run, { signal });
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.4 });
    io.observe(fig);
    signal.addEventListener("abort", () => { io.disconnect(); clearInterval(timer); });
  }
});

/* ------------------------------------------------------------------ the guide's name: Virgil until you say otherwise */
onPage(function guideName() {
  const input = $("#guide-name"), KEY = "tlonix-guide-name";
  let name = "Virgil";
  try { name = localStorage.getItem(KEY) || name; } catch { /* storage off: the default name */ }
  const paint = () => $$("[data-guide]").forEach((el) => { el.textContent = name; });
  paint();
  if (!input) return;
  input.value = name;
  input.addEventListener("input", () => {
    name = input.value.trim().slice(0, 24) || "Virgil";
    try { localStorage.setItem(KEY, name); } catch { /* not kept */ }
    paint();
    window.dispatchEvent(new Event("tlonix:guide-name"));
  });
});

/* ------------------------------------------------------------------ what the guide would do: the change loop, simulated */
onPage(function simulation() {
  const root = $("#sim");
  if (!root) return;
  const thread = $(".sim-thread", root);
  const name = () => $("[data-guide]")?.textContent || "Virgil";
  const ASKS = {
    wifi: {
      say: t("Your Wi-Fi card is being put to sleep to save power, and it wakes up slowly. I can turn that off."),
      path: "hosts/latitude/configuration.nix",
      diff: ["+ networking.networkmanager.wifi.powersave = false;"],
      explain: t("Wi-Fi power saving will be off. The battery may last a few minutes less."),
    },
    model: {
      say: t("I can install Ollama, which runs open-weight language models on this laptop, without a network."),
      path: "hosts/latitude/configuration.nix",
      diff: ["+ services.ollama.enable = true;"],
      explain: t("A local model runner will start with the system. Models are downloaded only when you choose one."),
    },
    blender: {
      say: t("Blender is in nixpkgs. I'll add it to your packages."),
      path: "home/you.nix",
      diff: ["  home.packages = with pkgs; [", "+   blender", "  ];"],
      explain: t("Blender will be installed for you. Nothing else changes."),
    },
  };
  let gen = 41, busy = false;
  const line = (cls, html) => { const p = document.createElement("div"); p.className = cls; p.innerHTML = html; thread.appendChild(p); return p; };
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));
  const button = (label, cls = "") => `<button type="button" class="btn small ${cls}">${label}</button>`;
  const choose = (el) => new Promise((resolve) => $$("button", el).forEach((b, i) => b.addEventListener("click", () => { $$("button", el).forEach((x) => (x.disabled = true)); resolve(i); }, { once: true })));

  async function run(key, ask) {
    busy = true;
    $$(".chip", root).forEach((c) => (c.disabled = true));
    thread.innerHTML = "";
    line("msg you", esc(ask));
    await wait(600);
    if (key === "delete") {
      const m = line("msg it", `${esc(name())}: ${esc(t("Files in Downloads are your data, not part of the system. A rollback cannot bring them back, so no policy lets me delete them on my own. This needs your yes, now and every time."))}<div class="sim-act">${button(esc(t("Keep them")))} ${button(esc(t("Delete (simulated)")), "quiet")}</div>`);
      const i = await choose(m);
      line("sim-step", esc(i === 0 ? t("Nothing deleted.") : t("In the real system the files would now be gone. That is exactly why it asked.")));
      return done();
    }
    const a = ASKS[key];
    line("msg it", `${esc(name())}: ${esc(a.say)}`);
    await wait(700);
    line("sim-step", `<span class="k">${esc(t("plan"))}</span> ${t("a diff of {file}", { file: `<code>${esc(a.path)}</code>` })}<pre class="diff">${a.diff.map((d) => `<span class="${d.startsWith("+") ? "a" : ""}">${esc(d)}</span>`).join("\n")}</pre>`);
    await wait(900);
    const build = line("sim-step", `<span class="k">${esc(t("prove"))}</span> <code>nixos-rebuild build</code> <span class="sim-run">${esc(t("building…"))}</span>`);
    await wait(1400);
    $(".sim-run", build).textContent = t("built, nothing switched yet");
    await wait(400);
    const ok = line("msg it", `${esc(a.explain)} ${esc(t("It becomes generation {next}; generation {n} stays in the boot menu.", { next: gen + 1, n: gen }))}<div class="sim-act">${button(esc(t("Approve")))} ${button(esc(t("Not now")), "quiet")}</div>`);
    if ((await choose(ok)) === 1) { line("sim-step", esc(t("Declined. Generation {n} is still running; the diff is discarded.", { n: gen }))); return done(); }
    line("sim-step", `<span class="k">${esc(t("approve"))}</span> ${esc(t("in a system dialog {name} cannot answer itself", { name: name() }))}`);
    await wait(700);
    gen += 1;
    const sw = line("sim-step", `<span class="k">${esc(t("switch"))}</span> <code>nixos-rebuild switch</code> <span class="sim-run">${esc(t("activating…"))}</span>`);
    await wait(1100);
    $(".sim-run", sw).textContent = t("generation {n} is running", { n: gen });
    const u = line("msg it", `${esc(t("Done. If anything feels worse, say “undo that”."))}<div class="sim-act">${button(esc(t("Undo that")))} ${button(esc(t("Keep it")), "quiet")}</div>`);
    if ((await choose(u)) === 0) { gen -= 1; line("sim-step", `<span class="k">${esc(t("undo"))}</span> <code>nixos-rebuild switch --rollback</code>: ${esc(t("generation {n} is running again.", { n: gen }))}`); }
    done();
  }
  function done() { busy = false; $$(".chip", root).forEach((c) => (c.disabled = false)); }
  $$(".chip", root).forEach((c) => c.addEventListener("click", () => { if (!busy) run(c.dataset.demo, c.textContent); }));
});

/* ------------------------------------------------------------------ the white paper prints */
onPage(() => $("#print-paper")?.addEventListener("click", () => print()));
