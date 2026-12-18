// The comparison: one source of truth, rendered as two sides (Tlonix and one other, picked) and a glyph-only overview.
// v: yes | part | no | plan.  Columns in order of COLS.
const COLS = [OS_NAME, "NixOS (plain)", "Fedora Silverblue", "Arch / Omarchy", "Ubuntu / Kubuntu", "macOS", "Windows"];
const L = (t, u) => ({ t, u });
const ROWS = [
  {
    k: "Rebuild an identical machine on new hardware",
    check: "nixos-rebuild build --flake ~/nixos-config#nixos; flake.lock pins every input",
    src: [L("nix.dev: flakes", "https://nix.dev/concepts/flakes")],
    c: [
      ["part", "Partly: the configuration, from the flake; untested on a second machine."],
      ["yes", "Yes, once you have written the whole configuration yourself."],
      ["part", "The OS image, yes. Your own changes, by hand."],
      ["part", "Omarchy reinstalls its baseline; your tweaks by hand."],
      ["no", "Reinstall, then redo everything by hand."],
      ["part", "Migration Assistant and Time Machine get close, Mac to Mac."],
      ["part", "OneDrive restores files and some settings; apps by hand."],
    ],
  },
  {
    k: "Roll back a system change",
    check: "sudo nixos-rebuild switch --rollback · Silverblue: rpm-ostree rollback",
    src: [L("NixOS", "https://nixos.org/manual/nixos/stable/#sec-rollback"), L("Silverblue", "https://docs.fedoraproject.org/en-US/fedora-silverblue/updates-upgrades-rollbacks/"), L("Windows", "https://support.microsoft.com/en-us/windows/use-system-restore-a5ae3ed9-07c4-fd56-45ee-096777ecd14e")],
    c: [
      ["yes", "Yes: the system and declared user settings, while the generation is kept; not files or app data."],
      ["yes", "Same mechanism, same limits."],
      ["yes", "Yes: the system image and /etc; not layered user settings or /var."],
      ["part", "Only with filesystem snapshots, if set up."],
      ["part", "Only with Timeshift or snapshots you set up."],
      ["part", "Time Machine restores files; an OS update can't be undone from Settings."],
      ["part", "System Restore points; not every change is covered."],
    ],
  },
  {
    k: "An AI agent can change the system, reversibly (as of 2026-12-18)",
    check: "an agent's change is a diff to the flake; a bad one is the previous boot entry",
    src: [L("Omarchy", "https://omarchy.org/")],
    c: [
      ["part", "The loop works by hand on one laptop; nothing but convention stops the agent today. The guide's window and its approval step are planned."],
      ["part", "Any agent can edit the config and rollback catches it; nothing set up."],
      ["part", "Image rollback helps; no agent tooling included."],
      ["part", "Omarchy ships AI tools; system changes are not versioned."],
      ["plan", "Announced: opt-in agentic workflows under snap confinement."],
      ["no", "Apple Intelligence does not administer the system."],
      ["part", "Preview: agents in a separate account and workspace; system changes are not versioned."],
    ],
  },
  {
    k: "Privacy: you hold the keys",
    check: "the network ledger lists the calls found so far; it is not yet complete",
    src: [L("BitLocker key", "https://support.microsoft.com/en-us/windows/finding-your-bitlocker-recovery-key-in-windows-6b71ad27-0b89-ea08-f143-056f5ab347d6"), L("FileVault", "https://support.apple.com/guide/mac-help/mh11785/mac")],
    c: [
      ["yes", "No account; our own code sends only the weather request. Disk encryption by default arrives with the installer (planned)."],
      ["yes", "No account; you decide everything."],
      ["yes", "No account required."],
      ["yes", "No account; you decide everything."],
      ["yes", "Mostly; some opt-in reporting prompts."],
      ["part", "Strong protections, but closed source and built around an Apple Account."],
      ["no", "A Microsoft account is pushed at setup; the BitLocker key is often stored in it."],
    ],
  },
  {
    k: "The laptop is lost or stolen",
    check: "install on new hardware, then nixos-rebuild switch --flake",
    src: [L("Activation Lock", "https://support.apple.com/en-us/102541"), L("Time Machine", "https://support.apple.com/en-us/104984")],
    c: [
      ["part", "The system comes back from the flake; encrypted secrets, backup and key revocation are planned."],
      ["part", "The system comes back if you kept the config elsewhere; data is your job."],
      ["part", "Reinstall, re-add apps; data is your job."],
      ["part", "Reinstall the baseline; tweaks and data are your job."],
      ["no", "Reinstall and redo; data is your job."],
      ["yes", "Best today: Find My, Activation Lock, FileVault, restore from backup."],
      ["part", "Find my device, BitLocker, OneDrive; apps by hand."],
    ],
  },
  {
    k: "Your laptop is weak",
    check: "nix.distributedBuilds = true; nix.buildMachines = [ … ];",
    src: [L("Nix: distributed builds", "https://nix.dev/manual/nix/latest/advanced-topics/distributed-builds"), L("Windows 11", "https://www.microsoft.com/en-us/windows/windows-11-specifications")],
    c: [
      ["plan", "Planned: borrow power from your machines and Loki compute. Nix remote builds work by hand today."],
      ["yes", "Remote builders, configured by hand."],
      ["part", "Possible with your own scripts."],
      ["part", "Possible with your own scripts; lean by default."],
      ["part", "Possible with your own scripts."],
      ["no", "No offloading; new macOS versions also drop older Macs."],
      ["no", "No; Windows 11 requires TPM 2.0, which excludes many older laptops."],
    ],
  },
  {
    k: "App availability",
    check: "search.nixos.org/packages",
    src: [L("Repology", "https://repology.org/repositories/statistics"), L("nixpkgs", "https://search.nixos.org/packages")],
    c: [
      ["part", "A huge open-source catalogue; no native Adobe or Microsoft Office."],
      ["part", "Same; some vendor binaries need repackaging."],
      ["part", "Flathub, plus containers for the rest."],
      ["part", "The AUR has almost everything open; same commercial gaps."],
      ["part", "Most vendors ship Linux apps for Ubuntu first."],
      ["yes", "Best for creative professional apps."],
      ["yes", "Widest of all, especially games and enterprise tools."],
    ],
  },
  {
    k: "Hardware polish",
    check: "the reference: Dell Latitude 5420, Plasma 6, Wayland",
    src: [L("nixos-hardware", "https://github.com/NixOS/nixos-hardware"), L("Ubuntu certified", "https://ubuntu.com/certified")],
    c: [
      ["part", "Good on common laptops; no list of tested models yet."],
      ["part", "Same; nixos-hardware profiles help."],
      ["part", "Good; recent kernels."],
      ["part", "Good; newest kernels, more do-it-yourself."],
      ["yes", "The best of Linux: vendor-certified laptops."],
      ["yes", "Apple hardware only, and the most polished there is."],
      ["yes", "The broadest hardware, with vendor drivers."],
    ],
  },
  {
    k: "Battery",
    check: "upower -i $(upower -e | grep BAT)",
    src: [],
    c: [
      ["part", "Typical Linux battery life: below a Mac."],
      ["part", "Typical Linux battery life."],
      ["part", "Typical Linux battery life."],
      ["part", "Typical Linux battery life; depends on your tuning."],
      ["part", "Typical Linux; certified models fare best."],
      ["yes", "The best there is, on Apple silicon."],
      ["part", "Varies by vendor; usually tuned at the factory."],
    ],
  },
  {
    k: "Cost and openness",
    check: "nix eval ~/nixos-config#nixosConfigurations.nixos.pkgs.code-cursor.meta.license.free",
    src: [L("Free software", "https://www.gnu.org/philosophy/free-sw.html")],
    c: [
      ["plan", "Will be open source; licence not chosen yet. Some default apps are proprietary, and labelled."],
      ["yes", "Free and open source."],
      ["yes", "Free and open source."],
      ["yes", "Free and open source."],
      ["yes", "Free and open source."],
      ["part", "Included with a Mac; closed source."],
      ["no", "A paid licence; closed source."],
    ],
  },
  {
    k: "Tools for builders",
    check: "nix develop · ls /etc/profiles/per-user/g/bin",
    src: [L("nix-ros-overlay", "https://github.com/lopsided98/nix-ros-overlay"), L("REP 2000", "https://www.ros.org/reps/rep-2000.html")],
    c: [
      ["yes", "Coding agents preinstalled; per-project toolchains; ROS 2 via a community overlay."],
      ["yes", "The same tools, assembled yourself."],
      ["part", "Toolbox and distrobox containers."],
      ["yes", "Omarchy's developer defaults are excellent."],
      ["yes", "The reference platform for ROS 2."],
      ["part", "Great Unix tools; ROS 2 support is limited."],
      ["part", "Through WSL2."],
    ],
  },
];
const V_LABEL = { yes: "yes", part: "partly", no: "no", plan: "planned" };
const glyph = (v) => `<i class="v ${v}" role="img" aria-label="${V_LABEL[v]}"></i>`;
// Tlonix on the left, one other system on the right, chosen with a pill. Nothing scrolls sideways, nothing sticks.
onPage(() => {
  const host = $("#cmp");
  if (!host) return;
  let other = 5; // macOS first: the comparison people ask for most
  const pills = COLS.slice(1).map((c, i) => `<button type="button" data-i="${i + 1}" aria-pressed="false">${esc(c)}</button>`).join("");
  host.innerHTML = `
    <div class="cmp-pick" role="group" aria-label="Compare ${esc(COLS[0])} with">${pills}</div>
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
        <details class="cmp-ev"><summary>Evidence</summary><code class="check">${esc(r.check)}</code>${r.src.length ? `<p class="src">${r.src.map((s) => `<a href="${esc(s.u)}">${esc(s.t)}</a>`).join("")}</p>` : ""}</details>
      </li>`;
    }).join("");
    $$("code.check", rows).forEach((el) => { el.tabIndex = 0; el.title = "Copy"; el.addEventListener("click", () => navigator.clipboard?.writeText(el.textContent.replace(/\s+#.*$/, "").trim())); });
  }
  $$(".cmp-pick button", host).forEach((b) => b.addEventListener("click", () => { other = +b.dataset.i; draw(); }));
  draw();

  // every system at a glance: glyphs only, for wide screens
  const glance = $("#compare-glance");
  if (glance) glance.innerHTML = `<caption class="sr">Every system against every criterion: yes, partly, no or planned</caption>
    <thead><tr><th scope="col"><span class="sr">Criterion</span></th>${COLS.map((c, i) => `<th scope="col"${i === 0 ? ' class="us"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${ROWS.map((r) => `<tr><th scope="row">${esc(r.k)}</th>${r.c.map(([v], i) => `<td${i === 0 ? ' class="us"' : ""}>${glyph(v)}</td>`).join("")}</tr>`).join("")}</tbody>`;
});
