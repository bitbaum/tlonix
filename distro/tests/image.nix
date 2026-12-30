# The image, tried and installed in virtual machines.
#
#   nix build .#checks.x86_64-linux.live -L       start it from a USB stick, look around, open the installer
#   nix build .#checks.x86_64-linux.install -L    install it on an empty disk, start that, unlock, log in
#
# Both start the image under UEFI firmware (OVMF), as a real computer would,
# and both need KVM. The image they start is the one `nix build .#iso`
# gives, with two differences: the test driver's back door is in it, so the
# test can ask the running system questions, and it is packed faster
# (lighter compression, a larger file). Pictures of the screen are in result/.
{
  pkgs,
  lib,
  self,
  nixpkgs,
  loki,
  system,
}:

let
  image = import ../iso { inherit self nixpkgs loki system; };
  inherit (image) installer;

  python = pkgs.python3;

  tested = image.live (
    { modulesPath, ... }:
    {
      imports = [
        (modulesPath + "/testing/test-instrumentation.nix")
        image.quick
      ];
      # The stand-in for the installer's window (without-the-window/), and
      # the Python it is run with.
      environment.etc."tlonix-test/without-the-window".source = ./without-the-window;
      system.extraDependencies = [ python ];
    }
  );
  iso = tested.config.system.build.isoImage;
  isoFile = "${iso}/iso/${iso.isoName}";

  qemu-common = import (nixpkgs + "/nixos/lib/qemu-common.nix") { inherit (pkgs) lib stdenv; };
  qemu = qemu-common.qemuBinary pkgs.qemu_test;

  # A computer: UEFI firmware, its settings kept in a file, four cores, one
  # screen, no network card at all. `more` adds the stick and the disk.
  computer =
    {
      memory,
      more,
    }:
    lib.concatStringsSep " " (
      [
        qemu
        "-m ${toString memory}"
        "-smp 4"
        "-nic none"
        "-drive if=pflash,format=raw,unit=0,readonly=on,file=${pkgs.OVMF.firmware}"
        "-drive if=pflash,format=raw,unit=1,file=$UEFI_SETTINGS"
        # A pointer that can be put at a place on the screen.
        "-device qemu-xhci"
        "-device usb-tablet"
      ]
      ++ more
    );
  stickAsUsb = [
    "-drive id=stick,file=${isoFile},if=none,format=raw,readonly=on"
    "-device usb-storage,drive=stick,bootindex=1"
  ];
  stickAsDisc = [ "-cdrom ${isoFile}" ];
  disk = [ "-drive file=$DISK,if=virtio,format=qcow2,discard=unmap" ];

  # Shared by both tests: an empty disk, a copy of the firmware's settings
  # that may be written to, and a few helpers.
  prelude = ''
    import os
    import subprocess
    import time

    work = os.environ.get("TMPDIR", "/tmp")
    os.environ["DISK"] = os.path.join(work, "disk.qcow2")
    os.environ["UEFI_SETTINGS"] = os.path.join(work, "uefi-settings.fd")
    subprocess.run(["${pkgs.qemu_test}/bin/qemu-img", "create", "-f", "qcow2", os.environ["DISK"], "32G"], check=True)
    subprocess.run(["install", "-m", "644", "${pkgs.OVMF.variables}", os.environ["UEFI_SETTINGS"]], check=True)


    def as_user(user, command):
        """As from a terminal on that person's desktop."""
        return (
            f"su - {user} -c 'export XDG_RUNTIME_DIR=/run/user/$(id -u); "
            "export WAYLAND_DISPLAY=$(systemctl --user show-environment | sed -n s/^WAYLAND_DISPLAY=//p); "
            f"{command}'"
        )


    def desktop_is_up(machine, user):
        machine.wait_for_unit("display-manager.service")
        machine.wait_until_succeeds(f"pgrep -u {user} plasmashell", timeout=900)
        machine.succeed(f"pgrep -u {user} kwin_wayland")
        machine.wait_until_succeeds(
            f"grep -q '^wallpaperplugin=com.tlonix.sky$' /home/{user}/.config/plasma-com.tlonix.shell-appletsrc",
            timeout=300,
        )
        machine.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader is running'", timeout=300)
        machine.wait_until_succeeds(as_user(user, "systemctl --user is-active tlonix-guide.service"), timeout=120)
        machine.wait_until_succeeds(f"grep -q plugin=org.kde.panel /home/{user}/.config/plasma-com.tlonix.shell-appletsrc", timeout=120)
  '';

  # What the installer's pages would have collected, for the test that runs
  # its job without its window. Every answer differs from the machine the
  # stick was prepared for (../iso/installed.nix): another name, another
  # person, another language, keyboard and time zone.
  answers = {
    rootMountPoint = "/mnt";
    firmwareType = "efi";
    hostname = "analytical-engine";
    locationRegion = "Europe";
    locationZone = "Lisbon";
    localeConf = {
      LANG = "pt_PT.UTF-8";
    }
    // lib.genAttrs [
      "LC_ADDRESS"
      "LC_IDENTIFICATION"
      "LC_MEASUREMENT"
      "LC_MONETARY"
      "LC_NAME"
      "LC_NUMERIC"
      "LC_PAPER"
      "LC_TELEPHONE"
      "LC_TIME"
    ] (_: "en_GB.UTF-8");
    keyboardLayout = "pt";
    keyboardVariant = "";
    keyboardVConsoleKeymap = "pt-latin1";
    username = "ada";
    fullname = "Ada Lovelace";
    # The box "log in automatically" ticked: with the disk encrypted, the
    # passphrase at the start is the one question asked.
    autoLoginUser = "ada";
  };

  passphrase = "a passphrase only this test knows";
  password = "and a password";

  job = "${installer.settings}/lib/calamares/modules/nixos";
  install = "nixos-install --no-root-passwd --no-channel-copy --flake /mnt/etc/nixos#tlonix --no-update-lock-file --option substitute true --option always-allow-substitutes true --root /mnt --option build-dir /nix/var/nix/builds";
in
{
  # The installer, without a machine: what it asks and what it leaves out,
  # where its addresses point, that its flake is the template and its lock
  # fits it, and that its job, run with the answers above and with stand-ins
  # for the four commands that would touch a disk, writes the files it should.
  installer =
    pkgs.runCommand "tlonix-installer-checked"
      {
        nativeBuildInputs = [
          python
          pkgs.jq
          # For reading what the job wrote, as Nix would.
          pkgs.nix
        ];
        settings = installer.settings;
        launcher = lib.getExe installer;
        template = ../template/flake.nix;
        standIn = ./without-the-window;
        page = ../iso/installer/branding/tlonix;
        answers = builtins.toJSON (
          answers
          // {
            rootMountPoint = "/build/root";
            partitions = [
              {
                device = "/dev/vda1";
                mountPoint = "/boot";
                fs = "fat32";
                fsName = "fat32";
                claimed = true;
                uuid = "0000-0000";
              }
              {
                device = "/dev/vda2";
                mountPoint = "/";
                fs = "ext4";
                fsName = "luks2";
                claimed = true;
                uuid = "00000000-0000-4000-8000-000000000000";
                luksMapperName = "luks-00000000-0000-4000-8000-000000000000";
              }
            ];
          }
        );
        passAsFile = [ "answers" ];
      }
      ''
        conf=$settings/etc/calamares
        brand=$settings/share/calamares/branding/tlonix
        job=$settings/lib/calamares/modules/nixos

        # Few pages: no choice of desktop, nothing about unfree software.
        sed -n '/^sequence:/,/^branding:/p' $conf/settings.conf | grep -E '^  - ' | tr -d ' ' | paste -sd' ' > pages
        cat pages
        test "$(cat pages)" = "-welcome -locale -keyboard -users -notesqml@disk -partition -summary -partition -mount -nixos -users -umount -finished"
        test ! -e $conf/modules/packagechooser.conf
        test ! -e $conf/modules/unfree.conf

        # The disk page opens with encryption ticked, and it is LUKS2.
        grep -qx 'preCheckEncryption: true' $conf/modules/partition.conf
        grep -qx 'enableLuksAutomatedPartitioning: true' $conf/modules/partition.conf
        grep -qx 'luksGeneration: luks2' $conf/modules/partition.conf
        # Nothing is erased without a click: no choice is made beforehand.
        grep -qx 'initialPartitioningChoice: none' $conf/modules/partition.conf
        # No swap for hibernation: nobody tried waking from it.
        if grep -v '^#' $conf/modules/partition.conf | grep -q suspend; then exit 1; fi
        # The page before the disk says what was tried, in five languages; where
        # a Windows locked with BitLocker is seen, another one says so.
        grep -qx 'qmlFilename: BeforeTheDisk' $conf/modules/disk.conf
        grep -q 'the only way that has been tried' $brand/BeforeTheDisk.qml
        grep -q 'locked: true' $brand/BeforeTheDiskLocked.qml
        ls $brand/lang | paste -sd' ' | tee languages
        test "$(cat languages)" = "calamares-tlonix_de.qm calamares-tlonix_es.qm calamares-tlonix_fr.qm calamares-tlonix_pt_BR.qm"
        # Every sentence of the page has its translation: one that was changed
        # on one side only would be shown in English.
        grep -oP 'qsTr\("\K([^"\\]|\\.)*' $page/BeforeTheDisk.qml | sed 's/\\"/"/g' | sort > said
        test "$(wc -l < said)" = 4
        for ts in $page/lang/*.ts; do
          sed -n 's|^ *<source>\(.*\)</source>$|\1|p' $ts | sort | diff said -
          test "$(grep -c '<translation>..*</translation>$' $ts)" = 4
        done
        starts() { # <what lsblk says>: the settings Calamares would be started with
          printf '#!/bin/sh\nprintf "%%b" "%s"\n' "$1" > lsblk-said && chmod +x lsblk-said
          sed -E "s|[^ (]*/bin/lsblk|$PWD/lsblk-said|; s|^exec .*|echo \"\$XDG_CONFIG_DIRS\"|" $launcher > started
          grep -q lsblk-said started
          XDG_CONFIG_DIRS=/etc/xdg bash started
        }
        test "$(starts 'vfat\nntfs\n')" = "$settings/etc:/etc/xdg"
        test "$(starts 'vfat\nBitLocker\nntfs\n')" = "$settings/share/tlonix-installer/locked:$settings/etc:/etc/xdg"
        grep -qx 'qmlFilename: BeforeTheDiskLocked' $settings/share/tlonix-installer/locked/calamares/modules/disk.conf

        # One password, and no administrator account to log in to.
        grep -qx 'setRootPassword: false' $conf/modules/users.conf
        # The computer's name is asked for, and Calamares writes no file for
        # it into the installed system.
        grep -qx '  location: Hostnamed' $conf/modules/users.conf

        # Nothing in the installer asks the network anything by itself: no
        # lookup of where you are, no check that a server answers, no place
        # to send a log to.
        if grep -rn 'geoip\|internetCheckUrl\|uploadServer\|- internet' $conf $brand; then exit 1; fi
        # The only addresses the installer reads from its settings are the
        # project's own pages (buttons you may click) and, in the emblem, the
        # name of a file format.
        grep -rhv '^[[:space:]]*#' $conf $brand --include='*.conf' --include='*.desc' --include='*.qml' --include='*.svg' --include='*.qss' \
          | grep -oE "https?://[^\"[:space:]<>)']+" | sed -E 's|^(https?://[^/?]+).*|\1|' | LC_ALL=C sort -u > hosts
        cat hosts
        printf '%s\n' "http://www.w3.org" "https://github.com" > expected
        diff expected hosts
        grep -rhv '^[[:space:]]*#' $conf $brand --include='*.conf' --include='*.desc' | grep -oE "https://github.com/[^\"[:space:]<>)']+" \
          | sed 's|^https://github.com/bitbaum/tlonix.*|ours|' | sort -u | grep -qx ours
        # The job opens no connection of its own (Nix does the fetching, if
        # anything is missing); the addresses in it are in the comments NixOS
        # writes into configuration.nix.
        if grep -nE 'urllib|http\.client|import socket|import requests' $job/main.py; then exit 1; fi
        grep -oE "https?://[^\"[:space:]<>)'\`]+" $job/main.py | sed -E 's|^(https?://[^/?]+).*|\1|' | LC_ALL=C sort -u > job-hosts
        cat job-hosts
        printf '%s\n' "http://user:password@proxy:port" "https://nixos.org" "https://search.nixos.org" > job-expected
        diff job-expected job-hosts

        # The flake an installed machine starts with is the template, and
        # the lock beside it names what the template names.
        cmp $settings/share/tlonix-installer/flake.nix $template
        lock=$settings/share/tlonix-installer/flake.lock
        grep -q "nixpkgs.url = \"github:$(jq -r '.nodes.nixpkgs.original | "\(.owner)/\(.repo)/\(.ref)"' $lock)\";" $template
        grep -q "tlonix.url = \"github:$(jq -r '.nodes.tlonix.original | "\(.owner)/\(.repo)/\(.ref)"' $lock)\";" $template
        test "$(jq -r '.nodes.tlonix.inputs.nixpkgs[0]' $lock)" = nixpkgs
        test "$(jq -r '.nodes.tlonix.inputs.loki' $lock)" = loki
        grep -q 'tlonix.inputs.nixpkgs.follows = "nixpkgs";' $template
        jq -e '.nodes.nixpkgs.locked.narHash and .nodes.tlonix.locked.narHash and .nodes.loki.locked.narHash and .nodes.loki.flake == false' $lock > /dev/null

        # The job, with stand-ins for the commands that would touch a disk.
        mkdir -p bin root/etc/nixos
        printf '#!/bin/sh\nexec "$@"\n' > bin/pkexec
        printf '#!/bin/sh\necho "26.11.20261217.d33083e (Zebra)"\n' > bin/nixos-version
        printf '#!/bin/sh\nexit 0\n' > bin/loadkeys
        printf '#!/bin/sh\necho "{ }" > "$2/etc/nixos/hardware-configuration.nix"\n' > bin/nixos-generate-config
        printf '#!/bin/sh\necho "nixos-install $*" > /build/install-command\n' > bin/nixos-install
        chmod +x bin/*
        PATH=$PWD/bin:$PATH python3 -B $standIn/run-job.py $job $answersPath

        cat install-command
        grep -q -- '--flake /build/root/etc/nixos#tlonix ' install-command
        grep -q -- '--no-update-lock-file' install-command
        grep -q -- '--no-root-passwd' install-command
        # Without this an install with no network stops at once (see the
        # patch): the `install` test is the one that shows it.
        grep -q -- '--option substitute true --option always-allow-substitutes true' install-command
        cmp root/etc/nixos/flake.nix $template
        cmp root/etc/nixos/flake.lock $lock
        test "$(stat -c %a root/etc/nixos/configuration.nix)" = 644
        cat root/etc/nixos/configuration.nix
        HOME=$PWD NIX_STATE_DIR=$PWD/state NIX_STORE_DIR=$PWD/store nix-instantiate --parse root/etc/nixos/configuration.nix > /dev/null
        grep -q 'time.timeZone = "Europe/Lisbon";' root/etc/nixos/configuration.nix
        grep -q 'networking.hostName = "analytical-engine";' root/etc/nixos/configuration.nix
        grep -q 'services.displayManager.autoLogin.user = "ada";' root/etc/nixos/configuration.nix
        if grep -q 'getty.autologinUser' root/etc/nixos/configuration.nix; then exit 1; fi
        if grep -q 'linuxPackages_latest' root/etc/nixos/configuration.nix; then exit 1; fi
        cp root/etc/nixos/configuration.nix $out

        # The same answers on a disk that is not encrypted: nobody is logged in
        # without a password.
        jq '.partitions[1].fsName = "ext4"' $answersPath > open.json
        PATH=$PWD/bin:$PATH python3 -B $standIn/run-job.py $job open.json
        grep -q 'networking.hostName = "analytical-engine";' root/etc/nixos/configuration.nix
        if grep -q autoLogin root/etc/nixos/configuration.nix; then exit 1; fi

        # Started from the menu's line with the newest Linux (`live` looks for
        # this file there), the machine gets that Linux.
        printf '[Defaults]\nKernel=latest\n' > newest.conf
        NIXOS_GENERATE_CONFIG=$PWD/newest.conf PATH=$PWD/bin:$PATH python3 -B $standIn/run-job.py $job $answersPath
        grep -qx '  boot.kernelPackages = pkgs.linuxPackages_latest;' root/etc/nixos/configuration.nix
      '';

  # (a) The stick starts a computer and lands on the Tlonix desktop; one icon
  # opens the installer.
  live = pkgs.testers.runNixOSTest {
    name = "tlonix-image-live";
    nodes = { };
    # Starting from a stick, the desktop drawn without a graphics card, the
    # installer's pages: well within the hour, with room for a slow runner.
    globalTimeout = 3600;
    testScript = ''
      import json
      ${prelude}
      stick = create_machine("${
        computer {
          memory = 6144;
          # A screen that can also be a small one and a very large one. (Said
          # of a device by name: "-global VGA…" makes QEMU leave its own out.)
          more = stickAsUsb ++ disk ++ [ "-device VGA,vgamem_mb=64,xmax=3840,ymax=2160" ];
        }
      }", name="stick")
      # So that the machine is switched off if anything below fails: the
      # driver only does that for the machines it knows.
      machines_qemu.append(stick)
      stick.start()

      # The first thing a person sees: the menu the stick starts with. It
      # waits ten seconds before going on by itself. (The firmware of this
      # virtual machine goes on to the stick only once the machine has been
      # asked something, so it is asked something first.)
      time.sleep(5)
      stick.send_monitor_command("info status")
      time.sleep(4)
      stick.screenshot("1-start-menu")

      with subtest("the stick starts into the Tlonix desktop, nobody asked for a password"):
          desktop_is_up(stick, "nixos")
          stick.succeed("grep -q '^VARIANT_ID=tlonix$' /etc/os-release")
          stick.succeed("grep -qx 'NAME=Tlonix' /etc/os-release")
          stick.succeed("grep -q ' /iso ' /proc/mounts")
          # Started by UEFI firmware, from a USB stick.
          stick.succeed("test -d /sys/firmware/efi")
          stick.succeed("readlink -f /dev/disk/by-label/tlonix-* | xargs -n1 udevadm info --query=property --name | grep -q '^ID_BUS=usb$'")
          # The menu it started with is drawn with the theme of art.nix.
          stick.succeed("grep -q 'selected_item_color = \"#e8c07a\"' /iso/EFI/BOOT/grub-theme/theme.txt")
          stick.succeed("test -s /iso/EFI/BOOT/grub-theme/logo.png -a -s /iso/EFI/BOOT/grub-theme/choices.pf2")
          # Two more lines, in plain words, for a computer the first does not suit.
          choices = stick.succeed("sed -n \"s/^ *menuentry '\\(Tlonix[^']*\\)'.*/\\1/p\" /iso/EFI/BOOT/grub.cfg").splitlines()
          assert [c.split("(")[1] for c in choices[:3]] == [
              "0.3.0-preview: try it, or install it)",
              "newest Linux, for a computer from this year)",
              "plain graphics, if the screen stayed black)",
          ], choices
          stick.succeed("grep -q ' nomodeset ' /iso/EFI/BOOT/grub.cfg")
          # From the second, what is installed gets that Linux too.
          stick.succeed("grep -qx Kernel=latest /run/current-system/specialisation/newest-linux/etc/nixos-generate-config.conf")
          stick.fail("test -e /etc/nixos-generate-config.conf")
          # An older computer (BIOS) gets another menu, and that one says
          # what is known about installing there.
          stick.succeed("grep -q '^MENU TITLE Tlonix. This computer starts the old way (BIOS): installing is untried here.$' /iso/isolinux/isolinux.cfg")

      with subtest("the clock is universal time, the sky is Greenwich's, and nothing was written to the disk"):
          stick.succeed("timedatectl show -p Timezone --value | grep -qx UTC")
          stick.succeed(as_user("nixos", "tlonix-look --dry-run") + " | grep -q 'over 51.5, 0.0 (set by hand)'")
          stick.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader did not load'")
          stick.succeed("test -z \"$(lsblk -no FSTYPE /dev/vda)\"")
          stick.fail("grep -q /dev/vda /proc/mounts")

      with subtest("the time zone can be changed while trying (the sky stays Greenwich's until its place is given)"):
          stick.succeed("timedatectl set-timezone America/Santiago")
          stick.succeed("timedatectl show -p Timezone --value | grep -qx America/Santiago")
          stick.succeed(as_user("nixos", "tlonix-look --dry-run") + " | grep -q 'over 51.5, 0.0 (set by hand)'")
          stick.succeed("timedatectl set-timezone UTC")

      with subtest("nothing waits for the network, and the image does not call itself an installer"):
          stick.fail("systemctl cat sshd.service")
          stick.fail("systemctl cat geoclue.service")
          stick.fail("test -e /etc/nixos/configuration.nix")
          # Nobody has a password here: the screen does not lock by itself.
          stick.succeed(as_user("nixos", "kreadconfig6 --file kscreenlockerrc --group Daemon --key Autolock") + " | grep -qx false")

      with subtest("what an installed machine is built from is on the stick"):
          stick.succeed("test -e ${nixpkgs.outPath}/flake.nix")
          stick.succeed("test -e ${self.outPath}/flake.nix")
          stick.succeed("test -e ${loki.outPath}/nix/desktop.nix")
          stick.succeed("cmp ${installer.settings}/share/tlonix-installer/flake.nix ${self.outPath}/distro/template/flake.nix")

      # Plasma draws its panel a while after it starts, and Virgil's welcome
      # card comes with it.
      time.sleep(60)
      stick.screenshot("2-live-desktop")

      with subtest("one icon on the desktop, and it opens the installer"):
          stick.succeed("ls /home/nixos/Desktop | wc -l | grep -qx 1")
          launcher = "/home/nixos/Desktop/install-tlonix.desktop"
          stick.succeed(f"grep -qx 'Name=Install Tlonix' {launcher}")
          command = stick.succeed(f"sed -n 's/^Exec=//p' {launcher}").strip()
          # Started the way the desktop starts a program: by the person's own
          # session, with what that session knows about the screen.
          stick.succeed(as_user("nixos", f"systemd-run --user --collect --unit=install-tlonix {command}"))
          stick.wait_until_succeeds("pgrep -u root -x .calamares-wrap || pgrep -u root -f bin/calamares", timeout=120)
          time.sleep(40)
          stick.succeed("pgrep -u root -f calamares")
          stick.screenshot("3-installer-welcome")

      def screen():
          """The screen's name, its mode, and the modes it offers."""
          said = json.loads(stick.succeed(as_user("nixos", "kscreen-doctor -j")))
          one = [o for o in said["outputs"] if o["enabled"] and o["connected"]][0]
          modes = {m["id"]: f"{m['size']['width']}x{m['size']['height']}" for m in one["modes"]}
          return one["name"], modes[one["currentModeId"]], set(modes.values())

      def show(size):
          name, now, offered = screen()
          assert size in offered, f"{size} is not among {sorted(offered)}"
          mode = [m for m in json.loads(stick.succeed(as_user("nixos", "kscreen-doctor -j")))["outputs"] if m["name"] == name][0]["modes"]
          number = [m["id"] for m in mode if f"{m['size']['width']}x{m['size']['height']}" == size][0]
          stick.succeed(as_user("nixos", f"kscreen-doctor output.{name}.mode.{number}"))
          time.sleep(12)
          assert screen()[1] == size, screen()

      with subtest("on a small, old screen the installer's window is all there"):
          usual = screen()[1]
          show("1024x768")
          stick.screenshot("3-installer-on-1024x768")
          stick.succeed(
              "cat > /tmp/window.js << 'JS'\n"
              "for (const w of workspace.stackingOrder) if (w.normalWindow && /calamares|installer/i.test(w.resourceClass + w.caption)) {\n"
              "  const g = w.frameGeometry, s = workspace.virtualScreenSize;\n"
              "  console.info('INSTALLER ' + [g.x, g.y, g.width, g.height, s.width, s.height].map(Math.round).join(' '));\n"
              "  console.info('INSTALLERBAR ' + w.colorScheme);\n"
              "}\nJS\nchmod 644 /tmp/window.js"
          )
          number = stick.succeed(as_user("nixos", "busctl --user call org.kde.KWin /Scripting org.kde.kwin.Scripting loadScript ss /tmp/window.js installer-window")).split()[-1]
          stick.succeed(as_user("nixos", f"busctl --user call org.kde.KWin /Scripting/Script{number} org.kde.kwin.Script run"))
          time.sleep(2)
          found = stick.succeed("journalctl -b --no-pager -o cat | grep -o 'INSTALLER [0-9 -]*' | tail -1").split()[1:]
          x, y, w, h, width, height = map(int, found)
          bar = stick.succeed("journalctl -b --no-pager -o cat | grep -o 'INSTALLERBAR .*' | tail -1")
          assert "TlonixNight" in bar, f"the installer's title bar is dark: {bar}"
          assert x >= 0 and y >= 0 and x + w <= width and y + h <= height, found
          show(usual)

      # From here on the test only looks: it walks through the installer's
      # pages with the keyboard and takes a picture of each. Nothing below
      # can fail the test (and nothing is installed: it stops at the summary,
      # before the button that would). The install itself is the other test.
      def press(key, pause=6):
          stick.send_key(key)
          time.sleep(pause)

      def as_given(arguments):
          return arguments

      def click(x, y):
          """Put the pointer at a place on the 1280x800 screen and click."""
          for event in (
              [{"type": "abs", "data": {"axis": "x", "value": int(x * 32767 / 1280)}},
               {"type": "abs", "data": {"axis": "y", "value": int(y * 32767 / 800)}}],
              [{"type": "btn", "data": {"down": True, "button": "left"}}],
              [{"type": "btn", "data": {"down": False, "button": "left"}}],
          ):
              assert stick.qmp_client is not None
              stick.qmp_client.send("input-send-event", as_given({"events": event}))
              time.sleep(0.3)

      try:
          # The installer's window, in the middle of the screen: a click on
          # its title gives it the keyboard.
          click(640, 110)
          time.sleep(2)
          press("alt-n")
          stick.screenshot("4-installer-place")
          press("alt-n")
          stick.screenshot("5-installer-keyboard")
          press("alt-n")
          stick.screenshot("6-installer-you-empty")
          # Your name; the name to log in with and the computer's name are
          # suggested from it; the password, twice.
          stick.send_chars("Ada Lovelace")
          for _ in range(3):
              press("tab", pause=1)
          stick.send_chars("${password}")
          press("tab", pause=1)
          stick.send_chars("${password}")
          time.sleep(3)
          stick.screenshot("7-installer-you")
          press("alt-n", pause=8)
          stick.screenshot("8-installer-before-the-disk")
          press("alt-n", pause=20)
          stick.screenshot("8-installer-disk")
          # "Erase disk", the first of the choices: after it, the page shows
          # what would happen to the disk and the box "Encrypt system".
          click(335, 176)
          time.sleep(6)
          stick.screenshot("9-installer-disk-erase")
          print(stick.succeed("tail -n 60 /root/.cache/calamares/session.log || true"))
          # The same page on a small screen and on a very large one.
          show("1024x768")
          stick.screenshot("10-installer-disk-on-1024x768")
          show("3840x2160")
          stick.screenshot("11-installer-disk-on-3840x2160")
      except Exception as problem:  # noqa: BLE001
          print(f"the walk through the installer's pages stopped: {problem}")

      stick.shutdown()
    '';
  };

  # (b) Tlonix is installed on an empty, encrypted disk, with no network;
  # that disk then starts by itself, asks for the passphrase, and reaches the
  # desktop.
  #
  # The installer's window is not driven here. Its job, the file that writes
  # configuration.nix and flake.nix and installs, is run as the installer
  # runs it, with the answers above in place of the pages
  # (without-the-window/). What the pages do before the job is done by hand,
  # the way they do it: a partition for starting (FAT, 1 GiB, mounted on
  # /boot) and the rest encrypted with LUKS2, ext4 inside, the opened device
  # named after its UUID; and what the pages do after it: the password.
  install = pkgs.testers.runNixOSTest {
    name = "tlonix-image-install";
    nodes = { };
    globalTimeout = 90 * 60;
    testScript = ''
      import json
      ${prelude}
      answers = json.loads(${builtins.toJSON (builtins.toJSON answers)})

      stick = create_machine("${
        computer {
          memory = 6144;
          more = stickAsUsb ++ disk;
        }
      }", name="stick")
      # So that the machine is switched off if anything below fails: the
      # driver only does that for the machines it knows.
      machines_qemu.append(stick)
      stick.start()
      stick.wait_for_unit("multi-user.target")
      # The desktop is not needed for this, and drawing it without a graphics
      # card would take two of the four cores from the install.
      stick.succeed("systemctl stop display-manager.service")
      stick.fail("ip route get 1.1.1.1")

      with subtest("the disk is laid out as the installer lays it out, encrypted"):
          stick.succeed(
              "parted --script /dev/vda -- mklabel gpt mkpart EFI fat32 1MiB 1025MiB set 1 esp on mkpart root 1025MiB 100%",
              "udevadm settle",
              "mkfs.fat -F 32 -n EFI /dev/vda1",
              "echo -n '${passphrase}' | cryptsetup luksFormat --type luks2 --batch-mode /dev/vda2 --key-file -",
          )
          uuid = stick.succeed("cryptsetup luksUUID /dev/vda2").strip()
          mapper = f"luks-{uuid}"
          stick.succeed(
              f"echo -n '${passphrase}' | cryptsetup open /dev/vda2 {mapper} --key-file -",
              f"mkfs.ext4 -q /dev/mapper/{mapper}",
              f"mount /dev/mapper/{mapper} /mnt",
              "mkdir /mnt/boot",
              "mount -o fmask=0077,dmask=0077 /dev/vda1 /mnt/boot",
          )
          answers["partitions"] = [
              {"device": "/dev/vda1", "mountPoint": "/boot", "fs": "fat32", "fsName": "fat32", "claimed": True,
               "uuid": stick.succeed("blkid -s UUID -o value /dev/vda1").strip()},
              {"device": "/dev/vda2", "mountPoint": "/", "fs": "ext4", "fsName": "luks2", "claimed": True,
               "uuid": uuid, "luksMapperName": mapper},
          ]
          stick.succeed("cat > /tmp/answers.json << 'ANSWERS'\n" + json.dumps(answers, indent=2) + "\nANSWERS")

      with subtest("the installer's job writes the machine down and installs it, with no network"):
          print(stick.succeed(
              "${python}/bin/python3 -B /etc/tlonix-test/without-the-window/run-job.py ${job} /tmp/answers.json 2>&1"
          ))

      with subtest("what it wrote: the template's flake, a lock for this very image, your answers"):
          stick.succeed("cmp /mnt/etc/nixos/flake.nix ${installer.settings}/share/tlonix-installer/flake.nix")
          stick.succeed("cmp /mnt/etc/nixos/flake.lock ${installer.settings}/share/tlonix-installer/flake.lock")
          stick.succeed("stat -c %a /mnt/etc/nixos/flake.nix /mnt/etc/nixos/flake.lock /mnt/etc/nixos/configuration.nix | sort -u | grep -qx 644")
          print(stick.succeed("cat /mnt/etc/nixos/configuration.nix /mnt/etc/nixos/hardware-configuration.nix"))
          stick.succeed(
              "grep -q 'networking.hostName = \"analytical-engine\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'time.timeZone = \"Europe/Lisbon\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'i18n.defaultLocale = \"pt_PT.UTF-8\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'LC_TIME = \"en_GB.UTF-8\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'layout = \"pt\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'users.users.\"ada\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'description = \"Ada Lovelace\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'services.displayManager.autoLogin.user = \"ada\"' /mnt/etc/nixos/configuration.nix",
              "grep -q 'boot.loader.systemd-boot.enable = true' /mnt/etc/nixos/configuration.nix",
              f"grep -q 'boot.initrd.luks.devices.\"{mapper}\"' /mnt/etc/nixos/hardware-configuration.nix",
          )
          # Asked inside the new system: its links point into its own store.
          stick.succeed("nixos-enter --root /mnt -c 'test -x /nix/var/nix/profiles/system/sw/bin/tlonix-look'")
          # Nobody can log in as the administrator; "ada" uses sudo.
          stick.succeed("grep -q '^root:!' /mnt/etc/shadow")

      with subtest("the password is set, as the installer's last step sets it"):
          stick.succeed("nixos-enter --root /mnt -c \"echo 'ada:${password}' | chpasswd\"")
          stick.succeed("grep -q '^ada:\\$' /mnt/etc/shadow")

      # So that this test can ask the installed machine questions, the test
      # driver's back door is added to what the job wrote, and the same
      # command the job ran is run once more.
      with subtest("the same machine again, with the test's back door"):
          stick.succeed(
              "printf '%s\\n' '{ modulesPath, ... }:' '{ imports = [ (modulesPath + \"/testing/test-instrumentation.nix\") ]; }' > /mnt/etc/nixos/back-door.nix",
              "sed -i 's|^      ./hardware-configuration.nix$|      ./hardware-configuration.nix ./back-door.nix|' /mnt/etc/nixos/configuration.nix",
              "grep -q back-door.nix /mnt/etc/nixos/configuration.nix",
          )
          print(stick.succeed("${install} 2>&1"))

      # What the menu's line with the newest Linux leads to: the job writes one
      # more line (checked by `installer`), and that machine too is put
      # together from the stick alone. It is the third generation;
      # the fourth, which the disk starts with, is the usual one again.
      with subtest("with the newest Linux it installs too, still with no network"):
          stick.succeed(
              "cp /mnt/etc/nixos/configuration.nix /tmp/usual.nix",
              "sed -i 's|^  networking.hostName = .*|&\\n  boot.kernelPackages = pkgs.linuxPackages_latest;|' /mnt/etc/nixos/configuration.nix",
              "grep -q linuxPackages_latest /mnt/etc/nixos/configuration.nix",
          )
          print(stick.succeed("${install} 2>&1"))
          stick.succeed("cp /tmp/usual.nix /mnt/etc/nixos/configuration.nix")
          print(stick.succeed("${install} 2>&1"))
          print(stick.succeed("ls -l /mnt/nix/var/nix/profiles /mnt/boot/loader/entries"))
          # Its line in the menu, by the system it starts (the file is named
          # by a sum, and the end of the name counts the tries).
          lines = stick.succeed(
              "grep -lF \"$(readlink /mnt/nix/var/nix/profiles/system-3-link)/init\" /mnt/boot/loader/entries/*.conf"
          ).split()
          assert len(lines) == 1, lines
          newest_line = lines[0].rsplit("/", 1)[1].removesuffix(".conf").split("+")[0]

      stick.succeed("umount -R /mnt", f"cryptsetup close {mapper}")
      stick.shutdown()

      installed = create_machine("${
        computer {
          memory = 4096;
          more = disk;
        }
      }", name="installed")
      # So that the machine is switched off if anything below fails: the
      # driver only does that for the machines it knows.
      machines_qemu.append(installed)
      installed.start()

      def unlock():
          # The kernel writes to the same console and can land inside the
          # question ("Please enter pas[ 1.7] ata2: ...sphrase"): any of the
          # signs that it was asked will do.
          installed.wait_for_console_text(r"passphrase for|disk root \(luks|Starting password query")
          time.sleep(2)
          installed.screenshot("1-asks-for-the-passphrase")
          installed.send_console("${passphrase}\n")

      with subtest("the disk starts by itself and asks for the passphrase"):
          unlock()

      with subtest("it reaches the Tlonix desktop, as Ada, with Virgil running"):
          desktop_is_up(installed, "ada")
          installed.succeed("grep -q '^VARIANT_ID=tlonix$' /etc/os-release")
          installed.succeed("hostname | grep -qx analytical-engine")
          installed.succeed("getent passwd ada | grep -q 'Ada Lovelace'")
          installed.succeed("id -nG ada | grep -qw wheel")

      with subtest("the disk is encrypted and the place is the one chosen"):
          installed.succeed(f"findmnt -no SOURCE / | grep -qx /dev/mapper/{mapper}")
          installed.succeed(f"cryptsetup status {mapper} | grep -q 'type: *LUKS2'")
          installed.succeed("lsblk -no TYPE /dev/vda2 | grep -qx crypt || lsblk -no TYPE /dev/vda | grep -qx crypt")
          installed.succeed("timedatectl show -p Timezone --value | grep -qx Europe/Lisbon")
          installed.succeed("grep -qx 'LANG=pt_PT.UTF-8' /etc/locale.conf", "grep -qx 'LC_TIME=en_GB.UTF-8' /etc/locale.conf")
          installed.succeed("localectl status | grep -q 'X11 Layout: pt'")

      with subtest("the machine is a flake its owner can read"):
          installed.succeed("su - ada -c 'test -r /etc/nixos/flake.nix -a -r /etc/nixos/flake.lock -a -r /etc/nixos/configuration.nix'")
          installed.succeed("su - ada -c 'test ! -w /etc/nixos/flake.nix'")
          installed.succeed("bootctl status 2>/dev/null | grep -qi 'systemd-boot'")
          installed.succeed("test -x /run/current-system/sw/bin/firefox")

      time.sleep(60)
      installed.screenshot("2-installed-desktop")
      installed.fail("journalctl -b --no-pager | grep -E \"KCrash: Application '.?(plasmashell|kwin_wayland)|plasma-plasmashell.service: Main process exited, code=dumped\"")

      with subtest("the one installed with the newest Linux starts as well"):
          usual = installed.succeed("uname -r").strip()
          # (`preferred`, where NixOS writes it, wins over `default`.)
          installed.succeed(f"sed -i -E '/^(default|preferred) /d' /boot/loader/loader.conf && echo 'default {newest_line}*' >> /boot/loader/loader.conf")
          installed.shutdown()
          installed.start()
          unlock()
          installed.wait_for_unit("multi-user.target")
          newest = installed.succeed("uname -r").strip()
          print(f"the usual Linux: {usual}; the newest: {newest}")
          assert usual == "${pkgs.linuxPackages.kernel.modDirVersion}", usual
          assert newest == "${pkgs.linuxPackages_latest.kernel.modDirVersion}", newest
          assert newest != usual
      installed.shutdown()
    '';
  };
}
