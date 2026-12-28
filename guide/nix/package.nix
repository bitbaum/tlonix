# Virgil, the Tlonix guide: the service, its window and its command line.
#
#   tlonix-guide         the service and the command line (Node)
#   tlonix-guide-shell   the window: a frameless Qt WebEngine view (Python)
#
# The window's page is built here from guide/ui with esbuild; the fonts are
# Inter and Cormorant from nixpkgs, the World previews come from the site's
# own World folders in this repository.
{
  lib,
  stdenv,
  buildNpmPackage,
  importNpmLock,
  nodejs,
  makeWrapper,
  python3,
  qt6,
  inter,
  cormorant,
  git,
  ffmpeg-headless,
  whisper-cpp,
  ollama,
  kdePackages,
  wireplumber,
  pipewire,
  networkmanager,
  bluez,
  xdg-utils,
  libsecret,
  bubblewrap,
  dbus,
  wayland,
  wayland-scanner,
  writeText,
  bash,
  coreutils,
  xvfb,
}:

let
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.json
      ../package-lock.json
      ../apps.json
      ../artists.json
      ../catalogue.json
      ../icons
      ../moods.json
      ../server
      ../shared
      ../shell
      ../ui
      ../scripts
      ../models.json
      ../speech.json
      ../tsconfig.json
    ];
  };

  worlds = lib.fileset.toSource {
    root = ../../site/worlds;
    fileset = lib.fileset.fileFilter (f: f.name == "preview.jpg") ../../site/worlds;
  };

  # What runs the quicker speech models: fetched when a person picks one, not
  # before (376 MB). The paths are named without being depended on, so they are
  # not in the system; nixpkgs' cache holds them as they are.
  speechEngine = lib.concatMapStringsSep ":" (p: builtins.unsafeDiscardStringContext p.outPath) [
    python3
    python3.pkgs.sherpa-onnx
    python3.pkgs.numpy
  ];

  # What runs a model on this computer, in the same way: named, not depended on.
  thinkEngine = builtins.unsafeDiscardStringContext ollama.outPath;

  python = python3.withPackages (ps: [
    ps.pyqt6
    ps.pyqt6-webengine
  ]);

  shell = stdenv.mkDerivation {
    pname = "tlonix-guide-shell";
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
      qt6.qtdeclarative
      kdePackages.layer-shell-qt
    ];
    installPhase = ''
      install -Dm644 ${../shell/guide-shell.py} $out/share/tlonix-guide/guide-shell.py
      makeWrapper ${python}/bin/python3 $out/bin/tlonix-guide-shell \
        --add-flags "-I $out/share/tlonix-guide/guide-shell.py"
      install -Dm644 ${../shell/line.py} $out/share/tlonix-guide/line.py
      install -Dm644 ${../shell/Line.qml} $out/share/tlonix-guide/Line.qml
      makeWrapper ${python}/bin/python3 $out/bin/tlonix-guide-line \
        --set-default TLONIX_LINE_FONTS ${cormorant}/share/fonts/opentype \
        --add-flags "-I $out/share/tlonix-guide/line.py"
    '';
    # The line's picture finds every part it draws with.
    doInstallCheck = true;
    installCheckPhase = ''
      echo '{}' | HOME=$TMPDIR QT_QPA_PLATFORM=offscreen $out/bin/tlonix-guide-line
    '';
    meta.mainProgram = "tlonix-guide-shell";
  };

  # His own desktop: mouse and keyboard for it, and what runs in its box
  # (server/desk.mjs). KWin and Firefox are the running system's own.
  hands = stdenv.mkDerivation {
    pname = "tlonix-guide-hands";
    version = "0.1.0";
    dontUnpack = true;
    nativeBuildInputs = [ wayland-scanner ];
    buildInputs = [ wayland ];
    buildPhase = ''
      xml=${kdePackages.plasma-wayland-protocols}/share/plasma-wayland-protocols/fake-input.xml
      wayland-scanner client-header $xml fake-input.h
      wayland-scanner private-code $xml fake-input.c
      cc -O2 -Wall -I. ${../shell/hands.c} fake-input.c -lwayland-client -lm -o tlonix-guide-hands
    '';
    installPhase = "install -Dm755 tlonix-guide-hands $out/bin/tlonix-guide-hands";
  };
  deskParts = writeText "tlonix-guide-desk.json" (builtins.toJSON {
    bwrap = lib.getExe bubblewrap;
    bus = "${dbus}/bin/dbus-run-session";
    python = "${python}/bin/python3";
    script = "${../shell/desk.py}";
    hands = "${hands}/bin/tlonix-guide-hands";
  });

  # A World from a sentence (server/maker.mjs): the Worlds' own rules and
  # compiler, and what draws it in software, in a box.
  makerParts = writeText "tlonix-guide-maker.json" (builtins.toJSON {
    bwrap = lib.getExe bubblewrap;
    sh = "${bash}/bin/sh";
    sleep = "${coreutils}/bin/sleep";
    screen = "${xvfb}/bin/Xvfb";
    qml = "${kdePackages.qtdeclarative}/bin/qml";
    qsb = "${kdePackages.qtshadertools}/bin/qsb";
    draw = "${../shell/draw.qml}";
    worlds = "${lib.fileset.toSource {
      root = ../../distro/worlds;
      fileset = lib.fileset.unions [ ../../distro/worlds/lib ../../distro/worlds/tools ../../distro/worlds/village/world.frag ../../distro/worlds/index.js ];
    }}";
    plugins = lib.makeSearchPath "lib/qt-6/plugins" [ kdePackages.qtbase kdePackages.qtsvg ];
    imports = lib.makeSearchPath "lib/qt-6/qml" [ kdePackages.qtdeclarative ];
  });

  # Programs the settings are changed with. The running Plasma's own tools
  # come first (/run/current-system/sw/bin), so they always match it.
  runtime = [
    git
    ffmpeg-headless
    whisper-cpp
    kdePackages.kconfig
    kdePackages.plasma-workspace
    kdePackages.libkscreen
    wireplumber
    pipewire
    networkmanager
    bluez
    xdg-utils
    libsecret
  ];
in
buildNpmPackage {
  pname = "tlonix-guide";
  version = "0.1.0";
  inherit src nodejs;

  # Checked against the sums in package-lock.json itself. One sum over all of
  # them, kept here by hand, was wrong after every update that a machine made.
  npmDeps = importNpmLock { npmRoot = ./..; };
  npmConfigHook = importNpmLock.npmConfigHook;
  # Only two packages bring a script: esbuild, which works without it, and
  # usocket, which is taken out again below and does not compile this way.
  npmRebuildFlags = [ "--ignore-scripts" ];

  nativeBuildInputs = [ makeWrapper ];

  env = {
    TLONIX_GUIDE_FONT_SANS = "${inter}/share/fonts/truetype/InterVariable.ttf";
    TLONIX_GUIDE_FONT_SERIF = "${cormorant}/share/fonts/opentype/Cormorant-Italic.otf";
    TLONIX_GUIDE_WORLDS = "${worlds}";
  };

  # The one list of keys, from where it is kept.
  postPatch = "cp ${../../distro/keys/scheme.json} keys.json";

  npmBuildScript = "build";
  postBuild = ''
    for f in pause markdown title; do
      npx esbuild shared/$f.mjs --bundle --format=esm --platform=node --outfile=shared/$f.mjs --allow-overwrite
    done
  '';
  # dbus-next's optional usocket is a node-gyp build whose config keeps the
  # whole npm cache (276 MiB) alive; the session bus works over Node's own
  # sockets without it.
  npmPruneFlags = [ "--omit=optional" ];

  postInstall = ''
    # It names every package's archive in the store, and would keep them alive.
    rm -f $out/lib/node_modules/tlonix-guide/node_modules/.package-lock.json
    makeWrapper ${lib.getExe nodejs} $out/bin/tlonix-guide \
      --add-flags $out/lib/node_modules/tlonix-guide/server/main.mjs \
      --set-default TLONIX_GUIDE_SHELL ${lib.getExe shell} \
      --set-default TLONIX_GUIDE_LINE ${shell}/bin/tlonix-guide-line \
      --set-default TLONIX_GUIDE_DESK ${deskParts} \
      --set-default TLONIX_GUIDE_MAKER ${makerParts} \
      --set-default TLONIX_GUIDE_PYTHON ${python3}/bin/python3 \
      --set-default TLONIX_GUIDE_SPEECH_ENGINE ${speechEngine} \
      --set-default TLONIX_GUIDE_THINK_ENGINE ${thinkEngine} \
      --set-default TLONIX_GUIDE_UI $out/lib/node_modules/tlonix-guide/dist \
      --prefix PATH : /run/current-system/sw/bin \
      --suffix PATH : ${lib.makeBinPath runtime}
  '';

  # What is installed is less than what is in the folder (package.json, files).
  # The tests see the folder; this starts what is installed. Without a running
  # guide it says so, after every one of its files was read.
  doInstallCheck = true;
  installCheckPhase = ''
    runHook preInstallCheck
    XDG_RUNTIME_DIR=$TMPDIR HOME=$TMPDIR $out/bin/tlonix-guide toggle 2>&1 | tee said || true
    grep -q "The guide is not running" said
    if grep -rlE '${builtins.storeDir}/[a-z0-9]{32}-[^/ ]*[.]tgz' $out; then
      echo "the archives of the packages would stay on the computer"; exit 1
    fi
    runHook postInstallCheck
  '';

  passthru = { inherit shell speechEngine thinkEngine; };

  meta = {
    description = "Virgil, the Tlonix guide: change the computer by saying or touching what you want";
    homepage = "https://github.com/bitbaum/tlonix";
    platforms = lib.platforms.linux;
    mainProgram = "tlonix-guide";
  };
}
