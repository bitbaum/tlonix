// The comparison: one source of truth, rendered as two sides (Tlonix and one other, picked) and an interactive overview.
// v: yes | part | no | plan.  Columns in order of COLS.
const COLS = [OS_NAME, t("NixOS (plain)"), "Fedora Silverblue", "Arch / Omarchy", "Ubuntu / Kubuntu", "macOS", "Windows"];
const L = (t, u) => ({ t, u });
const ROWS = [
  {
    k: t("Rebuild an identical machine on new hardware"),
    check: t("{cmd}; flake.lock pins every input", { cmd: t("nixos-rebuild build --flake github:bitbaum/tlonix#tlonix") }),
    src: [L("nix.dev: flakes", "https://nix.dev/concepts/flakes"), L("Tlonix CI", "https://github.com/bitbaum/tlonix/actions")],
    c: [
      ["part", t("Rebuilt from one pinned flake in automated NixOS VM tests on every commit; real-world testing across diverse laptops is still early.")],
      ["yes", t("Yes, once you have written the whole configuration yourself.")],
      ["part", t("The OS image is declarative; layered packages and user tweaks are reapplied by hand or script.")],
      ["part", t("Omarchy reinstalls its baseline; personal changes are reapplied by hand.")],
      ["no", t("Reinstall, then redo configuration and packages by hand.")],
      ["part", t("Migration Assistant and Time Machine transfer most state, Mac to Mac.")],
      ["part", t("OneDrive restores files and some settings; desktop apps are reinstalled by hand.")],
    ],
  },
  {
    k: t("Roll back a system change"),
    check: "sudo nixos-rebuild switch --rollback · Silverblue: rpm-ostree rollback",
    src: [L("NixOS", "https://nixos.org/manual/nixos/stable/#sec-rollback"), L("Silverblue", "https://docs.fedoraproject.org/en-US/fedora-silverblue/updates-upgrades-rollbacks/"), L("Windows", "https://support.microsoft.com/en-us/windows/use-system-restore-a5ae3ed9-07c4-fd56-45ee-096777ecd14e")],
    c: [
      ["yes", t("Yes: the system and declared settings roll back in one command or from the boot menu, while earlier generations are kept; not personal files or app data.")],
      ["yes", t("Same mechanism, same limits.")],
      ["yes", t("Yes: the system image and /etc; not user home state or /var.")],
      ["part", t("Only with filesystem snapshots (such as Btrfs + Snapper), if configured.")],
      ["part", t("Only with Timeshift or filesystem snapshots you set up.")],
      ["part", t("Time Machine restores files; an OS upgrade cannot be rolled back from Settings.")],
      ["part", t("System Restore points cover selected system state; not every change is covered.")],
    ],
  },
  {
    k: t("An AI agent can change the system, reversibly (as of 2026-12-24)"),
    check: t("Virgil (Meta+Space) changes 59 settings with Keep and Undo; a change to the system is built first and switched with your password (run0)"),
    src: [L(t("Tlonix guide"), "https://github.com/bitbaum/tlonix/tree/main/guide"), L("Omarchy", "https://omarchy.org/"), L("Apple Intelligence", "https://www.apple.com/apple-intelligence/")],
    c: [
      ["part", t("Virgil (Meta+Space) changes 59 settings with Keep and Undo. He can propose any other change to the system: it is built first, switched with your password, and earlier versions stay in the start menu. Not personal files.")],
      ["part", t("Any agent can edit the Nix configuration and rollback catches mistakes, with no guide built in.")],
      ["part", t("Image rollback helps recover from bad updates; no system agent is included.")],
      ["part", t("Omarchy includes developer and AI tools; system edits are mutable unless snapshotted.")],
      ["no", t("No reversible system-configuration agent ships by default.")],
      ["no", t("Apple Intelligence focuses on apps and writing rather than declarative OS administration.")],
      ["no", t("No declarative, reversible system-configuration agent ships by default.")],
    ],
  },
  {
    k: t("Privacy: you hold the keys"),
    check: t("network calls are audited in the manual ledger; preview ISO enables LUKS2 encryption by default"),
    src: [L("BitLocker key", "https://support.microsoft.com/en-us/windows/finding-your-bitlocker-recovery-key-in-windows-6b71ad27-0b89-ea08-f143-056f5ab347d6"), L("FileVault", "https://support.apple.com/guide/mac-help/mh11785/mac"), L("Tlonix ISO", "https://github.com/bitbaum/tlonix/tree/main/distro/iso")],
    c: [
      ["yes", t("No account required; our own code sends only a coarse weather lookup (~11 km) when enabled. Preview installer ISO enables LUKS2 disk encryption by default.")],
      ["yes", t("No account required; you control every service.")],
      ["yes", t("No account required.")],
      ["yes", t("No account required; you control every service.")],
      ["yes", t("No account required; optional telemetry prompt at setup.")],
      ["part", t("Strong local encryption, but closed source and centred on an Apple Account.")],
      ["no", t("A Microsoft account is pushed at setup and BitLocker recovery keys are often backed up to it.")],
    ],
  },
  {
    k: t("The laptop is lost or stolen"),
    check: t("install on new hardware, then {cmd}", { cmd: "nixos-rebuild switch --flake" }),
    src: [L("Activation Lock", "https://support.apple.com/en-us/102541"), L("Time Machine", "https://support.apple.com/en-us/104984")],
    c: [
      ["part", t("The system rebuilds from your flake and LUKS2 protects the disk; guided encrypted backups and key revocation are planned.")],
      ["part", t("The system rebuilds if you kept your flake elsewhere; backups are up to you.")],
      ["part", t("Reinstall and re-layer packages; backups are up to you.")],
      ["part", t("Reinstall the baseline; tweaks and backups are up to you.")],
      ["no", t("Reinstall and reconfigure; backups are up to you.")],
      ["yes", t("Best today: Find My, Activation Lock, FileVault and full Time Machine restore.")],
      ["part", t("Find my device, BitLocker and OneDrive; desktop apps are reinstalled by hand.")],
    ],
  },
  {
    k: t("Your laptop is weak"),
    check: "tlonix.profile = \"light\"; · nix.distributedBuilds = true;",
    src: [L("Tlonix Light + Looks", "https://github.com/bitbaum/tlonix/tree/main/distro"), L("Nix: distributed builds", "https://nix.dev/manual/nix/latest/advanced-topics/distributed-builds"), L("Windows 11", "https://www.microsoft.com/en-us/windows/windows-11-specifications")],
    c: [
      ["yes", t("Ships a Light profile with compressed zram swap plus Still and Calm sky looks (held still, the sky cost less than one percent of one processor core without a GPU in our test), and inherits Nix remote builds. Automatic Orbis compute borrowing is planned.")],
      ["yes", t("Minimal installs run lean on old hardware, and Nix remote builders can be configured by hand.")],
      ["part", t("Runs well on modest hardware; remote build offloading requires your own setup.")],
      ["part", t("Lean by default on older hardware; build offloading requires your own setup.")],
      ["part", t("Lighter flavours exist; remote build offloading requires your own setup.")],
      ["no", t("No build offloading; newer macOS releases periodically drop older Macs.")],
      ["no", t("No offloading; Windows 11 requires TPM 2.0 and newer CPUs, excluding many older laptops.")],
    ],
  },
  {
    k: t("App availability"),
    check: "search.nixos.org/packages",
    src: [L("Repology", "https://repology.org/repositories/statistics"), L("nixpkgs", "https://search.nixos.org/packages")],
    c: [
      ["part", t("Access to the full nixpkgs catalogue; no native Adobe Creative Cloud or Microsoft Office.")],
      ["part", t("Same nixpkgs catalogue; some unpatched vendor binaries need packaging.")],
      ["part", t("Flathub desktop apps plus Toolbox or Distrobox containers.")],
      ["part", t("Arch repositories and the AUR cover most open software; same commercial gaps.")],
      ["part", t("Most Linux commercial vendors target Ubuntu packages first.")],
      ["yes", t("Strong commercial creative and productivity catalogue.")],
      ["yes", t("Widest catalogue for PC games and Windows enterprise software.")],
    ],
  },
  {
    k: t("Hardware polish"),
    check: t("automated NixOS VM checks on every commit; model profiles via nixos-hardware"),
    src: [L("nixos-hardware", "https://github.com/NixOS/nixos-hardware"), L("Ubuntu certified", "https://ubuntu.com/certified"), L("Tlonix CI", "https://github.com/bitbaum/tlonix/actions")],
    c: [
      ["part", t("Works on standard x86-64 laptops and inherits nixos-hardware profiles; no certified hardware list yet.")],
      ["part", t("Same Linux kernel support plus nixos-hardware profiles.")],
      ["part", t("Recent Linux kernels and good laptop defaults.")],
      ["part", t("Very recent kernels; more manual hardware tuning.")],
      ["yes", t("Broad vendor-certified laptop list from Dell, Lenovo and HP.")],
      ["yes", t("Tightly integrated with Apple hardware; no third-party PCs.")],
      ["yes", t("Broadest OEM driver support across PC hardware.")],
    ],
  },
  {
    k: t("Battery"),
    check: "upower -i $(upower -e | grep BAT)",
    src: [L("power-profiles-daemon", "https://gitlab.freedesktop.org/upower/power-profiles-daemon"), L("TLP", "https://linrunner.de/tlp/"), L("UPower", "https://upower.freedesktop.org/")],
    c: [
      ["part", t("Standard Linux power management; no in-house battery benchmark published yet, and Linux laptops generally trail Apple Silicon Macs.")],
      ["part", t("Standard Linux power management; depends on model and tuning.")],
      ["part", t("Standard Linux power management with power-profiles-daemon.")],
      ["part", t("Depends on your power-management setup and hardware.")],
      ["part", t("Good on vendor-certified laptops; varies elsewhere.")],
      ["yes", t("Strong battery life on Apple Silicon laptops.")],
      ["part", t("Varies widely by laptop vendor and factory firmware tuning.")],
    ],
  },
  {
    k: t("Cost and openness"),
    check: t("gh repo view bitbaum/tlonix --json url,licenseInfo"),
    src: [L(t("Tlonix MIT Licence"), "https://github.com/bitbaum/tlonix/blob/main/LICENSE"), L("Free software", "https://www.gnu.org/philosophy/free-sw.html")],
    c: [
      ["yes", t("Free and open source under the MIT Licence at github.com/bitbaum/tlonix. Ships no proprietary apps by default.")],
      ["yes", t("Free and open source.")],
      ["yes", t("Free and open source.")],
      ["yes", t("Free and open source.")],
      ["yes", t("Free and open source.")],
      ["part", t("Included with Apple hardware; closed source.")],
      ["no", t("Paid licence; closed source.")],
    ],
  },
  {
    k: t("Tools for builders"),
    check: t("nix develop · nix profile list"),
    src: [L("nix.dev", "https://nix.dev/"), L("nix-ros-overlay", "https://github.com/lopsided98/nix-ros-overlay"), L("REP 2000", "https://www.ros.org/reps/rep-2000.html")],
    c: [
      ["yes", t("Per-project reproducible shells via nix develop, full nixpkgs toolchains, and ROS 2 via community overlays. Claude Code, Codex or OpenCode come after one yes to Virgil.")],
      ["yes", t("Same Nix developer tooling, assembled yourself.")],
      ["part", t("Toolbox and Distrobox containers for development environments.")],
      ["yes", t("Strong developer defaults out of the box.")],
      ["yes", t("The upstream reference platform for ROS 2 and many SDKs.")],
      ["part", t("Strong Unix developer tools; native ROS 2 support is limited.")],
      ["part", t("Linux toolchains run through WSL2.")],
    ],
  },
];
const V_LABEL = { yes: t("yes"), part: t("partly"), no: t("no"), plan: t("planned") };
const glyph = (v) => `<i class="v ${v}" role="img" aria-label="${V_LABEL[v]}"></i>`;
// Tlonix on the left, one other system on the right, chosen with a pill. Nothing scrolls sideways, nothing sticks.
onPage(() => {
  const host = $("#cmp");
  if (!host) return;
  let other = 5; // macOS first: the comparison people ask for most
  const pills = COLS.slice(1).map((c, i) => `<button type="button" data-i="${i + 1}" aria-pressed="false">${esc(c)}</button>`).join("");
  host.innerHTML = `
    <div class="cmp-pick" role="group" aria-label="${esc(t("Compare {os} with", { os: COLS[0] }))}">${pills}</div>
    <div class="cmp-cols" aria-hidden="true"><span></span><span class="us">${esc(COLS[0])}</span><span class="them"></span></div>
    <ol class="cmp-rows" aria-live="polite"></ol>`;
  const rows = $(".cmp-rows", host);
  function draw() {
    $$(".cmp-pick button", host).forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.i === other)));
    $(".cmp-cols .them", host).textContent = COLS[other];
    rows.innerHTML = ROWS.map((r) => {
      const [uv, ut] = r.c[0], [ov, ot] = r.c[other];
      return `<li class="cmp-row">
        <h3>${esc(r.k)}</h3>
        <div class="cmp-side us">${glyph(uv)}<span class="who">${esc(COLS[0])}</span><p>${esc(ut)}</p></div>
        <div class="cmp-side them">${glyph(ov)}<span class="who">${esc(COLS[other])}</span><p>${esc(ot)}</p></div>
        <details class="cmp-ev"><summary>${esc(t("Evidence"))}</summary><code class="check">${esc(r.check)}</code>${r.src.length ? `<p class="src">${r.src.map((s) => `<a href="${esc(s.u)}">${esc(s.t)}</a>`).join("")}</p>` : ""}</details>
      </li>`;
    }).join("");
    $$("code.check", rows).forEach((el) => { el.tabIndex = 0; el.title = t("Copy"); el.addEventListener("click", () => navigator.clipboard?.writeText(el.textContent.replace(/\s+#.*$/, "").trim())); });
  }
  $$(".cmp-pick button", host).forEach((b) => b.addEventListener("click", () => { other = +b.dataset.i; draw(); }));
  draw();

  // every system at a glance: every cell explains itself on hover and on click
  const glance = $("#compare-glance");
  if (glance) {
    // default open on row 5 (weak laptop) for Tlonix so explanations are immediately visible
    let activeR = 5, activeC = 0;
    glance.innerHTML = `<caption class="sr">${esc(t("Every system against every criterion: yes, partly, no or planned"))}</caption>
      <thead><tr><th scope="col"><span class="sr">${esc(t("Criterion"))}</span></th>${COLS.map((c, i) => `<th scope="col"${i === 0 ? ' class="us"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>
      <tbody>${ROWS.map((r, ri) => `<tr><th scope="row">${esc(r.k)}</th>${r.c.map(([v, txt], ci) => `<td${ci === 0 ? ' class="us"' : ""}><button type="button" class="glance-cell" data-r="${ri}" data-c="${ci}" title="${esc(COLS[ci] + " — " + V_LABEL[v] + ": " + txt)}" aria-pressed="false">${glyph(v)}<span class="sr">${esc(COLS[ci] + ": " + V_LABEL[v])}</span></button></td>`).join("")}</tr>`).join("")}</tbody>`;
    const note = document.createElement("div");
    note.className = "glance-detail";
    note.setAttribute("aria-live", "polite");
    glance.insertAdjacentElement("afterend", note);
    const renderDetail = () => {
      const r = ROWS[activeR], [v, txt] = r.c[activeC];
      $$(".glance-cell", glance).forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.r === activeR && +b.dataset.c === activeC)));
      note.innerHTML = `
        <p class="glance-detail-head">${glyph(v)}<strong>${esc(COLS[activeC])}</strong><span class="glance-detail-sep" aria-hidden="true">·</span><span>${esc(r.k)}</span><span class="glance-detail-hint">${esc(t("Select any cell to read its reason and sources."))}</span></p>
        <p class="glance-detail-body">${esc(txt)}</p>
        <div class="glance-detail-ev"><code class="check">${esc(r.check)}</code>${r.src.length ? `<p class="src">${r.src.map((s) => `<a href="${esc(s.u)}">${esc(s.t)}</a>`).join("")}</p>` : ""}</div>`;
      const ck = $("code.check", note);
      if (ck) { ck.tabIndex = 0; ck.title = t("Copy"); ck.addEventListener("click", () => navigator.clipboard?.writeText(ck.textContent.replace(/\s+#.*$/, "").trim())); }
    };
    $$(".glance-cell", glance).forEach((b) => b.addEventListener("click", () => {
      activeR = +b.dataset.r;
      activeC = +b.dataset.c;
      if (activeC > 0 && activeC !== other) { other = activeC; draw(); }
      renderDetail();
    }));
    renderDetail();
  }
});
