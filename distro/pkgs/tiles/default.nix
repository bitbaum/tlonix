# Tiles: windows that find their own places, and keys to move among them.
# The arranging is Krohnkite's (MIT), a script inside KWin, as NixOS packages
# it. Changed here: its keys are the ones in distro/keys/scheme.json and no
# others (its own take Meta+K, Meta+L, Meta+Return and more), it does not
# write icons into the person's home folder, it leaves a window alone that is
# kept on top and on every desktop (Meta+Alt+O), and a line of gold (Edge.qml)
# shows which window has the keyboard.
{
  lib,
  runCommand,
  writeShellApplication,
  symlinkJoin,
  python3,
  kdePackages,
  systemd,
  coreutils,
}:

let
  script = runCommand "tlonix-tiles-script" { nativeBuildInputs = [ python3 ]; } ''
    mkdir -p $out/share/kwin/scripts
    cp -r ${kdePackages.krohnkite}/share/kwin/scripts/krohnkite $out/share/kwin/scripts/
    chmod -R u+w $out
    cd $out/share/kwin/scripts/krohnkite/contents
    python3 ${./keys.py} ${../../keys/scheme.json} ui/shortcuts.qml
    rm ui/iconinstaller.qml code/install-icons.py
    python3 ${./main.py} ui/main.qml code/script.js
    cp ${./Edge.qml} ui/Edge.qml
  '';

  # What it shows, in the languages of the desktop's own words.
  words = lib.importJSON ../desktop/shared/words.json;
  said = lib.concatMapStrings (
    language:
    let
      code = lib.head (lib.splitString "-" language);
    in
    ''
      ${code}*) on="${words."Tiles on".${language}}" off="${words."Tiles off".${language}}"; break ;;
    ''
  ) (lib.attrNames words."Tiles on");

  tiles = writeShellApplication {
    name = "tlonix-tiles";
    runtimeInputs = [
      kdePackages.kconfig
      systemd
      coreutils
    ];
    text = lib.replaceStrings [ "@words@" ] [ said ] (builtins.readFile ./tlonix-tiles.sh);
  };
in
symlinkJoin {
  name = "tlonix-tiles";
  paths = [
    script
    tiles
  ];
  meta = {
    description = "Windows that find their own places, switched on and off with one key";
    license = lib.licenses.mit;
    mainProgram = "tlonix-tiles";
    platforms = lib.platforms.linux;
  };
}
