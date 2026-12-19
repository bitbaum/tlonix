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
      { tlonix.enable = true; }
    ];
  };
  id = packages.sky.pluginId;
  overrides = "--override-input nixpkgs path:${nixpkgs.outPath} --override-input tlonix path:${self.outPath}";
in
{
  name = "tlonix-becomes";

  nodes.fresh = {
    imports = [ ./fresh-configuration.nix ];
    virtualisation.additionalPaths = [
      target.config.system.build.toplevel
      nixpkgs.outPath
      self.outPath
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
            "grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc",
            timeout=300,
        )
        fresh.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader is running'", timeout=300)
        fresh.wait_until_succeeds("grep -q '^ColorScheme=Tlonix' /home/alice/.config/kdeglobals", timeout=180)
        # The panel is the last thing Plasma puts up.
        fresh.wait_until_succeeds(
            "grep -q '^plugin=org.kde.panel$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc", timeout=300
        )
        fresh.sleep(45)
        fresh.screenshot("became")

    with subtest("and one command takes it back"):
        fresh.succeed("nixos-rebuild list-generations >&2")
        fresh.succeed("nixos-rebuild switch --rollback --no-reexec >&2")
        fresh.fail("grep -q VARIANT_ID /etc/os-release")
        fresh.fail("test -e /run/current-system/sw/share/plasma")
  '';
}
