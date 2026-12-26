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
  libfprint,
  restic,
  runCommand,
  util-linux,
  udisks2,
  libsecret,
  callPackage,
  agents ? callPackage ../agents { },
}:

let
  # The coding helpers, from the one list of apps: "command=package".
  helpers = lib.concatMapStringsSep " " (app: "${app.command}=${app.attr}") (
    lib.filter (app: lib.elem "coding helper" (app.need or [ ])) (lib.importJSON ../../../guide/apps.json).apps
  );
  words = "status update rollback generations world settings programs keys playing colour web virgil ask explain try new env git backup code ports safety agents shell account setup doctor help";

  # restic by itself: its package brings two programs for backups over the
  # network (rclone alone is 100 MB), and `tlonix backup` writes to a drive.
  resticAlone = runCommand "restic-alone-${restic.version}" { } ''
    install -D ${restic}/bin/.restic-wrapped $out/bin/restic
    $out/bin/restic version
  '';

  # Every fingerprint reader the library knows, "vendor:product yes|no": what it
  # can use, and what it knows it cannot. (Read when this is built; only the
  # list comes along, not the library.)
  fingerprints = runCommand "fingerprint-readers" { } ''
    awk '/^#/ { can = /Supported by/ ? "yes" : /unsupported/ ? "no" : can }
      match($0, /^usb:v[0-9A-F]{4}p[0-9A-F]{4}/) { print tolower(substr($0, 6, 4) ":" substr($0, 11, 4)), can }' \
      ${libfprint}/lib/udev/hwdb.d/*-libfprint-*.hwdb > $out
    test "$(grep -c ' yes$' $out)" -gt 100
    test "$(grep -c ' no$' $out)" -gt 10
  '';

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
    runtimeEnv.TLONIX_FINGERPRINT_IDS = "${fingerprints}";
    # shellcheck runs on the script as part of the build.
    text =
      builtins.replaceStrings
        [
          "# include env.sh\n"
          "# include git.sh\n"
          "# include try.sh\n"
          "# include backup.sh\n"
          "# include hardware.sh\n"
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
          (builtins.replaceStrings [ "@apps@" ] [ "${../../../guide/apps.json}" ] (builtins.readFile ./try.sh))
          (builtins.replaceStrings
            [
              "@backup_tools@"
              "@backup_words@"
            ]
            [
              (lib.makeBinPath [
                resticAlone
                util-linux
                udisks2
                libsecret
              ])
              # BIP 39's English list (MIT): 2048 plain words, no two of
              # which begin with the same four letters.
              "${./words.txt}"
            ]
            (builtins.readFile ./backup.sh)
          )
          (builtins.readFile ./hardware.sh)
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
    description = "tlonix: one command for a Tlonix machine (status, update, rollback, generations, world, colour, web, virgil, ask, try, new, env, git, backup, code, ports, account, setup, doctor)";
    homepage = "https://github.com/bitbaum/tlonix";
    license = lib.licenses.mit;
    platforms = lib.platforms.linux;
    mainProgram = "tlonix";
  };
}
