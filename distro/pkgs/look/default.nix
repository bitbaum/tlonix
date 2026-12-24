# The Tlonix look, apart from the wallpaper itself:
#   - the Tlonix Day and Tlonix Night colour schemes, derived here from
#     Breeze and refused by the build if a text/background pair is too faint;
#   - tlonix-look, which picks one of them by the sun, and asks the running
#     Plasma to make the sky the wallpaper of each desktop, once;
#   - the terminals' colours (terminal.json, terminal.nix), and
#     tlonix-colours, which gives them the desktop's accent and, if asked,
#     its light or dark.
#   - a script inside KWin (./screens) that has it look again the moment a
#     screen is plugged in.
#
# Nothing here is installed into a folder that belongs to another package
# (share/plasma/shells/org.kde.plasma.desktop, a look-and-feel of KDE's):
# NixOS puts such a shared folder together out of links, and Plasma refuses
# to load what a link leads out of. A script of ours in Plasma's shell
# package once cost every Tlonix machine its lock screen. The check
# `own-folders` and the `desktop` test keep it that way.
{
  lib,
  stdenvNoCC,
  makeWrapper,
  python3,
  writeTextDir,
  symlinkJoin,
  kdePackages,
  systemd,
  sky,
  # null: the place comes from the time zone. Or { latitude; longitude; }.
  defaultLocation ? null,
}:

let
  terminal = import ./terminal.nix { inherit lib; };
  # night/ and day/ with @accent@ still open, and default/, the night in gold.
  colours = symlinkJoin {
    name = "tlonix-terminal-colours";
    paths = [
      (writeTextDir "terminal.json" (builtins.readFile ./terminal.json))
    ]
    ++ lib.concatLists (
      lib.mapAttrsToList (dir: files: lib.mapAttrsToList (n: t: writeTextDir "${dir}/${n}" t) files) {
        night = terminal.files terminal.palettes.night;
        day = terminal.files terminal.palettes.day;
        default = terminal.default;
      }
    );
  };
in
stdenvNoCC.mkDerivation {
  pname = "tlonix-look";
  inherit (sky) version;

  dontUnpack = true;
  nativeBuildInputs = [
    makeWrapper
    python3
  ];

  buildPhase = ''
    runHook preBuild
    mkdir schemes
    python3 ${./make-schemes.py} \
      ${kdePackages.breeze}/share/color-schemes/BreezeLight.colors \
      ${kdePackages.breeze}/share/color-schemes/BreezeDark.colors \
      schemes
    TLONIX_TERMINAL=${colours} python3 ${./tlonix-colours.py} --check
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall

    install -Dm644 -t $out/share/color-schemes schemes/TlonixDay.colors schemes/TlonixNight.colors
    mkdir -p $out/share/kwin/scripts
    cp -r ${./screens} $out/share/kwin/scripts/com.tlonix.screens
    chmod -R u+w $out/share/kwin/scripts/com.tlonix.screens
    python3 ${(import ../desktop/shared/words.nix { inherit lib; }).tool}/words.py entries $out/share/kwin/scripts/com.tlonix.screens/metadata.json
    install -Dm644 ${./tlonix-look.py} $out/libexec/tlonix-look.py

    makeWrapper ${python3}/bin/python3 $out/bin/tlonix-look \
      --add-flags "-I $out/libexec/tlonix-look.py" \
      ${lib.optionalString (defaultLocation != null) ''
        --add-flags "--latitude ${toString defaultLocation.latitude} --longitude ${toString defaultLocation.longitude}" \
      ''} \
      --set TLONIX_ZONES ${sky}/share/tlonix/zones.json \
      --prefix PATH : ${
        lib.makeBinPath [
          kdePackages.kconfig
          kdePackages.plasma-workspace
          kdePackages.libkscreen # kscreen-doctor, for the names of the screens
          systemd # busctl, to ask the running Plasma for a wallpaper
        ]
      } \
      --prefix XDG_DATA_DIRS : $out/share

    install -Dm644 ${./tlonix-colours.py} $out/libexec/tlonix-colours.py
    makeWrapper ${python3}/bin/python3 $out/bin/tlonix-colours \
      --add-flags "-I $out/libexec/tlonix-colours.py" \
      --set TLONIX_TERMINAL ${colours} \
      --prefix PATH : ${
        lib.makeBinPath [
          kdePackages.kconfig
          systemd # busctl
        ]
      }

    runHook postInstall
  '';

  passthru = { inherit terminal colours; };

  meta = {
    description = "Tlonix Day and Tlonix Night colour schemes, switched by the sun";
    homepage = sky.meta.homepage;
    platforms = lib.platforms.linux;
    mainProgram = "tlonix-look";
  };
}
