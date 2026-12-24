# tlonix: one command for a Tlonix machine, with subcommands and --help on
# every level. It wraps what the machine already has: nixos-rebuild and the
# flake (update, rollback, generations), tlonix-sky (the Worlds) and
# tlonix-guide (Virgil). The Tlonix module installs it (tlonix.enable).
#
#   nix build github:bitbaum/tlonix#cli
{
  lib,
  symlinkJoin,
  writeShellApplication,
  writeTextFile,
  coreutils,
  gnused,
  gawk,
  gnugrep,
  jq,
  git,
  findutils,
  hwdata,
  callPackage,
  agents ? callPackage ../agents { },
}:

let
  # The coding helpers, from the one list of apps: "command=package".
  helpers = lib.concatMapStringsSep " " (app: "${app.command}=${app.attr}") (
    lib.filter (app: lib.elem "coding helper" (app.need or [ ])) (lib.importJSON ../../../guide/apps.json).apps
  );
  words = "status update rollback generations world settings programs keys playing virgil ask explain new env git code agents shell account setup doctor help";

  command = writeShellApplication {
    name = "tlonix";
    runtimeInputs = [
      coreutils
      gnused
      gawk
      gnugrep
      jq
      git
      findutils
      agents
    ];
    # The names of graphics cards, for `tlonix doctor`.
    runtimeEnv.TLONIX_PCI_IDS = "${hwdata}/share/hwdata/pci.ids";
    # shellcheck runs on the script as part of the build.
    text =
      builtins.replaceStrings
        [
          "# include env.sh\n"
          "# include git.sh\n"
          "@helpers@"
        ]
        [
          (builtins.replaceStrings
            [
              "@kinds@"
              "@postgres@"
            ]
            [
              "${./kinds.json}"
              "${./postgres.nix.txt}"
            ]
            (builtins.readFile ./env.sh)
          )
          (builtins.readFile ./git.sh)
          helpers
        ]
        (builtins.readFile ./tlonix.sh);
  };

  # Tab, in bash.
  completion = writeTextFile {
    name = "tlonix-completion";
    destination = "/share/bash-completion/completions/tlonix";
    text = builtins.replaceStrings [ "@words@" ] [ words ] (builtins.readFile ./completion.bash);
  };
in
symlinkJoin {
  name = "tlonix";
  paths = [
    command
    completion
  ];
  meta = {
    description = "tlonix: one command for a Tlonix machine (status, update, rollback, generations, world, virgil, ask, new, env, git, code, account, setup, doctor)";
    homepage = "https://github.com/bitbaum/tlonix";
    license = lib.licenses.mit;
    platforms = lib.platforms.linux;
    mainProgram = "tlonix";
  };
}
