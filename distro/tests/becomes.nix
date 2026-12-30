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
# store (--override-input). Loki's source, which Tlonix's lock names, is in
# that store too. Everything else is what happens on a real machine:
# Nix evaluates the flake inside the machine and switches to the result.
#
#   nix build .#checks.x86_64-linux.becomes -L     # result/became.png
{
  nixpkgs,
  self,
  loki,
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
in
assert same;
{
  name = "tlonix-becomes";

  nodes.fresh = {
    imports = [ ./fresh-configuration.nix ];
    virtualisation.additionalPaths = [
      target.config.system.build.toplevel
      nixpkgs.outPath
      self.outPath
      loki.outPath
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
        # Kept in alice's own file (the flake in /etc/nixos is root's), applied at every login.
        fresh.succeed("grep -q '\"animationSpeed\": 0.5' /home/alice/.config/tlonix/settings.json")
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

    with subtest("the desktop never crashed"):
        fresh.fail("journalctl -b --no-pager | grep -E \"KCrash: Application '.?(plasmashell|kwin_wayland)|plasma-plasmashell.service: Main process exited, code=dumped\"")

    with subtest("and one command takes it back"):
        fresh.succeed("nixos-rebuild list-generations >&2")
        fresh.succeed("nixos-rebuild switch --rollback --no-reexec >&2")
        fresh.fail("grep -q VARIANT_ID /etc/os-release")
        fresh.fail("test -e /run/current-system/sw/share/plasma")
  '';
}
