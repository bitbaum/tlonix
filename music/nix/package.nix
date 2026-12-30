# Klangy as a program: its own window (Qt WebEngine, as Virgil's). What it
# shows is Klangy's own player, the files klangy.orangecat.ch serves, from this
# computer's disk. player.json says which release of bitbaum/klangy, and its
# hash; newest.sh takes the newest one. The recordings are fetched once each and
# kept (music/shell/music_server.py).
{
  lib,
  stdenv,
  fetchurl,
  makeWrapper,
  python3,
  qt6,
  runCommand,
}:

let
  player = lib.importJSON ./player.json;
  ui =
    runCommand "klangy-${player.name}"
      {
        files = fetchurl {
          url = "https://github.com/bitbaum/klangy/releases/download/${player.name}/player.tar.gz";
          inherit (player) sha256;
        };
      }
      ''
        mkdir $out
        tar -xzf $files -C $out
      '';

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
    python3 check/test/test_music_keys.py
    python3 check/test/test_world_player.py ${ui}
    runHook postCheck
  '';

  installPhase = ''
    runHook preInstall
    install -Dm644 -t $out/share/tlonix-music ${../shell/music-shell.py} ${../shell/world-player.py} ${../shell/music_server.py} ${../shell/music_keys.py}
    runHook postInstall
  '';
  # store names carry a hash; the program imports its server by name
  postInstall = ''
    for f in $out/share/tlonix-music/*-*.py; do
      mv "$f" "$out/share/tlonix-music/$(basename "$f" | sed 's/^[a-z0-9]\{32\}-//')"
    done
    makeWrapper ${python}/bin/python3 $out/bin/tlonix-music \
      --add-flags "-I $out/share/tlonix-music/music-shell.py" \
      --set-default TLONIX_MUSIC_UI ${ui}
    # the World's music, without a window
    makeWrapper ${python}/bin/python3 $out/bin/tlonix-world-music \
      --add-flags "-I $out/share/tlonix-music/world-player.py" \
      --prefix QT_PLUGIN_PATH : ${qt6.qtmultimedia}/${qt6.qtbase.qtPluginPrefix} \
      --set-default TLONIX_MUSIC_UI ${ui}
  '';

  # With nothing from the desktop around it, it can still turn a recording into
  # sound: it comes as far as looking for the session bus, which is not here.
  doInstallCheck = true;
  installCheckPhase = ''
    runHook preInstallCheck
    env -i HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR $out/bin/tlonix-world-music > said 2>&1 || true
    cat said
    grep -q "no session bus" said
    runHook postInstallCheck
  '';

  meta = {
    description = "Klangy: say what you feel and hear it; free recordings, sets, two decks";
    homepage = "https://github.com/bitbaum/tlonix";
    platforms = lib.platforms.linux;
    mainProgram = "tlonix-music";
  };
}
