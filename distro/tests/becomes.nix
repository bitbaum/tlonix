# The sentence the documentation opens with, done for real: a plain NixOS
# machine becomes Tlonix by the commands a person types.
#
#   nix flake init -t github:bitbaum/tlonix          (the template)
#   nixos-rebuild switch --flake /etc/nixos#tlonix   (build it, switch to it)
#   nixos-rebuild switch --rollback --no-reexec      (and back)
#
# The machine has no network, so two things stand in for it: the template is
# read from this repository instead of from GitHub, and the two inputs of the
# new flake (NixOS and Tlonix) are pointed at copies already in the machine's
# store (--override-input). Everything else is what happens on a real machine:
# Nix evaluates the flake inside the machine and switches to the result.
#
#   nix build .#checks.x86_64-linux.becomes -L     # result/became.png
{
  nixpkgs,
  self,
  packages,
}:
{ lib, ... }:
let
  # What the machine will arrive at, worked out here too, so that everything
  # it needs is already in its store and nothing has to be downloaded.
  target = nixpkgs.lib.nixosSystem {
    system = "x86_64-linux";
    modules = [
      ./fresh-configuration.nix
      self.nixosModules.tlonix
      {
        # As the template says. The file is not there until Virgil writes it.
        tlonix.enable = true;
        tlonix.guide.systemSettings = ../template/tlonix.json;
        tlonix.guide.keptSettings = ../template/home/settings.json;
        tlonix.loki.enable = true;
      }
    ];
  };
  # Two files say again what the template switches on: this one (above) and the
  # stick's (../iso/installed.nix). What one of them lacks is not in the store,
  # and the machine then tries to build it with no network, for pages.
  optionsIn =
    file:
    lib.concatMap (
      line:
      let
        found = builtins.match " *(tlonix\\.([a-zA-Z.]+\\.)?enable|tlonix\\.guide\\.systemSettings) = .*" line;
      in
      lib.optional (found != null) (lib.head found)
    ) (lib.splitString "\n" (builtins.readFile file));
  same = lib.all (
    file:
    let
      missing = lib.subtractLists (optionsIn file) (optionsIn ../template/flake.nix);
    in
    lib.assertMsg (
      missing == [ ]
    ) "${baseNameOf file} lacks what the template switches on: ${toString missing}"
  ) [ ./becomes.nix ../iso/installed.nix ];
  id = packages.sky.pluginId;
  # As from a terminal on alice's desktop.
  asAlice =
    cmd:
    "su - alice -c 'export XDG_RUNTIME_DIR=/run/user/1000; export WAYLAND_DISPLAY=$(systemctl --user show-environment | sed -n s/^WAYLAND_DISPLAY=//p); ${cmd}'";
  overrides = "--override-input nixpkgs path:${nixpkgs.outPath} --override-input tlonix path:${self.outPath}";
  # Written to the store, then copied in. The test script is Python, so the
  # lock's JSON cannot be pasted into it.
  offlineLockFile = builtins.toFile "flake.lock" offlineLock;
  # The same lock the installer writes for a tree that is not a release:
  # path inputs, with the hash and the date the first switch already used.
  # `nix flake lock` records those dates as 1970, and the machine then tries
  # to rebuild the world, which it cannot do without a network.
  offlineLock = builtins.toJSON {
    version = 7;
    root = "root";
    nodes = {
      root.inputs = {
        nixpkgs = "nixpkgs";
        tlonix = "tlonix";
      };
      nixpkgs = {
        locked = {
          type = "path";
          path = nixpkgs.outPath;
          inherit (nixpkgs) narHash;
          lastModified = nixpkgs.lastModified or 0;
        };
        original = {
          type = "github";
          owner = "NixOS";
          repo = "nixpkgs";
          ref = "nixos-26.11";
        };
      };
      tlonix = {
        inputs.nixpkgs = [ "nixpkgs" ];
        locked = {
          type = "path";
          path = self.outPath;
          inherit (self) narHash;
          lastModified = self.lastModified or 0;
        };
        original = {
          type = "github";
          owner = "bitbaum";
          repo = "tlonix";
          ref = "stable";
        };
      };
    };
  };
in
assert same;
{
  name = "tlonix-becomes";

  nodes.fresh = {
    imports = [ ./fresh-configuration.nix ];
    # The store is filled from the host. Those paths have no signatures, and
    # this machine has no cache. Root can still use them. Virgil builds as
    # alice, and with the usual signature check Nix would rebuild the world.
    nix.settings.require-sigs = false;
    virtualisation.additionalPaths = [
      target.config.system.build.toplevel
      nixpkgs.outPath
      self.outPath
      offlineLockFile
    ];
  };

  testScript = ''
    fresh.start()
    fresh.wait_for_unit("multi-user.target")

    with subtest("it starts as a plain NixOS: no desktop, no Tlonix, flakes not switched on"):
        fresh.fail("grep -q VARIANT_ID /etc/os-release")
        fresh.fail("test -e /run/current-system/sw/share/plasma")
        fresh.fail("nix config show experimental-features | grep -q flakes")

    with subtest("the template, next to the configuration the machine already has"):
        # An installed machine has the system it runs as its first generation.
        # This one was started from outside, so that is recorded by hand.
        fresh.succeed("nix-env -p /nix/var/nix/profiles/system --set $(readlink -f /run/current-system)")
        fresh.succeed("mkdir -p /etc/nixos && cp ${./fresh-configuration.nix} /etc/nixos/configuration.nix")
        fresh.succeed(
            "cd /etc/nixos && nix --extra-experimental-features 'nix-command flakes' flake init -t path:${self.outPath}"
        )
        fresh.succeed("diff /etc/nixos/flake.nix ${../template/flake.nix}")

    with subtest("one command builds it and switches to it"):
        fresh.succeed("nixos-rebuild switch --flake /etc/nixos#tlonix ${overrides} >&2", timeout=1800)
        assert fresh.succeed("readlink -f /run/current-system").strip() == "${target.config.system.build.toplevel}"

    with subtest("it is Tlonix now: the desktop comes up with the sky"):
        fresh.succeed("grep -q '^VARIANT_ID=tlonix$' /etc/os-release")
        fresh.succeed("systemctl start display-manager.service")
        fresh.wait_until_succeeds("pgrep -u alice plasmashell", timeout=600)
        fresh.wait_until_succeeds(
            "grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc",
            timeout=300,
        )
        fresh.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader is running'", timeout=300)
        fresh.wait_until_succeeds("grep -q '^ColorScheme=Tlonix' /home/alice/.config/kdeglobals", timeout=180)
        # The panel is the last thing Plasma puts up.
        fresh.wait_until_succeeds(
            "grep -q '^plugin=org.kde.panel$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc", timeout=300
        )
        fresh.sleep(45)
        fresh.screenshot("became")

    with subtest("Virgil is there: he says hello once, opens on Toggle, and a setting previews, undoes and is kept"):
        fresh.wait_until_succeeds("${asAlice "systemctl --user is-active tlonix-guide.service"}", timeout=180)
        # Ten seconds after the first login he opens by himself, once, with the welcome card.
        fresh.wait_until_succeeds(
            "${asAlice "journalctl --user -u tlonix-guide.service | grep -q \\\"window shown\\\""}", timeout=180
        )
        fresh.sleep(8)
        fresh.screenshot("virgil-welcome")
        shown = lambda: int(fresh.succeed("${asAlice "journalctl --user -u tlonix-guide.service | grep -c \\\"window shown\\\" || true"}").strip() or 0)
        # Toggle shows it again (one press, or two if it was still open).
        count = shown()
        for _ in range(2):
            fresh.succeed("${asAlice "busctl --user call com.tlonix.Guide /com/tlonix/Guide com.tlonix.Guide Toggle"}")
            fresh.sleep(3)
            if shown() > count:
                break
        assert shown() > count, "Toggle did not show the window"
        print(fresh.succeed("${asAlice "journalctl --user -u tlonix-guide.service --no-pager | tail -20"}"))
        # A setting from the catalogue: tried live, put back exactly, then kept.
        before = fresh.succeed("${asAlice "tlonix-guide get animationSpeed"}").strip()
        fresh.succeed("${asAlice "tlonix-guide try animationSpeed 0.5"}")
        assert '"value":0.5' in fresh.succeed("${asAlice "tlonix-guide get animationSpeed"}")
        fresh.succeed("grep -q '^AnimationDurationFactor=0.5$' /home/alice/.config/kdeglobals")
        fresh.succeed("${asAlice "tlonix-guide undo"}")
        assert fresh.succeed("${asAlice "tlonix-guide get animationSpeed"}").strip() == before
        fresh.succeed("${asAlice "tlonix-guide try animationSpeed 0.5"}")
        fresh.succeed("${asAlice "tlonix-guide keep"}")
        # Kept in the machine's flake, so a rebuild of these files puts it back.
        fresh.succeed("grep -q '\"animationSpeed\": 0.5' /etc/nixos/home/settings.json")
        assert "Animation speed" in fresh.succeed("${asAlice "tlonix-guide recent"}")
        fresh.sleep(3)
        fresh.screenshot("virgil")

    with subtest("a mood sets several things at once, and Undo puts every one back"):
        # Night owl: dark, a very warm night light, dimmer. This machine has no
        # backlight; if the brightness cannot change it is left out, named in
        # "failed", and the rest still happens.
        mood = fresh.succeed("${asAlice "tlonix-guide mood night-owl"}")
        print(mood)
        assert '"Night owl"' in mood
        fresh.succeed("grep -q '^Active=true$' /home/alice/.config/kwinrc")
        fresh.succeed("grep -q '^NightTemperature=2800$' /home/alice/.config/kwinrc")
        fresh.sleep(3)
        fresh.screenshot("virgil-mood")
        fresh.succeed("${asAlice "tlonix-guide undo"}")
        fresh.fail("grep -q '^Active=true$' /home/alice/.config/kwinrc")
        fresh.fail("grep -q '^NightTemperature=2800$' /home/alice/.config/kwinrc")

    with subtest("a system change is built first, switched only after approval, and the password dialog is the approval"):
        # Time zone: a checked shortcut. The machine has no network; the
        # new system is built from what is already in the store.
        before_zone = fresh.succeed("timedatectl show -p Timezone --value").strip()
        assert before_zone == "Europe/Lisbon", before_zone
        # Point the flake at the copies already in the store: the machine has no network.
        # The lock keeps the dates of those copies, so this rebuild is the system already running.
        fresh.succeed("cp ${offlineLockFile} /etc/nixos/flake.lock && chmod 644 /etc/nixos/flake.lock")
        same = fresh.succeed(
            "${asAlice "nix build --no-link --print-out-paths /etc/nixos#nixosConfigurations.tlonix.config.system.build.toplevel"}"
        ).strip()
        assert same == fresh.succeed("readlink -f /run/current-system").strip(), same
        # A copy of the same files, as Virgil makes, must rebuild the same system.
        copied = fresh.succeed(
            "${asAlice "rm -rf /tmp/flake-copy && cp -a /etc/nixos /tmp/flake-copy && nix build --no-link --print-out-paths /tmp/flake-copy#nixosConfigurations.tlonix.config.system.build.toplevel"}"
        ).strip()
        assert copied == same, copied
        # Virgil makes that copy writable and edits the time zone. Do the same
        # from alice's shell, so a later failure is the service and not the copy.
        # The pipe in the sed pattern keeps the slashes in the zone names.
        fresh.succeed(
            "${asAlice "chmod -R u+w /tmp/flake-copy && sed -i \\\"s|Europe/Lisbon|Europe/Madrid|\\\" /tmp/flake-copy/configuration.nix && grep -q Europe/Madrid /tmp/flake-copy/configuration.nix && nix build --no-link --print-build-logs /tmp/flake-copy#nixosConfigurations.tlonix.config.system.build.toplevel"}"
        )
        proposed = fresh.succeed("${asAlice "tlonix-guide propose timezone Europe/Madrid"}")
        print(proposed)
        import json
        pid = json.loads(proposed)["id"]
        # Write the id inside the machine: the test driver's /tmp is not the guest's.
        fresh.succeed("printf '%s\\n' " + pid + " > /tmp/proposal-id && chmod 644 /tmp/proposal-id")
        # Build runs in the background after propose.
        fresh.wait_until_succeeds(
            "${asAlice "tlonix-guide proposals"} | grep -Eq '\"status\":\"(built|failed)\"'",
            timeout=900,
        )
        proposals = fresh.succeed("${asAlice "tlonix-guide proposals"}")
        print(proposals)
        if '"status":"built"' not in proposals:
            print(fresh.succeed("cat /home/alice/.local/state/tlonix-guide/builds/build-*.log"))
        assert '"status":"built"' in proposals, proposals
        # Built, not switched: the running system is still Lisbon.
        assert fresh.succeed("timedatectl show -p Timezone --value").strip() == "Europe/Lisbon"
        fresh.succeed("${asAlice "tlonix-guide approve $(cat /tmp/proposal-id)"}")
        # run0 asks for the password in the system's dialog. On this machine
        # Plasma's agent is up; the test types alice's password.
        fresh.sleep(3)
        fresh.screenshot("virgil-password")
        fresh.send_chars("alice\n")
        fresh.wait_until_succeeds(
            "test \"$(timedatectl show -p Timezone --value)\" = Europe/Madrid",
            timeout=300,
        )
        fresh.succeed("grep -q Europe/Madrid /etc/nixos/configuration.nix || grep -q Europe/Madrid /etc/nixos/tlonix.json || timedatectl show -p Timezone --value | grep -q Madrid")

    with subtest("the desktop never crashed"):
        fresh.fail("journalctl -b --no-pager | grep -E \"KCrash: Application '.?(plasmashell|kwin_wayland)|plasma-plasmashell.service: Main process exited, code=dumped\"")

    with subtest("and one command takes it back"):
        fresh.succeed("nixos-rebuild list-generations >&2")
        fresh.succeed("nixos-rebuild switch --rollback --no-reexec >&2")
        fresh.fail("grep -q VARIANT_ID /etc/os-release")
        fresh.fail("test -e /run/current-system/sw/share/plasma")
  '';
}
