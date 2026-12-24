# Ghostty in Tlonix's colours. It reads no settings for a whole computer, so it
# is told by name which file to read, as zellij is (distro/pkgs/zellij). A file
# named so is read last and would win over a person's own; so whoever wrote
# settings of their own is told nothing. The file of comments that Ghostty
# leaves at its first start is not that. The desktop may also start it over
# D-Bus, by its full path; those files name this one too.
{
  lib,
  symlinkJoin,
  writeShellScript,
  gnugrep,
  ghostty,
  # The colours it has before tlonix-colours has written any.
  colours,
}:

let
  start = writeShellScript "ghostty" ''
    own=''${XDG_CONFIG_HOME:-$HOME/.config}/ghostty
    case ''${1:-} in +*) exec ${lib.getExe ghostty} "$@" ;; esac
    if ! ${lib.getExe gnugrep} -qsE '^[[:space:]]*[^#[:space:]]' "$own/config" "$own/config.ghostty"; then
      set -- --config-file=${colours}/default/ghostty.conf "--config-file=?$HOME/.local/state/tlonix/terminal/ghostty.conf" "$@"
    fi
    exec ${lib.getExe ghostty} "$@"
  '';
in
symlinkJoin {
  inherit (ghostty) name;
  paths = [ ghostty ];
  postBuild = ''
    ln -sf ${start} $out/bin/ghostty
    for f in "$out"/share/{dbus-1/services,systemd/user}/*ghostty.service; do
      [ -e "$f" ] || continue
      sed "s|${ghostty}/bin/ghostty|$out/bin/ghostty|" "$f" > "$f.new"
      mv -f "$f.new" "$f"
    done
  '';
  meta = ghostty.meta // {
    mainProgram = "ghostty";
  };
}
