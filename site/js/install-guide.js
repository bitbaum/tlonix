// Tailored install guide on install.html: two quick questions (your current computer +
// how familiar you are with Linux) render the calmest exact path — zero scary jargon for
// first-timers from Windows or Mac, crisp verification & dd/flake commands for technical users.
(function () {
  // One file, from Cloudflare R2 (GitHub takes no file of 2 GiB or more, so the
  // release there carries the same image in parts, as a second source).
  const ISO_URL = "https://pub-8a40384eee3f4cf596e08b8fb93d57c9.r2.dev/v0.3.0-preview/tlonix-0.3.0-preview-x86_64.iso";
  const SHA_URL = ISO_URL + ".sha256";
  const RELEASE_URL = "https://github.com/bitbaum/tlonix/releases/tag/v0.3.0-preview";
  const DOCS_URL = "https://github.com/bitbaum/tlonix/blob/main/docs/install.md";

  const BTN_PRI = ["btn", "primary"].join(" ");
  const BTN_QUIET = ["btn", "quiet"].join(" ");
  const NIX_CMD = [
    ["cd", "/etc/nixos"].join(" "),
    ["sudo", "nix", "--extra-experimental-features", "'nix-command", "flakes'", "flake", "init", "-t", "github:bitbaum/tlonix"].join(" "),
    ["sudo", "nixos-rebuild", "switch", "--flake", "/etc/nixos#tlonix"].join(" "),
  ].join("\n");
  const WIN_TECH_CMD = [
    ["Get-FileHash", "tlonix-0.3.0-preview-x86_64.iso", "-Algorithm", "SHA256"].join(" "),
    ["Get-Content", "tlonix-0.3.0-preview-x86_64.iso.sha256"].join(" "),
  ].join("\n");

  function detectOS() {
    const ua = (navigator.userAgent || "").toLowerCase();
    if (ua.includes("windows")) return "windows";
    if (/mac\s*os|macintosh/.test(ua)) return "mac";
    if (ua.includes("linux")) return "linux";
    return "windows";
  }

  function cmdBlock(code, big = false) {
    return `<div class="cmd${big ? " big" : ""}"><button type="button" class="cmd-copy">${esc(t("Copy"))}</button><pre><code>${esc(code)}</code></pre></div>`;
  }

  function bootKeysTable() {
    const rows = [
      ["Dell, Lenovo, Acer", "F12 (or Fn + F12)"],
      ["HP", "F9 (or Esc)"],
      ["ASUS", "Esc (or F8)"],
      ["MSI, Gigabyte", "F11 / F12"],
      ["Microsoft Surface", t("Hold Volume Down, then press Power")],
    ];
    return `<div class="inst-keys">${rows.map(([brand, key]) => `<div><b>${esc(brand)}</b><span>${esc(key)}</span></div>`).join("")}</div>`;
  }

  // What to do when the stick does not start the computer, in the order it can go wrong.
  function notStarting() {
    const lines = [
      [t("The stick is not in the list:"), t("switch the computer off, plug the stick into another USB port, and try again. If it is still missing, write the stick once more.")],
      [t("If Windows is on this computer, before you change Secure Boot:"), t("find your BitLocker recovery key, or switch device encryption off in Windows and wait until it has finished. Otherwise Windows may ask for that key and not start without it. Switch Secure Boot on again before you start Windows.")],
      [t("It says 'Security Violation', or Windows starts instead:"), t("Secure Boot is on, and the preview is not signed. Restart, tap the setup key (usually F2, F10 or Del), switch Secure Boot off under Security or Boot, save, and restart.")],
      [t("The menu comes, then the screen stays black:"), t("start again and choose the line with 'plain graphics', if the menu has it. For a computer from this year, try the one with 'newest Linux'.")],
    ];
    return `<details class="how"><summary>${esc(t("If it does not start"))}</summary><div class="how-body">
      ${lines.map(([what, then]) => `<p><b>${esc(what)}</b> ${esc(then)}</p>`).join("")}
      <p><button type="button" class="${BTN_QUIET}" data-ask="${esc(t("How do I turn off Secure Boot on my laptop to try Tlonix?"))}">${esc(t("Ask Virgil for your laptop model"))}</button></p>
    </div></details>`;
  }

  function stepCard(num, title, body) {
    return `<li class="inst-step"><span class="inst-num" aria-hidden="true">${esc(num)}</span><div class="inst-body"><h3>${esc(title)}</h3>${body}</div></li>`;
  }

  function renderPlan(os, level) {
    if (os === "nixos") {
      return `
        <div class="inst-safe"><b>${esc(t("You already have NixOS."))}</b> ${esc(t("Skip the USB stick completely — add Tlonix to your existing machine in three commands, and roll back to your current system at any time."))}</div>
        <ol class="inst-steps">
          ${stepCard("1", t("Open a terminal and switch to Tlonix"),
            `<p>${esc(t("These three lines write /etc/nixos/flake.nix around your existing configuration.nix and build the full Tlonix desktop (KDE Plasma 6, live sky, 12 Worlds, Kitty + Zellij, and Virgil):"))}</p>
            ${cmdBlock(NIX_CMD, true)}
            <p class="inst-sub">${esc(t("Log out and back in, or restart. Already manage your system with a flake? Jump to the module options below."))}</p>
            <div class="cta"><a class="${BTN_PRI}" href="#nixos">${esc(t("See flake inputs & options"))}</a><a class="${BTN_QUIET}" href="#undo">${esc(t("How rollback works"))}</a></div>`)}
        </ol>`;
    }

    if (level === "beginner") {
      const safe = `<div class="inst-safe"><b>${esc(t("Safe to try — nothing on your computer is erased."))}</b> ${esc(t("Booting from a USB stick runs Tlonix in memory. Unplug the stick and restart, and your current system comes right back untouched."))}</div>`;

      if (os === "windows") {
        return `
          ${safe}
          <p class="inst-prep">${esc(t("What you need: any 64-bit Windows PC (almost every PC from the last 12+ years), one spare USB stick (8 GB or larger — files on that stick will be erased), and about 15 minutes."))}</p>
          <ol class="inst-steps">
            ${stepCard("1", t("Download Tlonix"),
              `<p>${esc(t("One file, about 4.8 GB. It goes to your Downloads folder."))}</p>
              <div class="cta"><a class="${BTN_PRI}" href="${ISO_URL}">${esc(t("Download Tlonix 0.3.0-preview"))}</a></div>`)}
            ${stepCard("2", t("Put Tlonix onto your USB stick (point and click)"),
              `<p>${esc(t("Download the free app balenaEtcher (or Rufus). Plug in your spare USB stick, pick the Tlonix file you downloaded, pick your USB stick, and click Flash."))}</p>
              <div class="cta"><a class="btn" href="https://etcher.balena.io/">${esc(t("Get balenaEtcher"))}</a><a class="${BTN_QUIET}" href="https://rufus.ie/">${esc(t("Or Rufus"))}</a></div>`)}
            ${stepCard("3", t("Restart and choose the USB stick"),
              `<p>${esc(t("Leave the USB stick plugged in, restart Windows, and immediately tap your PC's Boot Menu key until a list appears. Pick your USB stick."))}</p>
              ${bootKeysTable()}
              ${notStarting()}`)}
            ${stepCard("4", t("Explore live — install only when you want to"),
              `<p>${esc(t("You arrive on the live Tlonix desktop, and your Windows drive is untouched. Press Meta+Space anytime to ask Virgil anything. When you're ready to keep Tlonix, open Install Tlonix on the desktop. It takes the whole disk and deletes Windows with every file on it, so copy what you need first. The disk is encrypted unless you untick that."))}</p>
              <div class="cta"><button type="button" class="btn" data-ask="${esc(t("I'm switching from Windows to Tlonix for the first time. Walk me through it."))}">${esc(t("Stuck? Ask Virgil"))}</button><a class="${BTN_QUIET}" href="apps.html">${esc(t("See Windows app alternatives"))}</a></div>`)}
          </ol>`;
      }

      if (os === "mac") {
        return `
          <div class="inst-call"><b>${esc(t("Check which Mac you have first (Apple menu → About This Mac):"))}</b>
            <ul>
              <li><b>${esc(t("Intel Mac (2020 or older):"))}</b> ${esc(t("Boots directly from a USB stick — follow the four steps below."))}</li>
              <li><b>${esc(t("Apple Silicon Mac (M1, M2, M3, M4):"))}</b> ${esc(t("Honest note: the 0.3.0-preview USB installer is for Intel & AMD processors. Native Apple Silicon hardware install isn't ready yet — you can try Tlonix safely today inside the free UTM app on macOS, or on a spare Intel/AMD laptop."))} <a href="https://mac.getutm.app/">${esc(t("Get UTM"))}</a></li>
            </ul>
          </div>
          ${safe}
          <ol class="inst-steps">
            ${stepCard("1", t("Download Tlonix"),
              `<p>${esc(t("One file, about 4.8 GB. It goes to your Downloads folder."))}</p>
              <div class="cta"><a class="${BTN_PRI}" href="${ISO_URL}">${esc(t("Download Tlonix 0.3.0-preview"))}</a></div>`)}
            ${stepCard("2", t("Write Tlonix to an 8 GB+ USB stick"),
              `<p>${esc(t("Open balenaEtcher, select the Tlonix file in Downloads, pick your spare USB stick, and click Flash."))}</p>
              <div class="cta"><a class="btn" href="https://etcher.balena.io/">${esc(t("Get balenaEtcher"))}</a></div>`)}
            ${stepCard("3", t("Restart your Intel Mac holding Option (⌥)"),
              `<p>${esc(t("Keep the USB stick plugged in, restart, and hold the Option (⌥) key right after the chime until the boot picker appears. Choose EFI Boot (your USB stick)."))}</p>`)}
            ${stepCard("4", t("Try Tlonix live — macOS stays untouched"),
              `<p>${esc(t("Browse the desktop, Worlds, and Virgil safely in memory. Open Install Tlonix only if you want to install onto the disk."))}</p>
              <div class="cta"><button type="button" class="btn" data-ask="${esc(t("I'm on a Mac and want to try Tlonix. What should I know?"))}">${esc(t("Stuck? Ask Virgil"))}</button><a class="${BTN_QUIET}" href="apps.html">${esc(t("See Mac app alternatives"))}</a></div>`)}
          </ol>`;
      }

      // Another Linux, beginner
      return `
        ${safe}
        <p class="inst-prep">${esc(t("What you need: any 64-bit Intel or AMD machine, one spare USB stick (8 GB or larger), and about 15 minutes. Already on KDE Plasma 6 and only want the live sky? Jump to Only the sky below."))}</p>
        <ol class="inst-steps">
          ${stepCard("1", t("Download Tlonix"),
            `<p>${esc(t("One file, about 4.8 GB, into ~/Downloads."))}</p>
            <div class="cta"><a class="${BTN_PRI}" href="${ISO_URL}">${esc(t("Download Tlonix 0.3.0-preview"))}</a><a class="${BTN_QUIET}" href="#sky-only">${esc(t("Or try only the sky"))}</a></div>`)}
          ${stepCard("2", t("Flash to your USB stick (no dd needed)"),
            `<p>${esc(t("Use Fedora Media Writer, GNOME Disks (Restore Disk Image), or balenaEtcher to write the Tlonix file to your spare USB stick safely."))}</p>
            <div class="cta"><a class="btn" href="https://etcher.balena.io/">${esc(t("Get balenaEtcher"))}</a></div>`)}
          ${stepCard("3", t("Reboot into your UEFI Boot Menu"),
            `<p>${esc(t("Restart, tap your laptop's Boot Menu key (usually F12, F9, or Esc), and choose the USB stick."))}</p>
            ${bootKeysTable()}
            ${notStarting()}`)}
          ${stepCard("4", t("Try live, then open Install Tlonix when ready"),
            `<p>${esc(t("The live session never touches your disk. Install Tlonix works offline. It takes the whole disk and deletes what is on it, so copy what you need first. LUKS2 encryption is on unless you untick it."))}</p>
            <div class="cta"><button type="button" class="btn" data-ask="${esc(t("I'm moving from another Linux distro to Tlonix. How does it compare?"))}">${esc(t("Ask Virgil"))}</button></div>`)}
        </ol>`;
    }

    // Technical path (Windows / Mac / Linux)
    const verifyCmd = os === "windows"
      ? WIN_TECH_CMD
      : os === "mac"
        ? "shasum -a 256 -c tlonix-0.3.0-preview-x86_64.iso.sha256\n# Write with balenaEtcher or: diskutil list && sudo dd if=tlonix-0.3.0-preview-x86_64.iso of=/dev/rdiskN bs=4m status=progress"
        : "sha256sum -c tlonix-0.3.0-preview-x86_64.iso.sha256\n# Check USB device with lsblk, then write (or use Fedora Media Writer / Etcher):\nsudo dd if=tlonix-0.3.0-preview-x86_64.iso of=/dev/sdX bs=4M status=progress oflag=sync";

    const macNote = os === "mac"
      ? `<p class="inst-sub">${esc(t("Note: the preview ISO targets x86-64 UEFI (Intel Macs, hold Option ⌥ at boot). For Apple Silicon (M1–M4), run the ISO inside UTM or build the aarch64 flake directly."))}</p>`
      : "";

    return `
      <div class="inst-tech">
        <p>${esc(t("Target: 64-bit x86-64 UEFI (Secure Boot off). Boots into a full live desktop; Calamares installs offline onto the whole disk, with LUKS2 encryption ticked. Installing beside another system has not been tried."))}</p>
        <div class="cta">
          <a class="${BTN_PRI}" href="${ISO_URL}">${esc(t("Download the image (4.8 GB)"))}</a>
          <a class="btn" href="${SHA_URL}">${esc(t("Its SHA-256"))}</a>
          <a class="btn" href="${DOCS_URL}">${esc(t("Full install guide (docs/install.md)"))}</a>
        </div>
        <p class="inst-sub">${esc(t("Put the image and its .sha256 in one folder, verify, and write to an 8 GiB+ USB stick. The same image is also on the GitHub release, in parts with their own checksums:"))} <a href="${RELEASE_URL}">${esc(t("release files"))}</a></p>
        ${cmdBlock(verifyCmd, true)}
        ${macNote}
        <p class="inst-note">${esc(t("Honest status: tested end-to-end in automated QEMU/OVMF UEFI virtual machines on every commit (live boot, offline encrypted Calamares install onto a blank disk, reboot, desktop and Virgil). Real-hardware reports on laptops are just starting —"))} <a href="contribute.html#ways">${esc(t("report how your machine behaves"))}</a>.</p>
      </div>`;
  }

  onPage(() => {
    const root = $("[data-install-wizard]");
    if (!root) return;
    const osBtns = $$("[data-os-pick]", root);
    const lvlBtns = $$("[data-lvl-pick]", root);
    const lvlRow = $("[data-lvl-row]", root);
    const out = $("[data-install-out]", root);
    if (!out) return;

    let state = { os: detectOS(), level: "beginner" };

    function update() {
      osBtns.forEach((b) => {
        const on = b.dataset.osPick === state.os;
        b.setAttribute("aria-pressed", String(on));
        b.classList.toggle("on", on);
      });
      lvlBtns.forEach((b) => {
        const on = b.dataset.lvlPick === state.level;
        b.setAttribute("aria-pressed", String(on));
        b.classList.toggle("on", on);
      });
      if (lvlRow) lvlRow.hidden = state.os === "nixos";
      out.innerHTML = renderPlan(state.os, state.level);
    }

    osBtns.forEach((b) => b.addEventListener("click", () => { state.os = b.dataset.osPick; update(); }));
    lvlBtns.forEach((b) => b.addEventListener("click", () => { state.level = b.dataset.lvlPick; update(); }));
    update();
  });
})();
