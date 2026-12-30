# The Tlonix Sky: a Plasma 6 wallpaper that draws the real sky over a place.
#
#   nix build github:bitbaum/tlonix#sky
#
# Every shader is compiled here from source, for every graphics backend Qt
# uses; no compiled shader is kept in the repository. The sky and the Worlds
# under it are written once, in a dialect of GLSL that the website's browser
# and Qt both take (distro/worlds, the pinned copy); their own build tool
# wraps each for Qt, and qsb compiles the result. The same tool writes the
# light model (SkyState.js), the rule for today's World (today.js) and the
# list of Worlds, so the desktop cannot drift from the site. The table that
# turns a time zone into a rough place is built here too, from the tz database.
{
  lib,
  stdenvNoCC,
  kdePackages,
  nodejs,
  python3,
  tzdata,
  runtimeShell,
  # null: the place is the city the system's time zone is named after.
  # Or { latitude = 38.7; longitude = -9.1; } in degrees; used rounded to 0.1.
  defaultLocation ? null,
  # false: the wallpaper's default is to make no network call at all.
  defaultWeather ? true,
  # How much of it moves on a new desktop: "full", "calm", "still", or "auto"
  # (the wallpaper measures the computer and chooses).
  defaultLook ? "auto",
}:

assert lib.assertOneOf "defaultLook" defaultLook [
  "auto"
  "full"
  "calm"
  "still"
];

let
  words = (import ../desktop/shared/words.nix { inherit lib; }).tool;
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
    nodejs
    python3
  ];
  dontWrapQtApps = true;

  buildPhase = ''
    runHook preBuild

    # The Worlds and the sky, wrapped for Qt. --no-registry: read the pinned
    # folder, write only here.
    node ${../../worlds}/tools/build.mjs --dist built --no-registry
    mkdir -p contents/shaders contents/worlds
    # GLSL 300 es and 150 are the oldest the Worlds are written for (they use
    # integers); Direct3D and Metal get their own.
    for source in built/qt/*.frag; do
      qsb --glsl "300es,150" --hlsl 50 --msl 12 \
        -o "contents/worlds/$(basename "$source").qsb" "$source"
    done
    # The sky is the Worlds' own: the pass they are all drawn against.
    # Its scattered stars are left out: Heavens.qml draws the real ones.
    qsb --glsl "300es,150" --hlsl 50 --msl 12 -D HOST_STARS=1 \
      -o contents/shaders/sky.frag.qsb built/qt/_backdrop.frag
    rm contents/worlds/_backdrop.frag.qsb
    # The rings between two Worlds, and the soft enlarging, are the wallpaper's own.
    for own in portal soft; do
      qsb --glsl "300es,150" --hlsl 50 --msl 12 \
        -o contents/shaders/$own.frag.qsb ${./shaders}/$own.frag
    done

    cp built/qml/SkyState.js built/qml/WorldEffect.qml built/qml/passersby.js built/qml/today.js contents/ui/
    {
      echo ".pragma library"
      echo "// The Worlds this wallpaper holds: made by the build from each World's manifest."
      printf 'var REGISTRY = '
      cat built/qml/registry.json
      echo ";"
    } > contents/ui/registry.js
    # What it says, and the names of the Worlds, in the person's language.
    python3 ${words}/words.py qml contents/ui built/qml/registry.json
    python3 ${words}/words.py entries metadata.json
    # Each World's picture, for the settings page.
    for manifest in ${../../worlds}/*/manifest.json; do
      world=$(basename "$(dirname "$manifest")")
      test -s "contents/worlds/$world.frag.qsb"
      cp "$(dirname "$manifest")/preview.jpg" "contents/worlds/$world.jpg"
    done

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
                     '${entry "Weather" "Bool" (bool defaultWeather)}' \
      --replace-fail '${entry "Look" "String" "auto"}' \
                     '${entry "Look" "String" defaultLook}'

    # tlonix-sky, and the key that says "world next".
    worlds=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("built/qml/registry.json")).worlds.map((w) => w.id).join(" "))')
    substitute ${./tlonix-sky.sh} tlonix-sky \
      --subst-var-by shell ${runtimeShell} \
      --subst-var-by id ${meta'.Id} \
      --subst-var-by worlds "$worlds"

    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall

    plugin=$out/share/plasma/wallpapers/${meta'.Id}
    mkdir -p $plugin $out/share/tlonix
    cp -r metadata.json contents $plugin/
    # The same table, for programs that are not QML (the colour scheme switcher).
    cp zones.json $out/share/tlonix/zones.json

    install -Dm755 tlonix-sky $out/bin/tlonix-sky
    # Plasma reads this folder for keys that work everywhere (System Settings,
    # Shortcuts, shows it and lets a person change the key).
    mkdir -p $out/share/kglobalaccel
    cat > $out/share/kglobalaccel/${meta'.Id}.desktop <<EOF
    [Desktop Entry]
    Type=Application
    Name=Another World
    Comment=Go to the next World under the Tlonix Sky
    Exec=$out/bin/tlonix-sky world next
    Icon=preferences-desktop-wallpaper
    StartupNotify=false
    X-KDE-Shortcuts=Meta+Shift+W
    EOF
    python3 ${words}/words.py entries $out/share/kglobalaccel/${meta'.Id}.desktop

    runHook postInstall
  '';

  passthru = {
    pluginId = meta'.Id;
    inherit defaultLocation defaultWeather defaultLook;
  };

  meta = {
    description = "The real sky over you as a Plasma 6 wallpaper: sun, moon, stars and weather, and under it a World";
    mainProgram = "tlonix-sky";
    homepage = meta'.Website;
    platforms = lib.platforms.linux;
  };
}
