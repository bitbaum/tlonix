# The small programs behind tlonix.updates (distro/modules/updates.nix), each
# in a file of its own so that a test can run it without a machine
# (distro/tests/updates.sh).
{
  symlinkJoin,
  writeShellApplication,
  coreutils,
  findutils,
  gawk,
  gnugrep,
  gnused,
  jq,
  nix,
  procps,
  systemd,
  util-linux,
}:

let
  program =
    name: file: runtimeInputs:
    writeShellApplication {
      inherit name;
      runtimeInputs = [
        coreutils
        findutils
        gnused
      ]
      ++ runtimeInputs;
      # shellcheck runs on each as part of the build.
      text = builtins.readFile file;
    };
  note = program "tlonix-update-note" ./note.sh [ jq ];
in
symlinkJoin {
  name = "tlonix-updates";
  paths = [
    note
    (program "tlonix-tidy" ./tidy.sh [
      nix
      util-linux
    ])
    (program "tlonix-fell-back" ./fell-back.sh [
      gnugrep
      jq
      nix
      note
    ])
    (program "tlonix-started" ./started.sh [
      gawk
      procps
      systemd
    ])
  ];
}
