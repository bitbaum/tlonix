# Every claim has a command that checks it. These are the commands:
#
#   nix flake check                                 all of them, for this machine's kind
#   nix build .#checks.x86_64-linux.desktop -L      one of them, with its log
#
# `desktop` and `becomes` boot a virtual machine and need KVM; they are
# defined for x86_64-linux only, where they are run on every change.
{
  pkgs,
  lib,
  system,
  packages,
  module,
  # The flake itself and the NixOS it is locked to, for the test that follows
  # the documented commands inside a machine.
  self,
  nixpkgs,
}:

let
  # The Worlds the wallpaper is built from: every folder of distro/worlds that
  # holds a manifest (sync.sh copies only registered ones).
  worldIds = lib.filter (name: builtins.pathExists (../worlds + "/${name}/manifest.json")) (
    lib.attrNames (builtins.readDir ../worlds)
  );

  # What a check needs to draw with Qt and no graphics card: Mesa's llvmpipe,
  # found without a system driver folder, on a screen that is only memory.
  inSoftware = {
    nativeBuildInputs = [
      pkgs.kdePackages.qtdeclarative # qml
      pkgs.xorg-server # Xvfb
    ];
    buildInputs = [
      pkgs.kdePackages.qtbase
      pkgs.kdePackages.qtsvg
      pkgs.kdePackages.kirigami
    ];
    LIBGL_ALWAYS_SOFTWARE = "1";
    LIBGL_DRIVERS_PATH = "${pkgs.mesa}/lib/dri";
    __EGL_VENDOR_LIBRARY_FILENAMES = "${pkgs.mesa}/share/glvnd/egl_vendor.d/50_mesa.json";
    LD_LIBRARY_PATH = lib.makeLibraryPath [
      pkgs.libglvnd
      pkgs.mesa
    ];
    QT_PLUGIN_PATH = "${pkgs.kdePackages.qtbase}/lib/qt-6/plugins:${pkgs.kdePackages.qtsvg}/lib/qt-6/plugins";
    QT_XCB_GL_INTEGRATION = "xcb_egl";
    QSG_RHI_BACKEND = "opengl";
    QT_QUICK_CONTROLS_STYLE = "Basic";
    # Qt would otherwise send its warnings to the system journal, and the
    # checks, which read them, would see nothing.
    QT_FORCE_STDERR_LOGGING = "1";
    QT_MESSAGE_PATTERN = "%{message}";
  };
in
{
  # The wallpaper builds: every shader compiles (the sky's and each World's)
  # and the time zone table is made.
  sky = packages.sky;

  # The archive is what kpackagetool6 accepts, and the installer that
  # `nix run .#install-sky` runs puts the same files in a person's home.
  sky-install =
    pkgs.runCommand "tlonix-sky-install-check"
      {
        nativeBuildInputs = [
          pkgs.kdePackages.kpackage
          packages.install-sky
        ];
        # kpackagetool6 learns what a "Plasma/Wallpaper" is from libplasma.
        QT_PLUGIN_PATH = "${pkgs.kdePackages.libplasma}/lib/qt-6/plugins";
        QT_QPA_PLATFORM = "offscreen";
        # As on any desktop: the file type database, by which it knows a .tar.gz.
        XDG_DATA_DIRS = "${pkgs.shared-mime-info}/share";
      }
      ''
        id=${packages.sky.pluginId}
        archive=${packages.sky-plasmoid}/${packages.sky-plasmoid.archive}

        # 1. the archive, by hand, as on any distribution
        export HOME=$TMPDIR/by-hand XDG_DATA_HOME=$TMPDIR/by-hand/.local/share
        mkdir -p $HOME
        kpackagetool6 --type Plasma/Wallpaper --install $archive
        kpackagetool6 --type Plasma/Wallpaper --list | grep -qx $id
        test -s $XDG_DATA_HOME/plasma/wallpapers/$id/contents/shaders/sky.frag.qsb
        for world in ${lib.concatStringsSep " " worldIds}; do
          test -s $XDG_DATA_HOME/plasma/wallpapers/$id/contents/worlds/$world.frag.qsb
        done
        kpackagetool6 --type Plasma/Wallpaper --remove $id
        test ! -e $XDG_DATA_HOME/plasma/wallpapers/$id

        # 2. the installer, on a desktop that has kpackagetool6: install, again (upgrade), remove
        export HOME=$TMPDIR/with-tool XDG_DATA_HOME=$TMPDIR/with-tool/.local/share
        mkdir -p $HOME
        tlonix-install-sky | tee $TMPDIR/said
        grep -q 'Wallpaper type' $TMPDIR/said
        tlonix-install-sky
        kpackagetool6 --type Plasma/Wallpaper --list | grep -qx $id
        tlonix-install-sky remove
        test ! -e $XDG_DATA_HOME/plasma/wallpapers/$id

        # 3. the installer, where there is no kpackagetool6 at all
        export HOME=$TMPDIR/bare XDG_DATA_HOME=$TMPDIR/bare/.local/share
        mkdir -p $HOME
        PATH=${pkgs.coreutils}/bin ${lib.getExe packages.install-sky}
        diff -r $XDG_DATA_HOME/plasma/wallpapers/$id ${packages.sky}/share/plasma/wallpapers/$id

        touch $out
      '';

  # The sun decides day and night as documented, for a zone with a city and
  # a place given by hand; a zone without a city gives no place and changes
  # nothing; and both schemes exist.
  look =
    pkgs.runCommand "tlonix-look-check"
      {
        nativeBuildInputs = [ packages.look ];
        # The build sandbox has no time zone database of its own.
        TZDIR = "${pkgs.tzdata}/share/zoneinfo";
      }
      ''
        export HOME=$TMPDIR
        say() { echo "$1"; echo "$1" | grep -q "$2"; }

        say "$(TZ=Asia/Tokyo tlonix-look --dry-run --at 2026-06-21T12:00)" 'time zone Asia/Tokyo): TlonixDay$'
        say "$(TZ=Asia/Tokyo tlonix-look --dry-run --at 2026-06-21T23:00)" 'time zone Asia/Tokyo): TlonixNight$'
        say "$(TZ=America/Argentina/Ushuaia tlonix-look --dry-run --at 2026-12-21T13:00)" 'over -54.8, -68.3 (time zone .*): TlonixDay$'
        # A zone that names no city gives no place: nothing is guessed.
        say "$(TZ=UTC tlonix-look --dry-run --at 2026-03-20T12:00)" 'no place to compute the sun for: the time zone UTC names no city'
        say "$(TZ=Etc/GMT-3 tlonix-look --dry-run)" 'names no city'
        say "$(TZ=America/Lima tlonix-look --dry-run --at 2026-03-20T12:00)" 'over -12.1, -77.0 (time zone America/Lima): TlonixDay$'
        say "$(TZ=UTC tlonix-look --dry-run --at 2026-06-21T23:00 --latitude 38.72 --longitude -9.14)" 'over 38.7, -9.1 (set by hand): TlonixNight$'

        for scheme in TlonixDay TlonixNight; do
          grep -qx "ColorScheme=$scheme" ${packages.look}/share/color-schemes/$scheme.colors
        done
        if grep -rn 'Breeze' ${packages.look}/share/color-schemes/; then exit 1; fi

        touch $out
      '';

  # The Sun and the Moon are where an ephemeris says they are, within the
  # bounds the README states: the wallpaper's astro.js, run by the engine
  # that runs it on the desktop, and the same Sun in tlonix-look. The
  # measured distances are the result: cat result
  astro =
    pkgs.runCommand "tlonix-astro-check"
      {
        nativeBuildInputs = [
          pkgs.kdePackages.qtdeclarative # qml
          packages.look
        ];
        buildInputs = [ pkgs.kdePackages.qtbase ];
        QML_IMPORT_PATH = "${pkgs.kdePackages.qtdeclarative}/lib/qt-6/qml";
        QT_QPA_PLATFORM = "offscreen";
        # So that Qt has nothing to say about the locale in the result.
        LC_ALL = "C.UTF-8";
        # Qt would otherwise send what the check prints to the system journal.
        QT_FORCE_STDERR_LOGGING = "1";
      }
      ''
        export HOME=$TMPDIR
        mkdir -p work/contents
        cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents/ui work/contents/ui
        cp ${./astro-check.qml} work/astro-check.qml
        { echo ".pragma library"; printf 'var REF = '; cat ${./astro-reference.json}; echo ";"; } > work/reference.js

        (cd work && qml --apptype core astro-check.qml) 2>&1 | tee measured
        grep -q 'Moon, lit part: mean' measured
        if grep -q OUTSIDE measured; then exit 1; fi
        tlonix-look --check-against ${./astro-reference.json} | tee -a measured
        grep -v '^$' measured > $out
      '';

  # The network ledger in the README is the whole of it: in everything Tlonix
  # installs of its own, one piece of code opens a connection, and it is to
  # one address. The list it found is the result: cat result
  ledger =
    pkgs.runCommand "tlonix-network-ledger"
      {
        sky = "${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}";
        look = packages.look;
        installer = packages.install-sky;
        guide = "${packages.guide}/lib/node_modules/tlonix-guide";
      }
      ''
        own="$sky/metadata.json $sky/contents/ui $sky/contents/config $sky/contents/art/emblem.svg $look/bin $look/libexec $look/share/plasma $installer/bin"

        # Every address written anywhere in it, cut down to its host.
        grep -rhoE "https?://[^\"[:space:]<>]+" $own | sed -E "s|^(https?://[^/?]+).*|\1|" | sort -u > hosts
        cat hosts
        # Two are names of file formats (never fetched), one is the project's
        # own page, shown as a link in Plasma's wallpaper list. One is called.
        printf '%s\n' \
          "http://www.kde.org" \
          "http://www.w3.org" \
          "https://api.open-meteo.com" \
          "https://github.com" > expected
        diff expected hosts

        # Everything that could open a connection, in QML, Python or shell.
        grep -rhoE "XMLHttpRequest\(|WebSocket|QtNetwork|QtWebSockets|QtWebEngine|urllib|http\.client|import socket|import requests|\b(curl|wget|nc|ssh)\b" $own | sort | uniq -c > calls || true
        cat calls
        test "$(cat calls | wc -l)" = 1
        grep -qE "^ *1 XMLHttpRequest\($" calls
        # And that one is the weather, behind the switch.
        grep -q "if (!weather) return" $sky/contents/ui/Sky.qml
        grep -q "api.open-meteo.com/v1/forecast" $sky/contents/ui/Sky.qml

        # Virgil, the guide: his own service on 127.0.0.1, a local model on
        # 127.0.0.1 (Ollama, when it is on), and a provider's servers only with
        # your own key. His window may talk to nothing but his own service.
        grep -rhoE "https?://[^\"[:space:]<>\`'$]+" $guide/server $guide/shared $guide/shell $guide/catalogue.json \
          | sed -E "s|^(https?://[^/?]+).*|\1|" | LC_ALL=C sort -u > guide-hosts
        cat guide-hosts
        printf '%s\n' \
          "http://127.0.0.1:" \
          "http://127.0.0.1:11434" \
          "http://localhost" \
          "https://api.anthropic.com" > guide-expected
        diff guide-expected guide-hosts
        grep -q "connect-src 'self'" $guide/server/http.mjs
        # The provider's address is used only with a key from the keyring.
        grep -q 'if (!key || !this.model) return' $guide/server/model/anthropic.mjs

        {
          echo "Addresses written in what Tlonix installs of its own:"
          sed "s/^/  /" hosts
          echo "Code that opens a connection:"
          cat calls
          echo "Addresses in Virgil, the guide (127.0.0.1 is this machine):"
          sed "s/^/  /" guide-hosts
        } > $out
      '';

  # The options do what their descriptions say: a place is rounded to 0.1
  # degree before it reaches anything, the weather switch changes the
  # wallpaper's default, the look can be left out, and the local model
  # service runs only when asked for.
  options =
    let
      eval =
        extra:
        (pkgs.nixos {
          imports = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
            extra
          ];
        }).config;
      plain = eval { };
      placed = eval {
        tlonix.sky.location = {
          latitude = 38.7223;
          longitude = -9.1393;
        };
        tlonix.sky.weather.enable = false;
      };
      bare = eval {
        tlonix.look.enable = false;
        tlonix.ai.local.enable = true;
      };
      xml = sky: "${sky}/share/plasma/wallpapers/${sky.pluginId}/contents/config/main.xml";
    in
    assert plain.services.desktopManager.plasma6.enable;
    assert plain.services.displayManager.sddm.wayland.enable;
    assert !plain.services.ollama.enable;
    assert plain.tlonix.packages.sky.defaultLocation == null;
    assert
      placed.tlonix.packages.sky.defaultLocation == {
        latitude = 38.7;
        longitude = -9.1;
      };
    assert !bare.services.desktopManager.plasma6.enable;
    assert bare.services.ollama.enable;
    # The local model, once on, is the one named, downloaded when the system switches.
    assert bare.services.ollama.loadModels == [ bare.tlonix.ai.local.model ];
    # Virgil comes with the look, as each person's own service, and goes with one line.
    assert plain.systemd.user.services ? tlonix-guide;
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_SETTINGS == "user";
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_PROVIDER == "auto";
    assert !(plain.systemd.user.services.tlonix-guide.environment ? TLONIX_GUIDE_OLLAMA_MODEL);
    assert !(bare.systemd.user.services ? tlonix-guide);
    assert !((eval { tlonix.guide.enable = false; }).systemd.user.services ? tlonix-guide);
    # What Virgil writes to tlonix.json, after approval, is what the system
    # becomes: the language, the battery's charge limit; and Virgil listens
    # in the system's language, with the multilingual model when that is
    # not English.
    assert
      let
        chosen = eval {
          # { "language": "de_CH.UTF-8", "chargeLimit": 80 }, as Virgil writes it.
          tlonix.guide.systemSettings = ./fixtures/tlonix-chosen.json;
          tlonix.guide.voice.enable = true;
        };
        voice = chosen.systemd.user.services.tlonix-guide.environment;
      in
      chosen.i18n.defaultLocale == "de_CH.UTF-8"
      && lib.hasInfix "charge_control_end_threshold" chosen.systemd.services.tlonix-charge-limit.script
      && voice.TLONIX_GUIDE_VOICE_LANGUAGE == "de"
      && lib.hasSuffix "ggml-base.bin" voice.TLONIX_GUIDE_WHISPER_MODEL;
    assert !(plain.systemd.services ? tlonix-charge-limit);
    assert plain.i18n.defaultLocale == "en_US.UTF-8";
    assert
      (eval { tlonix.guide.voice.enable = true; }).systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_VOICE_LANGUAGE == "en";
    # Nobody is made root by another name: no account is trusted by Nix
    # beyond root, and Docker, whose group is root in all but name, is not
    # switched on.
    assert plain.nix.settings.trusted-users == [ "root" ];
    assert !plain.virtualisation.docker.enable;
    # The two services NixOS's Plasma module would start that use the
    # network unasked stay off unless the configuration turns them on.
    assert !plain.services.geoclue2.enable;
    assert !plain.services.fwupd.enable;
    assert
      (eval {
        services.fwupd.enable = true;
        services.geoclue2.enable = true;
      }).services.fwupd.enable;
    # No time zone and no place: the build says so. A zone with a city, or a
    # place, and it has nothing to say.
    assert lib.any (lib.hasInfix "tlonix.sky.location") plain.warnings;
    assert !lib.any (lib.hasInfix "tlonix.sky.location") placed.warnings;
    assert !lib.any (lib.hasInfix "tlonix.sky.location") (eval { time.timeZone = "Asia/Tokyo"; }).warnings;
    assert lib.any (lib.hasInfix "tlonix.sky.location") (eval { time.timeZone = "UTC"; }).warnings;
    pkgs.runCommand "tlonix-options-check" { } ''
      grep -q 'name="AutoLocation" type="Bool"><default>true<' ${xml plain.tlonix.packages.sky}
      grep -q 'name="Weather" type="Bool"><default>true<' ${xml plain.tlonix.packages.sky}
      # Nothing chosen: today's World, at whatever detail this computer draws easily.
      grep -q 'name="World" type="String"><default>today<' ${xml plain.tlonix.packages.sky}
      grep -q 'name="Quality" type="Int"><default>-1<' ${xml plain.tlonix.packages.sky}

      grep -q 'name="AutoLocation" type="Bool"><default>false<' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Latitude" type="Double"><default>38.7' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Longitude" type="Double"><default>-9.1' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Weather" type="Bool"><default>false<' ${xml placed.tlonix.packages.sky}
      # The place as it was written, more exact than a tenth, is nowhere in what was built.
      if grep -rF -e 38.72 -e 9.139 ${placed.tlonix.packages.sky} ${placed.tlonix.packages.look}; then exit 1; fi
      grep -q -- '--latitude 38.7' ${placed.tlonix.packages.look}/bin/tlonix-look
      if grep -q -- '--latitude' ${plain.tlonix.packages.look}/bin/tlonix-look; then exit 1; fi

      touch $out
    '';

  # The Worlds on the desktop are the website's: the pinned sources pass
  # their own build tool's checks; the light model the wallpaper runs
  # (SkyState.js, in QML's engine) gives the same numbers as the site's
  # (lib/skystate.js, in node) for 200 random skies; and today's World is the
  # same World by both copies of the rule, for every day of four years. The
  # World of each of the next days is the result: cat result
  worlds =
    pkgs.runCommand "tlonix-worlds-check"
      {
        nativeBuildInputs = [
          pkgs.nodejs
          pkgs.kdePackages.qtdeclarative # qml
        ];
        buildInputs = [ pkgs.kdePackages.qtbase ];
        QML_IMPORT_PATH = "${pkgs.kdePackages.qtdeclarative}/lib/qt-6/qml";
        QT_QPA_PLATFORM = "offscreen";
        LC_ALL = "C.UTF-8";
        QT_FORCE_STDERR_LOGGING = "1";
        QT_MESSAGE_PATTERN = "%{message}";
      }
      ''
        export HOME=$TMPDIR WORLDS_TMP=$TMPDIR
        plugin=${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}
        cp -r ${../worlds} worlds && chmod -R u+w worlds

        # 1. the sources are sound, and the copies made for QML are the ones these sources give
        node worlds/tools/build.mjs --check | tee built
        if grep -v '^ok ' built | grep -q .; then exit 1; fi
        cmp worlds/qml/SkyState.js $plugin/contents/ui/SkyState.js

        # 2. one light model, two engines
        node worlds/tools/qml-parity.mjs | tee parity
        grep -q 'parity: ok' parity

        # 3. one rule for today's World, two engines; every World has its turn
        mkdir -p work/contents && cp -r $plugin/contents/ui work/contents/ui
        cp ${./today-check.qml} work/today-check.qml
        first=20454 days=1461   # 2026-01-01 and the four years after it
        (cd work && qml --apptype core today-check.qml -- $first $days) > desktop 2>&1 || { cat desktop; exit 1; }
        node --input-type=module -e "
          import { worldOfDay } from '$PWD/worlds/index.js';
          import { REGISTRY } from '$PWD/worlds/registry.js';
          const out = [];
          for (let day = $first; day < $first + $days; day++) out.push(worldOfDay(new Date(day * 86400000 + 43200000), REGISTRY.worlds).id);
          console.log(out.join(' '));
        " > site
        cmp site desktop
        for world in ${lib.concatStringsSep " " worldIds}; do
          grep -qw "$world" desktop
          test -s $plugin/contents/worlds/$world.frag.qsb
          test -s $plugin/contents/worlds/$world.jpg
        done
        test "$(tr ' ' '\n' < desktop | sort -u | wc -l)" = ${toString (lib.length worldIds)}

        {
          echo "${toString (lib.length worldIds)} Worlds: ${lib.concatStringsSep ", " worldIds}"
          tail -1 parity
          echo "Today's World by the site's rule and by the desktop's: the same on each of $days days."
          echo "How often each came up in them:"
          tr ' ' '\n' < desktop | sort | uniq -c
        } > $out
      '';

  # Several desktops share one graphics card and do not get in each other's
  # way when they measure it; and a World is held still only as a last resort,
  # after two measurements a minute apart. Three runs of tests/desks.qml, all
  # without a graphics card, as everything here; the first two are told that
  # there is one, so that they measure:
  #   three small desktops started at once: each is measured, never two at the
  #   same moment, none before the shell has had 25 seconds, and every World
  #   moves at the end (drawn small enough, even this is fast enough);
  #   one large desktop: too slow for certain. It rests first, is measured
  #   again a minute later, and only then is it held still; the journal lines
  #   carry the numbers;
  #   one desktop left to look for a graphics card itself: it finds none, and
  #   the World is held still from the start, with nothing measured.
  # The result is what the wallpaper wrote: result/small, result/large, result/none.
  desks =
    pkgs.runCommand "tlonix-sky-desks" inSoftware ''
      export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
      mkdir -p $XDG_RUNTIME_DIR $out work
      cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents work/
      cp ${./desks.qml} work/desks.qml
      cd work

      Xvfb :8 -screen 0 2560x1600x24 -nolisten tcp >$TMPDIR/xvfb.log 2>&1 &
      export DISPLAY=:8
      for _ in $(seq 50); do test -e /tmp/.X11-unix/X8 && break; sleep 0.2; done

      run() {
        timeout 400 qml desks.qml -- "''${@:2}" > $out/$1 2>&1 || { cat $out/$1 $TMPDIR/xvfb.log; exit 1; }
        cat $out/$1
        if grep -Eq 'did not load|is not a type|is not installed|ReferenceError|TypeError|Cannot assign|failed to load|does not have a matching property|Unable to assign' $out/$1; then
          echo "the log above names a failure"
          exit 1
        fi
      }
      # seconds after the wallpaper started, of the first line that matches
      at() { grep -E "$2" $out/$1 | head -1 | sed -E 's/.*; ([0-9]+) s after the wallpaper started.*/\1/'; }

      run small garden - 75 3 256 144 0 card
      grep -qx 'DESKS measuring at once, at most: 1' $out/small
      test "$(grep -c '^DESKS end: measured, ' $out/small)" = 3
      ! grep -q 'held still\|rests for a minute\|HELD STILL\|resting' $out/small
      test "$(grep -c 'Tlonix Sky: the World keeps tier' $out/small)" -ge 3
      test "$(at small 'Tlonix Sky: the World (keeps|is drawn at) tier')" -ge 25

      run large garden - 300 1 2560 1600 0 card
      rested=$(at large 'Tlonix Sky: the World came too slowly; it rests for a minute')
      held=$(at large 'Tlonix Sky: this computer draws the World too slowly to move it; it is held still')
      echo "rested after $rested s, held still after $held s"
      test "$rested" -ge 25
      test $((held - rested)) -ge 60
      grep -Eq 'it is held still \(garden on .*[0-9]+ (ms|a second).*; [0-9]+ s after the wallpaper started\)\. Measured again in 5 minutes' $out/large
      grep -q '^DESKS end: .*HELD STILL' $out/large

      # Left to look for itself, here, where there is no graphics card: held still at once, nothing measured.
      run none garden - 60 1 640 400
      grep -q 'Tlonix Sky: this computer has no graphics card' $out/none
      grep -q '^DESKS end: never measured, .*NO GRAPHICS CARD' $out/none
      ! grep -q 'Tlonix Sky: the World \(keeps\|is drawn at\|came\)' $out/none
      frames=$(grep '^DESKS 10 s' $out/none | sed -E 's/.*, ([0-9]+) frames a second.*/\1/')
      test "$frames" -le 1
    '';

  # The sky really draws: the compiled shaders are loaded by Qt and render a
  # day, a night and a snowfall without a graphics card, then every World at
  # dusk and at night, the sky alone, and rain over a World; the settings
  # page loads; and so does what is shown when no place is known. The
  # pictures are the result: result/*.png.
  preview =
    pkgs.runCommand "tlonix-sky-preview" inSoftware
      ''
        export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
        mkdir -p $XDG_RUNTIME_DIR $out work
        cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents work/
        cp ${../pkgs/sky/preview.qml} work/preview.qml
        cp ${./settings-page.qml} work/settings-page.qml
        cp ${./no-place.qml} work/no-place.qml
        cd work

        Xvfb :7 -screen 0 1280x800x24 -nolisten tcp >$TMPDIR/xvfb.log 2>&1 &
        export DISPLAY=:7
        for _ in $(seq 50); do test -e /tmp/.X11-unix/X7 && break; sleep 0.2; done

        ok() {
          cat log
          if grep -Eq 'did not load|is not a type|is not installed|ReferenceError|TypeError|Cannot assign|failed to load|Error decoding|does not have a matching property|Unable to assign' log; then
            echo "the log above names a failure"
            exit 1
          fi
          test -s "$1"
        }
        # shot <name> <moment> <weather> <latitude> <longitude> [World]: no World named is that day's own
        shot() {
          timeout 300 qml preview.qml -- "$out/$1.png" "$2" "$3" 1280 800 "$4" "$5" - ''${6:-today} >log 2>&1 || { cat log $TMPDIR/xvfb.log; exit 1; }
          grep -q 'Tlonix Sky: the shader is running' log
          # the World asked for is the one that was drawn
          case "''${6:-today}" in
            today) grep -Eq 'Tlonix Sky preview: (${lib.concatStringsSep "|" worldIds})' log ;;
            none) grep -q 'Tlonix Sky preview: no World' log ;;
            *) grep -q "Tlonix Sky preview: $6" log ;;
          esac
          ok "$out/$1.png"
        }
        shot day   2026-06-21T12:00:00Z clear  38.7  -9.1
        shot night 2026-01-15T23:30:00Z clear  38.7  -9.1
        shot snow  2026-01-15T09:00:00Z snow   60.2  24.9
        shot south 2026-12-21T05:00:00Z clouds -33.9 151.2

        # Every World under the same sky: a winter dusk and the night after it, the Moon up.
        for world in ${lib.concatStringsSep " " worldIds}; do
          shot world-$world-dusk  2026-12-18T15:50:00Z clear 47.4 8.5 $world
          shot world-$world-night 2026-12-18T21:30:00Z clear 47.4 8.5 $world
        done
        shot sky-alone  2026-12-18T21:30:00Z clear 47.4 8.5 none
        shot world-rain 2026-12-18T21:30:00Z rain  47.4 8.5 lake

        timeout 120 qml settings-page.qml -- "$out/settings.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/settings.png"
        timeout 120 qml no-place.qml -- "$out/no-place.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/no-place.png"
      '';

  # No package of ours installs into a folder that belongs to another
  # package. Plasma's packages (its shell, a look-and-feel, a wallpaper) are
  # folders; when two Nix packages install into one, NixOS puts the folder
  # together out of links, and Plasma refuses to load a file that a link
  # leads out of the folder. A script of ours in Plasma's shell package did
  # that to the lock screen. So: nothing under share/plasma/shells at all,
  # and every package of that kind we install carries our own name.
  own-folders =
    pkgs.runCommand "tlonix-own-folders"
      {
        ours = [
          packages.sky
          packages.look
          packages.guide
          packages.install-sky
        ]
        ++ lib.optional (packages ? installer) packages.installer;
      }
      ''
        echo "Folders of Plasma's kind that Tlonix's packages install:" > $out
        for package in $ours; do
          if [ -e $package/share/plasma/shells ]; then
            echo "$package installs into Plasma's shell: $(find $package/share/plasma/shells -type f | head -3)"
            exit 1
          fi
          for kind in $package/share/plasma/* $package/share/kwin/* $package/share/kpackage/* $package/share/sddm/themes $package/share/ksplash/Themes; do
            [ -d "$kind" ] || continue
            for folder in "$kind"/*; do
              case "$(basename "$folder")" in
                com.tlonix.*) echo "  ''${folder#/nix/store/*-}" >> $out ;;
                *)
                  echo "$package installs into a folder that is not its own: $folder"
                  exit 1
                  ;;
              esac
            done
          done
        done
        cat $out
      '';
}
// lib.optionalAttrs (system == "x86_64-linux") {
  desktop = pkgs.testers.runNixOSTest (import ./desktop.nix { inherit module packages; });
  becomes = pkgs.testers.runNixOSTest (import ./becomes.nix { inherit nixpkgs self packages; });
}
# The image: `installer` needs no machine; `live` and `install` start the
# image in one (image.nix).
// lib.optionalAttrs (system == "x86_64-linux") (
  import ./image.nix {
    inherit
      pkgs
      lib
      self
      nixpkgs
      system
      ;
  }
)
