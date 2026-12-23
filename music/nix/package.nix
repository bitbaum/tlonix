# The Listening Room as a program: its own window (Qt WebEngine, as Virgil's),
# the website's music page from this computer's disk, the recordings fetched
# once each and kept (music/shell/music_server.py).
{
  lib,
  stdenv,
  makeWrapper,
  python3,
  qt6,
}:

let
  # The page and what it loads. Checked below: a file the page names and this
  # list misses fails the build. In .gitattributes the same files are kept in
  # the archive a computer downloads.
  ui = lib.fileset.toSource {
    root = ../../site;
    fileset = lib.fileset.unions (
      map (f: ../../site + "/${f}") [
        "music.html"
        "listen.webmanifest"
        "brand.js"
        "style.css"
        "css"
        "fonts"
        "img/brand"
        "data/music.json"
        "data/music-sound.json"
        "data/heard"
        "data/stars.bin"
        "data/cities.json"
        "js/astro.js"
        "js/common.js"
        "js/molecules-data.js"
        "js/molecules.js"
        "js/music-page.js"
        "js/music.js"
        "js/place.js"
        "js/playlists.js"
        "js/studio-worker.js"
        "js/studio.js"
        "js/sky-data.js"
        "js/sky-spec.js"
        "js/sky.js"
        "js/theme.js"
        "js/tz-places.js"
        "js/vendor/langkit-format.js"
        "js/vendor/soundkit.js"
        "de/music.html"
        "de/messages.js"
        "es/music.html"
        "es/messages.js"
        "fr/music.html"
        "fr/messages.js"
        "pt-BR/music.html"
        "pt-BR/messages.js"
      ]
    );
  };

  python = python3.withPackages (ps: [
    ps.pyqt6
    ps.pyqt6-webengine
  ]);
in
stdenv.mkDerivation {
  pname = "tlonix-music";
  version = "0.1.0";
  dontUnpack = true;
  nativeBuildInputs = [
    qt6.wrapQtAppsHook
    makeWrapper
  ];
  buildInputs = [
    qt6.qtbase
    qt6.qtwayland
    qt6.qtwebengine
  ];

  doCheck = true;
  nativeCheckInputs = [ python ];
  checkPhase = ''
    runHook preCheck
    python3 ${../test/test_page_files.py} ${ui}
    mkdir check && cp -r ${../shell} check/shell && cp -r ${../test} check/test
    python3 check/test/test_music_server.py
    runHook postCheck
  '';

  installPhase = ''
    runHook preInstall
    install -Dm644 -t $out/share/tlonix-music ${../shell/music-shell.py} ${../shell/music_server.py}
    runHook postInstall
  '';
  # store names carry a hash; the program imports its server by name
  postInstall = ''
    for f in $out/share/tlonix-music/*-music*.py; do
      mv "$f" "$out/share/tlonix-music/$(basename "$f" | sed 's/^[a-z0-9]\{32\}-//')"
    done
    makeWrapper ${python}/bin/python3 $out/bin/tlonix-music \
      --add-flags "-I $out/share/tlonix-music/music-shell.py" \
      --set-default TLONIX_MUSIC_UI ${ui}
  '';

  meta = {
    description = "Listening Room: say what you feel and hear it; free recordings, sets, two decks";
    homepage = "https://github.com/bitbaum/tlonix";
    platforms = lib.platforms.linux;
    mainProgram = "tlonix-music";
  };
}
