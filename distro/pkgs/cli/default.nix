# tlonix: one command for a Tlonix machine, with subcommands and --help on
# every level. It wraps what the machine already has: nixos-rebuild and the
# flake (update, rollback, generations), tlonix-sky (the Worlds) and
# tlonix-guide (Virgil). The Tlonix module installs it (tlonix.enable).
#
#   nix build github:bitbaum/tlonix#cli
{
  lib,
  writeShellApplication,
  coreutils,
  gnused,
  gawk,
  gnugrep,
  jq,
  git,
  findutils,
  hwdata,
}:

writeShellApplication {
  name = "tlonix";
  runtimeInputs = [
    coreutils
    gnused
    gawk
    gnugrep
    jq
    git
    findutils
  ];
  # The names of graphics cards, for `tlonix doctor`.
  runtimeEnv.TLONIX_PCI_IDS = "${hwdata}/share/hwdata/pci.ids";
  # shellcheck runs on the script as part of the build.
  text = builtins.readFile ./tlonix.sh;
  meta = {
    description = "tlonix: one command for a Tlonix machine (status, update, rollback, generations, world, virgil, doctor)";
    homepage = "https://github.com/bitbaum/tlonix";
    license = lib.licenses.mit;
    platforms = lib.platforms.linux;
    mainProgram = "tlonix";
  };
}
