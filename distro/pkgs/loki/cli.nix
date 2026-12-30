# tlonix-loki: sign this computer in to Loki, look, sign out. See the script.
{
  writeShellApplication,
  coreutils,
  curl,
  jq,
  xdg-utils,
  url ? "https://loki.orangecat.ch",
}:

writeShellApplication {
  name = "tlonix-loki";
  runtimeInputs = [
    coreutils
    curl
    jq
    xdg-utils
  ];
  runtimeEnv.LOKI_URL = url;
  text = builtins.readFile ./tlonix-loki.sh;
  meta.description = "Put this computer on your Loki account";
}
