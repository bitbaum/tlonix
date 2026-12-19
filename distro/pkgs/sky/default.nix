# The Tlonix Sky: a Plasma 6 wallpaper that draws the real sky over a place.
#
#   nix build github:bitbaum/tlonix#sky
#
# The shader is compiled here from sky.frag, for every graphics backend Qt
# uses; no compiled shader is kept in the repository. The table that turns a
# time zone into a rough place is built here too, from the tz database.
{
  lib,
  stdenvNoCC,
  kdePackages,
  python3,
  tzdata,
  # null: the place is the city the system's time zone is named after.
  # Or { latitude = 38.7; longitude = -9.1; } in degrees; used rounded to 0.1.
  defaultLocation ? null,
  # false: the wallpaper's default is to make no network call at all.
  defaultWeather ? true,
}:

let
  meta' = (lib.importJSON ./package/metadata.json).KPlugin;
  bool = b: if b then "true" else "false";
  entry = name: type: value: ''<entry name="${name}" type="${type}"><default>${value}</default></entry>'';
in
stdenvNoCC.mkDerivation {
  pname = "tlonix-sky";
  version = meta'.Version;

  src = ./package;

  nativeBuildInputs = [
    kdePackages.qtshadertools # qsb
    python3
  ];
  dontWrapQtApps = true;

  buildPhase = ''
    runHook preBuild

    qsb --glsl "100es,120,150" --hlsl 50 --msl 12 \
      -o contents/shaders/sky.frag.qsb contents/shaders/sky.frag

    python3 ${./make-zones.py} ${tzdata}/share/zoneinfo zones.json contents/ui/zones.js

    # The defaults a new desktop starts with. Each person can still change
    # them in the wallpaper's own settings.
    substituteInPlace contents/config/main.xml \
      --replace-fail '${entry "AutoLocation" "Bool" "true"}' \
                     '${entry "AutoLocation" "Bool" (bool (defaultLocation == null))}' \
      --replace-fail '${entry "Latitude" "Double" "0"}' \
                     '${entry "Latitude" "Double" (toString (defaultLocation.latitude or 0))}' \
      --replace-fail '${entry "Longitude" "Double" "0"}' \
                     '${entry "Longitude" "Double" (toString (defaultLocation.longitude or 0))}' \
      --replace-fail '${entry "Weather" "Bool" "true"}' \
                     '${entry "Weather" "Bool" (bool defaultWeather)}'

    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall

    plugin=$out/share/plasma/wallpapers/${meta'.Id}
    mkdir -p $plugin $out/share/tlonix
    cp -r metadata.json contents $plugin/
    # The same table, for programs that are not QML (the colour scheme switcher).
    cp zones.json $out/share/tlonix/zones.json

    runHook postInstall
  '';

  passthru = {
    pluginId = meta'.Id;
    inherit defaultLocation defaultWeather;
  };

  meta = {
    description = "The real sky over you as a Plasma 6 wallpaper: sun, moon, stars and weather";
    homepage = meta'.Website;
    platforms = lib.platforms.linux;
  };
}
