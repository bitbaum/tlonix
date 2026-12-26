# tlonix-loki: sign this computer in to Loki, look, sign out. See the script.
{
  writeShellApplication,
  lib,
  coreutils,
  curl,
  jq,
  xdg-utils,
  url ? "https://loki.orangecat.ch",
  folders ? [ ], # what the agent is lent; none named: it reaches everything
}:

writeShellApplication {
  name = "tlonix-loki";
  runtimeInputs = [
    coreutils
    curl
    jq
    xdg-utils
  ];
  runtimeEnv = {
    LOKI_URL = url;
    LOKI_FOLDERS = lib.concatMapStringsSep ", " (f: "~/${f}") folders;
  };
  text = builtins.readFile ./tlonix-loki.sh;
  meta.description = "Put this computer on your Loki account";
}
