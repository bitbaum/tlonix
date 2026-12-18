// The comparison: one source of truth, rendered as a table on wide screens and as a two-column picker on phones.
// v: yes | part | no | plan.  Columns in order of COLS.
const COLS = [OS_NAME, "NixOS (plain)", "Fedora Silverblue", "Arch / Omarchy", "Ubuntu / Kubuntu", "macOS", "Windows"];
const L = (t, u) => ({ t, u });
const ROWS = [
  {
    k: "Rebuild an identical machine on new hardware",
    check: "nixos-rebuild build --flake ~/nixos-config#nixos; flake.lock pins every input",
    src: [L("nix.dev: flakes", "https://nix.dev/concepts/flakes")],
    c: [
      ["yes", "From the flake: apps, settings, desktop. A third-machine test is planned."],
      ["yes", "Yes, once you have written the whole configuration yourself."],
      ["part", "The OS image, yes. Your own changes, by hand."],
      ["part", "Omarchy reinstalls its baseline; your tweaks by hand."],
      ["no", "Reinstall, then redo everything by hand."],
      ["part", "Migration Assistant and Time Machine get close, Mac to Mac."],
      ["part", "OneDrive restores files and some settings; apps by hand."],
    ],
  },
  {
    k: "Roll back any change",
    check: "sudo nixos-rebuild switch --rollback · Silverblue: rpm-ostree rollback",
    src: [L("NixOS", "https://nixos.org/manual/nixos/stable/#sec-rollback"), L("Silverblue", "https://docs.fedoraproject.org/en-US/fedora-silverblue/updates-upgrades-rollbacks/"), L("Windows", "https://support.microsoft.com/en-us/windows/use-system-restore-a5ae3ed9-07c4-fd56-45ee-096777ecd14e")],
    c: [
      ["yes", "Every rebuild is a generation; pick any one at boot."],
      ["yes", "Same mechanism."],
      ["part", "The system image, yes; your home settings, no."],
      ["part", "Only with filesystem snapshots, if set up."],
      ["part", "Only with Timeshift or snapshots you set up."],
      ["part", "Time Machine restores files; an OS update can't be undone from Settings."],
      ["part", "System Restore points; not every change is covered."],
    ],
  },
  {
    k: "An AI agent can operate the system safely",
    check: "an agent's change is a diff to the flake; a bad one is the previous boot entry",
    src: [L("Omarchy", "https://omarchy.org/")],
    c: [
      ["part", "The loop works today, by hand, on the reference laptop; the guide's window is planned."],
      ["part", "Any agent can edit the config and rollback catches it; nothing set up."],
      ["part", "Image rollback helps; no agent tooling included."],
      ["part", "Omarchy ships AI tools; system changes are not versioned."],
      ["no", "Nothing built in."],
      ["no", "Apple Intelligence does not administer the system."],
      ["part", "Copilot is built in; system changes are not versioned."],
    ],
  },
  {
    k: "Privacy: you hold the keys",
    check: "the network ledger lists every call the system makes",
    src: [L("BitLocker key", "https://support.microsoft.com/en-us/windows/finding-your-bitlocker-recovery-key-in-windows-6b71ad27-0b89-ea08-f143-056f5ab347d6"), L("FileVault", "https://support.apple.com/guide/mac-help/mh11785/mac")],
    c: [
      ["yes", "No account, no telemetry. Disk encryption by default arrives with the installer (planned)."],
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
      ["yes", "Free and open source; some default apps are proprietary, and labelled."],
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
const srcHTML = (r) => (r.src.length ? `<span class="src">${r.src.map((s) => `<a href="${esc(s.u)}">${esc(s.t)}</a>`).join("")}</span>` : "");
const table = $("#compare-table");
if (table) {
  const head = `<thead><tr><th scope="col">Criterion</th>${COLS.map((c, i) => `<th scope="col"${i === 0 ? ' class="us"' : ""}>${esc(c)}</th>`).join("")}</tr></thead>`;
  const body = ROWS.map(
    (r) =>
      `<tr><th scope="row">${esc(r.k)}<code class="check">${esc(r.check)}</code>${srcHTML(r)}</th>${r.c
        .map(([v, t], i) => `<td${i === 0 ? ' class="us"' : ""}><span class="cell"><i class="v ${v}" role="img" aria-label="${V_LABEL[v]}"></i><span>${esc(t)}</span></span></td>`)
        .join("")}</tr>`,
  ).join("");
  table.insertAdjacentHTML("beforeend", head + `<tbody>${body}</tbody>`);
}
const mob = $("#cmp-mobile");
if (mob) {
  let other = 5; // macOS first: the comparison people ask for most
  const draw = () => {
    mob.innerHTML =
      `<div class="picker" role="group" aria-label="Compare with">${COLS.slice(1).map((c, i) => `<button type="button" aria-pressed="${i + 1 === other}" data-i="${i + 1}">${esc(c)}</button>`).join("")}</div>` +
      ROWS.map((r) => {
        const [uv, ut] = r.c[0], [ov, ot] = r.c[other];
        return `<div class="cmp-card"><h3>${esc(r.k)}</h3><div class="pair"><div class="us-col us"><span class="who"><i class="v ${uv}" role="img" aria-label="${V_LABEL[uv]}"></i>${esc(COLS[0])}</span><span>${esc(ut)}</span></div><div><span class="who"><i class="v ${ov}" role="img" aria-label="${V_LABEL[ov]}"></i>${esc(COLS[other])}</span><span>${esc(ot)}</span></div></div><code class="check">${esc(r.check)}</code></div>`;
      }).join("");
    $$(".picker button", mob).forEach((b) => b.addEventListener("click", () => { other = +b.dataset.i; draw(); $(`.picker button[data-i="${other}"]`, mob).focus(); }));
  };
  draw();
}

