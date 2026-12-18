# The Tlonix look, apart from the wallpaper itself:
#   - the Tlonix Day and Tlonix Night colour schemes, derived here from
#     Breeze and refused by the build if a text/background pair is too faint;
#   - tlonix-look, which picks one of them by the sun;
#   - the script Plasma runs once per user to make the sky the wallpaper.
{
  lib,
  stdenvNoCC,
  makeWrapper,
  python3,
  kdePackages,
  systemd,
  sky,
  # null: the place comes from the time zone. Or { latitude; longitude; }.
  defaultLocation ? null,
}:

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
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall

    install -Dm644 -t $out/share/color-schemes schemes/TlonixDay.colors schemes/TlonixNight.colors
    install -Dm644 ${./tlonix_sky_wallpaper.js} \
      $out/share/plasma/shells/org.kde.plasma.desktop/contents/updates/tlonix_sky_wallpaper.js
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
          systemd # busctl, to ask the running Plasma for a wallpaper
        ]
      } \
      --prefix XDG_DATA_DIRS : $out/share

    runHook postInstall
  '';

  meta = {
    description = "Tlonix Day and Tlonix Night colour schemes, switched by the sun";
    homepage = sky.meta.homepage;
    platforms = lib.platforms.linux;
    mainProgram = "tlonix-look";
  };
}
