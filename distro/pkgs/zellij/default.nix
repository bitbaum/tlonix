# zellij, looking like Tlonix every time and not only the first.
#
# At its first start zellij writes a settings file of its own into the home
# folder, and from then on reads that one instead of the system's: Tlonix's
# colours were there once and never again. Told by name which file to read, it
# writes none. Whoever has a file of their own keeps it; the one zellij wrote
# by itself, and nobody touched, does not count as that.
{
  lib,
  symlinkJoin,
  writeShellScript,
  coreutils,
  zellij,
  settings ? "/etc/zellij/config.kdl",
}:

let
  start = writeShellScript "zellij" ''
    own=''${XDG_CONFIG_HOME:-$HOME/.config}/zellij/config.kdl
    # Set by an outer zellij of ours: asked again, as the person may have written a file since.
    [ "$ZELLIJ_CONFIG_FILE" != ${settings} ] || unset ZELLIJ_CONFIG_FILE
    if [ -z "$ZELLIJ_CONFIG_FILE$ZELLIJ_CONFIG_DIR" ] && [ -e ${settings} ]; then
      case $([ ! -e "$own" ] || ${lib.getExe' coreutils "sha256sum"} <"$own") in
        "" | 57b95e6a455fab6d36aea36221a976bf13fe1d9e7a57d5d9162fdae3afc08e20*) # what 0.46.0 writes
          export ZELLIJ_CONFIG_FILE=${settings} ;;
      esac
    fi
    # Its first question, whether it should be the desktop's terminal, is
    # answered as its "Don't Show Again" does: one Enter there would change the desktop.
    asked=''${XDG_DATA_HOME:-$HOME/.local/share}/zellij/desktop_integration.json
    [ -e "$asked" ] || { ${lib.getExe' coreutils "mkdir"} -p "''${asked%/*}" && echo '{"flags":["SetupNeverShow"]}' >"$asked"; } 2>/dev/null
    exec ${lib.getExe zellij} "$@"
  '';
in
symlinkJoin {
  inherit (zellij) name;
  paths = [ zellij ];
  postBuild = "ln -sf ${start} $out/bin/zellij";
  meta = zellij.meta // {
    mainProgram = "zellij";
  };
}
