# Every claim has a command that checks it. These are the commands:
#
#   nix flake check                                 all of them, for this machine's kind
#   nix build .#checks.x86_64-linux.desktop-look -L      one of them, with its log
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
  loki,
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

  # The clock panel: what it works out by itself, and its alarms and timers
  # against KClock's own service, which keeps and rings them: started by the bus
  # with a clock that says 7:29:45, rung, killed, and once living in Tokyo.
  clock =
    pkgs.runCommand "tlonix-clock-check"
      {
        nativeBuildInputs = [
          pkgs.kdePackages.qtdeclarative # qml
          pkgs.dbus
          pkgs.procps
        ];
        QT_QPA_PLATFORM = "offscreen";
        LC_ALL = "C.UTF-8";
        TZDIR = "${pkgs.tzdata}/share/zoneinfo";
        QT_FORCE_STDERR_LOGGING = "1";
        # It rings, and nobody hears it.
        PULSE_SERVER = "unix:/nonexistent";
        PIPEWIRE_REMOTE = "none";
        ALSA_CONFIG_PATH = "/dev/null";
        dontWrapQtApps = true;
      }
      ''
        export HOME=$TMPDIR
        mkdir -p work/shared
        ui=${packages.desktop}/share/plasma/plasmoids/com.tlonix.clock/contents/ui
        cp $ui/clock.js $ui/words.js $ui/places.js $ui/zones.js work/
        cp $ui/shared/Alarms.qml $ui/shared/words.js work/shared/
        echo "Alarms Alarms.qml" > work/shared/qmldir
        cp ${./clock.qml} work/clock.qml
        cp ${./alarms.qml} work/alarms.qml
        cd work

        export QML_IMPORT_PATH=${pkgs.kdePackages.plasma-workspace}/lib/qt-6/qml:${pkgs.kdePackages.qtdeclarative}/lib/qt-6/qml

        # Each prints "ok" for what holds and leaves with an error otherwise.
        qml --apptype core clock.qml 2>&1 | tee said
        # In Cairo the night the clocks go forward has no midnight.
        TZ=Africa/Cairo qml --apptype core clock.qml -- midnight 2>&1 | tee -a said

        with() { # <name> <how the service is started> [what alarms.qml is told]
          export HOME=$TMPDIR/$1 XDG_RUNTIME_DIR=$TMPDIR/$1/run XDG_DATA_DIRS=$TMPDIR/$1/share
          mkdir -p $XDG_DATA_DIRS/dbus-1/services
          mkdir -m 700 $XDG_RUNTIME_DIR
          printf '[D-BUS Service]\nName=org.kde.kclockd\nExec=${pkgs.coreutils}/bin/env %s ${pkgs.kdePackages.kclock}/bin/kclockd\n' "$2" \
            > $XDG_DATA_DIRS/dbus-1/services/org.kde.kclockd.service
          timeout 150 dbus-run-session --config-file=${pkgs.dbus}/share/dbus-1/session.conf -- \
            bash ${pkgs.writeText "alarms.sh" ''
              set -o pipefail
              qml --apptype core alarms.qml -- "$@" 2>&1 | while read -r line; do
                echo "$line"
                case $line in *KILL) pkill -KILL -f bin/kclockd ;; esac
              done
            ''} $3 > $1.said 2>&1 < /dev/null || { cat $1.said; exit 1; }
          pkill -KILL -f bin/kclockd || true
          cat $1.said | tee -a said
        }
        export TZ=Europe/Zurich
        off=$(( $(date -d "today 07:29:45" +%s) - $(date +%s) ))
        with rings "LD_PRELOAD=${pkgs.libfaketime}/lib/libfaketime.so.1 FAKETIME=$(printf %+d $off) FAKETIME_DONT_FAKE_MONOTONIC=1"
        with elsewhere TZ=Asia/Tokyo elsewhere
        grep "ok " said > $out
        test "$(wc -l < $out)" -ge 40
      '';

  # The network ledger in the README is the whole of it: in everything Tlonix
  # installs of its own, three pieces of code open a connection: the sky's and
  # the clock's weather, to one address, and the news somebody chose. The list
  # it found is the result: cat result
  ledger =
    pkgs.runCommand "tlonix-network-ledger"
      {
        sky = "${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}";
        look = packages.look;
        desktop = packages.desktop;
        installer = packages.install-sky;
        guide = "${packages.guide}/lib/node_modules/tlonix-guide";
        music = "${packages.music}/share/tlonix-music";
        agents = "${packages.agents}";
      }
      ''
        own="$sky/metadata.json $sky/contents/ui $sky/contents/config $sky/contents/art/emblem.svg $look/bin $look/libexec $look/share $desktop/share/plasma/plasmoids $desktop/share/plasma/desktoptheme $desktop/lib/tlonix-osd $installer/bin"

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
        grep -qE "^ *2 XMLHttpRequest\($" calls
        # The clock's one, for two things: the weather behind its switch, and
        # the news only from addresses the person gave; there are none to begin with.
        clock=$desktop/share/plasma/plasmoids/com.tlonix.clock/contents
        test "$(grep -c "XMLHttpRequest(" $clock/ui/shared/Shared.qml)" = 1
        grep -q "if (!wantsWeather || " $clock/ui/shared/Shared.qml
        grep -q "if (!sources.length) return" $clock/ui/shared/Shared.qml
        grep -q '<entry name="news" type="StringList"><default></default>' $clock/config/main.xml
        # And the third is the sky's, behind the same kind of switch.
        grep -q "if (!weather) return" $sky/contents/ui/Sky.qml
        grep -q "api.open-meteo.com/v1/forecast" $sky/contents/ui/Sky.qml

        # Virgil, the guide: his own service on 127.0.0.1, a local model on
        # 127.0.0.1 (Ollama, when it is on), and a provider's servers only with
        # your own key or plan. His window may talk to nothing but his own service.
        grep -rhoE "https?://[^\"[:space:]<>\`'$]+" $guide/server $guide/shared $guide/shell $guide/catalogue.json \
          | sed -E "s|^(https?://[^/?]+).*|\1|" | LC_ALL=C sort -u > guide-hosts
        cat guide-hosts
        printf '%s\n' \
          "http://127.0.0.1" \
          "http://127.0.0.1:" \
          "http://127.0.0.1:11434" \
          "http://localhost" \
          "http://localhost:" \
          "https://account.apple.com" \
          "https://all.api.radio-browser.info" \
          "https://api.anthropic.com" \
          "https://api.deepseek.com" \
          "https://api.groq.com" \
          "https://api.open-meteo.com" \
          "https://api.openai.com" \
          "https://app.fastmail.com" \
          "https://archive-api.open-meteo.com" \
          "https://auth.openai.com" \
          "https://calendar.google.com" \
          "https://chatgpt.com" \
          "https://de1.api.radio-browser.info" \
          "https://generativelanguage.googleapis.com" \
          "https://loki.orangecat.ch" \
          "https://myaccount.google.com" \
          "https://openrouter.ai" \
          "https://orangecat.ch" \
          "https://solon.orangecat.ch" > guide-expected
        diff guide-expected guide-hosts
        grep -q "connect-src 'self'" $guide/server/http.mjs
        # The account is used only after a sign-in. What a model looks up goes
        # through ai-kit, and his own desktop has one door: the public web.
        grep -q 'isPrivateAddress' $guide/server/door.mjs
        grep -q -- '--unshare-all' $guide/server/desk.mjs
        if grep -q -- '--share-net' $guide/server/desk.mjs; then exit 1; fi
        # Remote providers are used only with a key from the keyring or env.
        grep -q 'if (!key || !this.model) return' $guide/server/model/anthropic.mjs
        grep -q 'if (!this.model || (!key && !LOOPBACK.test(this.url)))' $guide/server/model/openai-compat.mjs

        # What an update may have to fetch to build Virgil: npm's registry,
        # as the ledger says, and nothing else.
        grep -oE '"resolved": "https?://[^/"]+' ${../../guide/package-lock.json} | sort -u > npm-hosts
        diff <(echo '"resolved": "https://registry.npmjs.org') npm-hosts
        # A linked computer speaks to the website, and one file does it.
        diff <(printf '%s\n' $agents/lib/tlonix_agents/{account,doors}.py) <(grep -rl "HTTPSConnection" $agents --include='*.py' | sort)
        grep -hoE "https?://[a-z][^\"[:space:]]*" $agents/lib/tlonix_agents/account.py | sort -u > account-hosts
        diff <(echo "https://tlonix.com") account-hosts
        # The rest of `tlonix` for coding agents names no address and opens no
        # connection but to Virgil's socket on this machine; `tlonix mcp` listens
        # to nothing but its own input. One file more asks a website, the one
        # whose address a person typed: `tlonix web add`. And one asks Ollama,
        # on this machine unless OLLAMA_HOST says otherwise: `tlonix code --here`.
        diff <(printf '%s\n' $agents/lib/tlonix_agents/{here,webs}.py) <(grep -rl "urllib.request" $agents --include='*.py' | sort)
        here=$agents/lib/tlonix_agents/here.py
        grep -qF 'os.environ.get("OLLAMA_HOST") or "127.0.0.1:11434"' $here
        test "$(grep -c "\.open(" $here)" = 1
        diff <(echo 'http://{host}') <(grep -oE "https?://[^\"]*" $here)
        if grep -nE "urlopen|HTTPSConnection|\.bind\(|\.listen\(|create_connection" $here; then exit 1; fi
        test "$(grep -c "urlopen(" $agents/lib/tlonix_agents/webs.py)" = 1
        if grep -oE "https?://[a-z]" $agents/lib/tlonix_agents/webs.py; then exit 1; fi
        if grep -rhE "https?://" $agents --include='*.py' --exclude={account,webs,here,doors}.py | grep -vE 'opencode.ai/config.json|modelcontextprotocol.io/specification'; then exit 1; fi
        # (`tlonix ports` reads the kernel's list and writes its numbers as
        # addresses: AF_INET without a socket. ".ssh" is a folder.)
        if grep -rnE "HTTPSConnection|urllib|\.bind\(|\.listen\(|create_connection|(^|[^.])\b(curl|wget|nc|ssh)\b" $agents --include='*.py' --exclude={account,webs,here,doors}.py; then exit 1; fi
        if grep -rn "AF_INET" $agents --include='*.py' --exclude={account,webs,here,ports,doors}.py; then exit 1; fi
        diff <(printf '%s\n' $agents/lib/tlonix_agents/{doors,virgil}.py) <(grep -rlE "socket\.socket\(" $agents --include='*.py' | sort)
        grep -rq "socket.AF_UNIX" $agents --include=virgil.py
        # A helper in a box reaches GitHub through a door that adds the
        # person's sign-in (tlonix safety). It names no other address, and
        # listens in a folder of the person's and on this machine only.
        doors=$agents/lib/tlonix_agents/doors.py
        diff <(printf '%s\n' "http://127.0.0.1:" "https://github.com/") <(grep -oE "https?://[^\"{[:space:]]*" $doors | sort -u)
        grep -qxF 'API = {"api.github.com", "uploads.github.com"}' $doors
        diff <(echo '_Tcp(("127.0.0.1", 0), Git)') <(grep -oE '_Tcp\(\(.*Git\)' $doors)
        diff <(echo 's = socket.socket(socket.AF_UNIX)') <(grep -E "socket\.socket\(" $doors | sed 's/^ *//')
        if grep -nE "AF_INET|create_connection|urllib" $doors; then exit 1; fi

        # Klangy: its own page on 127.0.0.1, and a recording from the website
        # the first time it is played. Its address on the web is where a link
        # leads that opens in the browser; the window never calls it.
        grep -rhoE "https?://[^\"[:space:]<>\`'{$]+" $music | sed -E "s|^(https?://[^/?]+).*|\1|" | LC_ALL=C sort -u > music-hosts
        cat music-hosts
        printf '%s\n' "http://127.0.0.1:" "https://klangy.orangecat.ch" "https://tlonix.com" > music-expected
        diff music-expected music-hosts

        {
          echo "Addresses written in what Tlonix installs of its own:"
          sed "s/^/  /" hosts
          echo "Code that opens a connection:"
          cat calls
          echo "Addresses in Virgil, the guide (127.0.0.1 is this machine):"
          sed "s/^/  /" guide-hosts
          echo "  and the pages he looks up when you ask, with a model online"
          echo "Addresses in Klangy:"
          sed "s/^/  /" music-hosts
          echo "The account, once a person linked the computer:"
          sed "s/^/  /" account-hosts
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
    # It keeps itself current, from /etc/nixos#tlonix, and one line stops it.
    assert plain.systemd.timers ? tlonix-update;
    assert plain.systemd.timers.tlonix-update.timerConfig.OnCalendar == "hourly";
    assert lib.hasInfix "/etc/nixos" plain.systemd.services.tlonix-update.script;
    assert lib.hasInfix "nixosConfigurations.tlonix." plain.systemd.services.tlonix-update.script;
    assert !((eval { tlonix.updates.enable = false; }).systemd.services ? tlonix-update);
    # It builds in the background and is used from the next start, or at
    # once when the person says so, which anyone at the machine may.
    assert lib.hasInfix "switch-to-configuration\" boot" plain.systemd.services.tlonix-update.script;
    assert plain.systemd.services ? tlonix-update-apply;
    # What the person asks for waits for neither the charger nor another
    # connection; the hourly look does, and says so (tests/updates.sh), which
    # a condition of systemd's would not.
    assert !(plain.systemd.services.tlonix-update.unitConfig ? ConditionACPower);
    assert plain.systemd.services.tlonix-update-now.environment ? TLONIX_UPDATE_ASKED;
    assert !(plain.systemd.services.tlonix-update.environment ? TLONIX_UPDATE_ASKED);
    assert lib.hasInfix "tlonix-update-now.service" plain.security.polkit.extraConfig;
    assert lib.hasInfix "tlonix-update-apply.service" plain.security.polkit.extraConfig;
    # pkgs.claude-code is the release Tlonix carries, not the one in NixOS
    # (where the package set is Tlonix's to make, not given from outside); and
    # so are Claude and Grok Bot on the desktop.
    assert
      let
        inherit
          (import "${nixpkgs}/nixos/lib/eval-config.nix" {
            inherit system;
            modules = [
              module
              {
                tlonix.enable = true;
                system.stateVersion = "26.11";
              }
            ];
          })
          pkgs
          ;
        version = file: (lib.importJSON file).version;
      in
      pkgs.claude-code.version == version ../pkgs/claude-code/manifest.json
      && (
        system != "x86_64-linux"
        || (
          pkgs.claude-desktop.version == version ../pkgs/debs/claude-desktop.json
          && pkgs.grok-bot.version == version ../pkgs/debs/grok-bot.json
        )
      );
    assert bare.services.ollama.enable;
    # The local model, once on, is the one named, downloaded when the system switches.
    assert bare.services.ollama.loadModels == [ bare.tlonix.ai.local.model ];
    # Virgil comes with the look, as each person's own service, and goes with one line.
    assert plain.systemd.user.services ? tlonix-guide;
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_SETTINGS == "user";
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_SHORTCUT == "Meta+Space";
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_LISTEN_SHORTCUT == "Meta+Alt+Space";
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_ALT_SHORTCUT == "";
    assert plain.systemd.user.services.tlonix-guide.environment.TLONIX_GUIDE_SHORTCUTS == "declarative";
    assert plain.tlonix.keys.terminal == "Meta+Return";
    assert plain.tlonix.keys.settings == "Meta+Shift+S";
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
          # { "language": "de_CH.UTF-8", "chargeLimit": 80, "printing": true }, as Virgil writes it.
          tlonix.guide.systemSettings = ./fixtures/tlonix-chosen.json;
          tlonix.guide.voice.enable = true;
        };
        voice = chosen.systemd.user.services.tlonix-guide.environment;
      in
      chosen.i18n.defaultLocale == "de_CH.UTF-8"
      && chosen.services.printing.enable
      && chosen.services.avahi.enable
      && !chosen.services.printing.browsed.enable
      && chosen.services.avahi.settings.publish.disable-publishing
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
    # Nothing asks the network for printers before somebody said yes.
    assert !plain.services.printing.enable;
    assert !plain.services.avahi.enable;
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
    pkgs.runCommand "tlonix-options-check" { nativeBuildInputs = [ pkgs.python3 ]; } ''
      grep -q 'name="AutoLocation" type="Bool"><default>true<' ${xml plain.tlonix.packages.sky}
      grep -q 'name="Weather" type="Bool"><default>true<' ${xml plain.tlonix.packages.sky}
      # Nothing chosen: today's World, at whatever detail this computer draws easily.
      grep -q 'name="World" type="String"><default>today<' ${xml plain.tlonix.packages.sky}
      grep -q 'name="Quality" type="Int"><default>-1<' ${xml plain.tlonix.packages.sky}
      # The look is left to the wallpaper unless the configuration names one.
      grep -q 'name="Look" type="String"><default>auto<' ${xml plain.tlonix.packages.sky}
      grep -q 'name="Look" type="String"><default>still<' ${xml (eval { tlonix.sky.look = "still"; }).tlonix.packages.sky}
      grep -q 'name="Emblem" type="Bool"><default>true<' ${xml plain.tlonix.packages.sky}
      # The program that says a wish to the wallpaper, and the key that says "the next World".
      test -x ${plain.tlonix.packages.sky}/bin/tlonix-sky
      grep -qx 'X-KDE-Shortcuts=Meta+Shift+W' ${plain.tlonix.packages.sky}/share/kglobalaccel/${plain.tlonix.packages.sky.pluginId}.desktop
      grep -qx 'X-KDE-Shortcuts=Meta+Shift+W' ${plain.tlonix.packages.keys}/share/kglobalaccel/com.tlonix.sky.desktop
      grep -qx 'X-KDE-Shortcuts=Meta+Return' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-terminal-key.desktop
      grep -qx 'X-KDE-Shortcuts=Meta+K' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-keys.desktop
      grep -qx 'X-KDE-Shortcuts=Meta+Space' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-virgil.desktop
      if grep -R 'Ctrl+\.' ${plain.tlonix.packages.keys}/share/kglobalaccel; then exit 1; fi
      python3 ${../keys/check.py} ${../keys/scheme.json} ${pkgs.writeText "resolved-keys.json" (builtins.toJSON plain.tlonix.keys)}
      grep -q "^Exec=${plain.tlonix.packages.sky}/bin/tlonix-sky world next$" ${plain.tlonix.packages.sky}/share/kglobalaccel/${plain.tlonix.packages.sky.pluginId}.desktop
      ${plain.tlonix.packages.sky}/bin/tlonix-sky --help | grep -q 'tlonix-sky look auto|full|calm|still'
      ! ${plain.tlonix.packages.sky}/bin/tlonix-sky world nowhere 2>$TMPDIR/said
      grep -q '"nowhere" is not a World. There are: ' $TMPDIR/said
      for world in ${lib.concatStringsSep " " worldIds}; do grep -q " $world " $TMPDIR/said; done
      ! ${plain.tlonix.packages.sky}/bin/tlonix-sky look fast 2>/dev/null

      grep -q 'name="AutoLocation" type="Bool"><default>false<' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Latitude" type="Double"><default>38.7' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Longitude" type="Double"><default>-9.1' ${xml placed.tlonix.packages.sky}
      grep -q 'name="Weather" type="Bool"><default>false<' ${xml placed.tlonix.packages.sky}
      # The place as it was written, more exact than a tenth, is nowhere in what was built.
      # (The star catalogue has such numbers of its own, so it is compared instead: it is the repository's, byte for byte.)
      if grep -rF --exclude=heavens.js -e 38.72 -e 9.139 ${placed.tlonix.packages.sky} ${placed.tlonix.packages.look}; then exit 1; fi
      cmp ${../pkgs/sky/package/contents/ui/heavens.js} ${placed.tlonix.packages.sky}/share/plasma/wallpapers/com.tlonix.sky/contents/ui/heavens.js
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
  # way when they measure it; and the look, left to the wallpaper, becomes
  # Calm only as a last resort, after two measurements a minute apart, and
  # Still only where there is no graphics card. Three runs of tests/desks.qml, all
  # without a graphics card, as everything here; the first two are told that
  # there is one, so that they measure:
  #   three small desktops started at once: each is measured, never two at the
  #   same moment, none before the shell has had 25 seconds, and every World
  #   moves at the end (drawn small enough, even this is fast enough);
  #   one large desktop: too slow for certain (3840x2400; at 2560x1600 a fast
  #   machine drew some frames in 91 ms, and too slow begins at a tenth of a
  #   second). It rests first, is measured
  #   again a minute later, and only then is its look Calm; the journal lines
  #   carry the numbers;
  #   one desktop left to look for a graphics card itself: it finds none, and
  #   its look is Still from the start, with nothing measured and no frame
  #   drawn that nobody asked for.
  # The result is what the wallpaper wrote: result/small, result/large, result/none.
  desks =
    pkgs.runCommand "tlonix-sky-desks" inSoftware ''
      export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
      mkdir -p $XDG_RUNTIME_DIR $out work
      cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents work/
      cp ${./desks.qml} work/desks.qml
      cd work

      Xvfb :8 -screen 0 3840x2400x24 -nolisten tcp >$TMPDIR/xvfb.log 2>&1 &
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

      # GitHub's machines stand still for a moment now and then. The World rests
      # then, as it should, and that is no fault of it: so look again, twice at
      # most. One that rests every time fails below.
      for _ in 1 2 3; do
        run small garden - 75 3 256 144 0 card
        grep -q 'rests for a minute' $out/small || break
      done
      grep -qx 'DESKS measuring at once, at most: 1' $out/small
      test "$(grep -c '^DESKS end: measured, ' $out/small)" = 3
      ! grep -q 'the look becomes Calm\|rests for a minute\|CALM BY VERDICT\|resting' $out/small
      test "$(grep -c '^Tlonix Sky: the look is Full (chosen here: the World comes as often as it is asked for; garden on ' $out/small)" -ge 3
      test "$(grep -c '^DESKS end: measured, .*look full' $out/small)" = 3
      test "$(grep -c 'Tlonix Sky: the World keeps tier' $out/small)" -ge 3
      test "$(at small 'Tlonix Sky: the World (keeps|is drawn at) tier')" -ge 25
      # Side by side, all of them equally sharp.
      test "$(grep '^DESKS end: ' $out/small | grep -o 'tier [0-9]' | sort -u | wc -l)" = 1
      # And what is kept of a World between two starts, and who may ask for more.
      ${pkgs.nodejs}/bin/node ${./levels.mjs} contents/ui/desks.js

      run large garden - 300 1 3840 2400 0 card
      rested=$(at large 'Tlonix Sky: the World came too slowly; it rests for a minute')
      held=$(at large 'Tlonix Sky: this computer draws the World too slowly to move it; the look becomes Calm')
      echo "rested after $rested s, Calm by verdict after $held s"
      test "$rested" -ge 25
      test $((held - rested)) -ge 60
      grep -Eq 'the look becomes Calm, the World a picture under a sky that goes on \(garden on .*[0-9]+ (ms|a second).*; [0-9]+ s after the wallpaper started\)\. Measured again in 5 minutes' $out/large
      grep -q '^Tlonix Sky: the look is Calm (chosen here: the World came too slowly' $out/large
      grep -q '^DESKS end: .*look calm, CALM BY VERDICT' $out/large

      # Left to look for itself, here, where there is no graphics card: Still at once, nothing measured.
      run none garden - 60 1 640 400
      grep -q 'Tlonix Sky: this computer has no graphics card' $out/none
      grep -q '^Tlonix Sky: the look is Still (chosen here: no graphics card' $out/none
      ! grep -q '^Tlonix Sky: the look is \(Full\|Calm\)' $out/none
      grep -q '^DESKS end: never measured, .*look still, NO GRAPHICS CARD' $out/none
      ! grep -q 'Tlonix Sky: the World \(keeps\|is drawn at\|came\)' $out/none
      frames=$(grep '^DESKS 10 s' $out/none | sed -E 's/.*, ([0-9]+) frames a second.*/\1/')
      test "$frames" -le 1
    '';

  # "Find out why" is on the notice that a program crashed, on no other and
  # not once it is over; pressed, it opens the terminal that explains it, on
  # its own. Without that command there is no such button.
  crash-card =
    let
      crashCardParts = with pkgs.kdePackages; [
        qtbase
        qtsvg
        qtdeclarative
        kirigami
        kdeclarative
        plasma-workspace
        plasma5support
      ];
    in
    pkgs.runCommand "tlonix-crash-card"
      (
        inSoftware
        // {
          QML_IMPORT_PATH = lib.makeSearchPath "lib/qt-6/qml" crashCardParts;
          QT_PLUGIN_PATH = lib.makeSearchPath "lib/qt-6/plugins" crashCardParts;
          QT_QPA_PLATFORM = "offscreen";
        }
      )
      ''
        export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run LC_ALL=C.UTF-8 QT_FORCE_STDERR_LOGGING=1
        mkdir -p $XDG_RUNTIME_DIR bin
        printf '#!/bin/sh\necho "$*" >> %s/ran\n' "$TMPDIR" > bin/systemd-run
        chmod +x bin/systemd-run
        ui=${packages.desktop}/share/plasma/plasmoids/com.tlonix.notices/contents/ui
        see() { timeout 60 qml ${./crash-card.qml} -- $ui 2>&1 | tee -a $out; }
        PATH=$PWD/bin:$PATH see | tee log
        grep -q 'CARD false false false$' log
        cp bin/systemd-run bin/tlonix-why-crash
        PATH=$PWD/bin:$PATH see | tee log
        grep -q 'CARD true false false$' log
        test "$(cat $TMPDIR/ran)" = "--user --collect --quiet tlonix-why-crash"
        if grep -Eq 'did not load|is not a type|ReferenceError|TypeError|Unable to assign|Cannot assign' $out; then exit 1; fi
      '';

  # The way to another World, each of its three ways, drawn without a
  # graphics card (tests/travel.qml): through the rings with the sky kept
  # (the look Full), through the rings onto the whole new frame (Calm), and
  # the plain cross-fade (Still, and reduced motion). For each: the journal
  # line says which way was taken; the steps come in their order and it
  # arrives; and of the small pictures taken every 100 ms on the way, none is
  # darker than the darker of the two Worlds (no black frame, no gap between
  # the old picture and the new). The first of them, taken while the new
  # World is still being made ready, is the old World unchanged. Then the
  # pictures a person would want to see: the emblem with the pointer on it,
  # and the rings at three points of the way. result/*.png, result/log.
  travel =
    pkgs.runCommand "tlonix-sky-travel"
      (
        inSoftware
        // {
          nativeBuildInputs = inSoftware.nativeBuildInputs ++ [ pkgs.imagemagick ];
        }
      )
      ''
        export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
        mkdir -p $XDG_RUNTIME_DIR $out work
        cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents work/
        cp ${./travel.qml} work/travel.qml
        cd work

        Xvfb :9 -screen 0 1280x800x24 -nolisten tcp >$TMPDIR/xvfb.log 2>&1 &
        export DISPLAY=:9
        for _ in $(seq 50); do test -e /tmp/.X11-unix/X9 && break; sleep 0.2; done

        go() {
          timeout 300 qml travel.qml -- out=$out "$@" >log 2>&1 || { cat log $TMPDIR/xvfb.log; exit 1; }
          cat log | tee -a $out/log
          if grep -Eq 'did not load|is not a type|is not installed|ReferenceError|TypeError|Cannot assign|failed to load|does not have a matching property|Unable to assign|took too long' log; then
            echo "the log above names a failure"
            exit 1
          fi
        }
        mean() { magick "$1" -alpha off -colorspace Gray -format '%[fx:int(mean*10000)]' info:; }
        # journey <name> <from> <to> <look> <motion> <the way, as the journal names it> <the steps, in order>
        journey() {
          go name=$1 from=$2 to=$3 look=$4 motion=$5
          grep -q "^Tlonix Sky: from $2 to $3 ($6; on " log
          test "$(grep '^TRAVEL ' log | sed -E 's/^TRAVEL [0-9]+ ([a-z]+).*/\1/' | tr '\n' ' ')" = "$7 "
          # No picture on the way is darker than the darker end.
          a=$(mean $out/$1-000.png); b=$(mean $out/$1-there.png)
          floor=$(( (a < b ? a : b) * 85 / 100 ))
          n=0
          for picture in $out/$1-[0-9][0-9][0-9].png; do
            m=$(mean $picture); n=$((n + 1))
            if [ "$m" -lt "$floor" ]; then echo "$picture is darker ($m) than both Worlds ($a, $b)"; exit 1; fi
          done
          test "$n" -ge 4
          # The first picture after the wish is still the World that was.
          same=$({ magick compare -metric RMSE $out/$1-000.png $out/$1-001.png null: 2>&1 || true; } | sed -E 's/.*\(([0-9.e-]+)\).*/\1/')
          echo "$1: $n pictures on the way, brightness $a to $b (never under $floor), the first differs from before by $same"
          awk -v d="$same" 'BEGIN { exit !(d < 0.03) }'
          echo "$1: $n pictures on the way, none darker than both Worlds" >> $out/log
          rm $out/$1-[0-9][0-9][0-9].png
        }
        journey through lake babel full on 'through the rings' 'wish calling leaving arriving rings settling there'
        journey window garden rotorelief calm on 'through the rings, the whole frame' 'wish calling leaving arriving rings there'
        journey fade playa neurons still on 'a cross-fade' 'wish leaving arriving fading there'
        journey fade-reduced cathedral forking full off 'a cross-fade' 'wish leaving arriving fading there'

        # To look at: the pointer on the emblem, and the rings on the way.
        go name=hover from=lake to=- hover=4
        go name=rings-1 from=lake to=babel look=full hold=0.42
        go name=rings-2 from=lake to=babel look=full hold=0.6
        go name=rings-3 from=garden to=rotorelief look=calm hold=0.66
        for picture in hover rings-1 rings-2 rings-3 through-there window-there fade-there; do test -s $out/$picture.png; done
      '';

  # The sky really draws: the compiled shaders are loaded by Qt and render a
  # day, a night and a snowfall without a graphics card, then every World at
  # dusk, at night, at noon and under cloud (with colour and shape in each), the sky alone, and rain over a World; the settings
  # page loads; and so does what is shown when no place is known. The
  # pictures are the result: result/*.png.
  preview =
    pkgs.runCommand "tlonix-sky-preview"
      (inSoftware // { nativeBuildInputs = inSoftware.nativeBuildInputs ++ [ pkgs.imagemagick ]; })
      ''
        export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
        mkdir -p $XDG_RUNTIME_DIR $out work
        cp -r ${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents work/
        cp ${../pkgs/sky/preview.qml} work/preview.qml
        cp ${./settings-page.qml} work/settings-page.qml
        cp ${./no-place.qml} work/no-place.qml
        cp ${./emblem.qml} work/emblem.qml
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
          timeout 300 qml preview.qml -- "$out/$1.png" "$2" "$3" 1280 800 "$4" "$5" ''${6:-today} >log 2>&1 || { cat log $TMPDIR/xvfb.log; exit 1; }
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
          shot world-$world-dusk  2026-12-18T15:50:00Z clear 51.5 0.0 $world
          shot world-$world-night 2026-12-18T21:30:00Z clear 51.5 0.0 $world
        done
        # And by day, when a World is all surface: at a winter noon and under a summer's cloud. A World
        # that turns grey there, or flat, is not done (until 2026-12-26 eleven of twelve did: every
        # one was looked at by night only). What is under the sky has to have colour and shape.
        for world in ${lib.concatStringsSep " " worldIds}; do
          shot world-$world-noon  2026-12-18T12:30:00Z clear  51.5 0.0 $world
          shot world-$world-cloud 2026-06-21T10:00:00Z clouds 51.5 0.0 $world
        done
        ground() { magick "$out/$1.png" -alpha off -gravity south -crop 100%x55%+0+0 +repage "''${@:2}" info:; }
        for picture in $(cd $out && ls world-*-noon.png world-*-cloud.png | sed 's/\.png$//'); do
          colour=$(ground $picture -colorspace HSL -channel G -separate -format '%[fx:mean*1000]')
          shape=$(ground $picture -colorspace gray -format '%[fx:standard_deviation*1000]')
          echo "$picture: colour $colour, shape $shape" | tee -a $out/by-day.txt
          case $picture in *-cloud) least=38 ;; *) least=30 ;; esac
          awk "BEGIN { exit !($colour >= $least && $shape >= 45) }" || { echo "$picture is grey or flat by day"; exit 1; }
        done
        # The stars stay out: at night, no Moon, under fog and under cloud, something in the sky still shines.
        for weather in mist clouds; do
          shot stars-$weather 2027-01-07T21:30:00Z $weather 51.5 0.0 none
          shine=$(magick "$out/stars-$weather.png" -alpha off -gravity north -crop 100%x45%+0+0 +repage -colorspace gray -format '%[fx:maxima*1000]' info:)
          echo "stars under $weather: $shine" | tee -a $out/by-day.txt
          awk "BEGIN { exit !($shine >= 450) }" || { echo "no star is to be seen under $weather"; exit 1; }
        done
        shot sky-alone  2026-12-18T21:30:00Z clear 51.5 0.0 none
        shot world-rain 2026-12-18T21:30:00Z rain  51.5 0.0 lake

        timeout 120 qml settings-page.qml -- "$out/settings.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/settings.png"
        timeout 120 qml no-place.qml -- "$out/no-place.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/no-place.png"
        # And in another language.
        LANG=de_DE.UTF-8 timeout 120 qml settings-page.qml -- "$out/settings-de.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/settings-de.png"
        if cmp -s "$out/settings.png" "$out/settings-de.png"; then echo "the settings page is English in German"; exit 1; fi
        LANG=de_DE.UTF-8 timeout 120 qml no-place.qml -- "$out/no-place-de.png" >log 2>&1 || { cat log; exit 1; }
        ok "$out/no-place-de.png"
        # The emblem: out of the icons' way, and a door wherever it is drawn.
        timeout 120 qml emblem.qml >$out/emblem.log 2>&1 || { cat $out/emblem.log; exit 1; }
        cp $out/emblem.log log; ok "$out/emblem.log"
        grep -q 'emblem: ok' "$out/emblem.log"
      '';

  # The desktop speaks the person's language: every sentence it says is in
  # words.json in each of them, and words.js chooses and counts rightly.
  words =
    pkgs.runCommand "tlonix-words"
      {
        nativeBuildInputs = [
          pkgs.python3
          pkgs.nodejs
        ];
      }
      ''
        mkdir -p distro
        cp -r ${../pkgs} distro/pkgs
        cp -r ${../keys} distro/keys
        cp -r ${../modules} distro/modules
        cp -r ${../iso} distro/iso
        mkdir distro/worlds && cp ${../worlds/registry.json} distro/worlds/registry.json
        python3 ${./words.py} distro
        node ${./words.mjs} ${../pkgs/desktop/shared/words.js}
        touch $out
      '';

  # What somebody has to read or press stays whole at every size of screen,
  # at the letters Tlonix starts with (10 points) and at letters twice as
  # large; and in German, whose words are long, at 14. Each stand
  # (tests/<name>.qml) draws a real part of the desktop at one size after
  # another and asks tests/fits.js what is wrong with it. The three run side by
  # side. result/<name>-<points>-<language>/: a few pictures, those of every fault, the log.
  any-screen =
    pkgs.runCommand "tlonix-any-screen"
      (
        inSoftware
        // {
          # The faces the desktop is set in, and no others.
          FONTCONFIG_FILE = pkgs.makeFontsConf {
            fontDirectories = [
              pkgs.inter
              pkgs.cormorant
            ];
          };
          # Words and boxes only: Qt's own painter is enough, and quicker.
          QT_QUICK_BACKEND = "software";
          # So that Qt takes the letters' size from kdeglobals, as in Plasma.
          XDG_CURRENT_DESKTOP = "KDE";
          KDE_SESSION_VERSION = "6";
          nativeBuildInputs = inSoftware.nativeBuildInputs ++ [ pkgs.python3 ];
          buildInputs = inSoftware.buildInputs ++ [
            pkgs.kdePackages.kcoreaddons
            pkgs.kdePackages.kdeclarative
            pkgs.kdePackages.libplasma
            pkgs.kdePackages.plasma5support # a crash's notice starts what looks into it
            pkgs.kdePackages.plasma-workspace # the notices' and the players' models, the clock's time zones
          ];
          desktop = ../pkgs/desktop;
          apps = ../../guide/apps.json;
          zones = "${packages.sky}/share/plasma/wallpapers/${packages.sky.pluginId}/contents/ui/zones.js";
          tests = ./.;
        }
      )
      ''
        export HOME=$TMPDIR XDG_RUNTIME_DIR=$TMPDIR/run
        mkdir -p $XDG_RUNTIME_DIR $out

        Xvfb :11 -screen 0 3840x2160x24 -nolisten tcp >$TMPDIR/xvfb.log 2>&1 &
        export DISPLAY=:11
        for _ in $(seq 50); do test -e /tmp/.X11-unix/X11 && break; sleep 0.2; done

        for points in 10 14 20; do
          mkdir config-$points
          printf '[General]\nfont=Inter,%s,-1,5,400,0,0,0,0,0,0,0,0,0,0,1\n' $points > config-$points/kdeglobals
        done
        # round <name> <points> <language>
        round() {
          pictures=$out/$1-$2-''${3%%_*}
          mkdir -p $pictures
          # Its own, for each: the locked screen reads its numbers from there, and the rounds run at once.
          notes=$XDG_RUNTIME_DIR/$(basename $pictures)
          mkdir -m 700 $notes
          (cd work-$1 && LANG=$3 XDG_RUNTIME_DIR=$notes XDG_CONFIG_HOME=$NIX_BUILD_TOP/config-$2 timeout 900 qml $1.qml -- $pictures) >$pictures/log 2>&1 \
            || { cat $pictures/log $TMPDIR/xvfb.log; echo "$1 does not fit at $2 points (above)"; return 1; }
          cat $pictures/log
          grep -Eq "^$1: [1-9][0-9]* (screens|rounds), 0 faults" $pictures/log || return 1
          if grep -Eq 'is not a type|is not installed|ReferenceError|TypeError|Cannot assign|Unable to assign' $pictures/log; then return 1; fi
        }
        # stand <name> <the files it draws...>      (more="<points> <language>": one round more)
        stand() {
          name=$1; shift
          mkdir work-$name
          cp -r "$@" $tests/$name.qml $tests/fits.js work-$name/
          chmod -R u+w work-$name
          # (A widget's own main.qml wants the panel around it; the stand draws what opens.)
          if [ $name != login ]; then rm -f work-$name/main.qml; fi
          if [ $name = launcher ]; then python3 $desktop/plasmoids/make-shop.py $apps work-$name/shop.js; fi
          # The sky has its own checks; here a plain evening is behind it.
          echo 'import QtQuick; Rectangle { color: "#1b2433" }' > work-$name/Background.qml
          # The clock keeps what all clocks share in a folder of its own; and the place is the time zone's city.
          if [ $name = clock-panel ]; then
            cp $zones work-$name/zones.js
            sed -i 's/@given@/false/; s/@latitude@/0/; s/@longitude@/0/' work-$name/shared/Shared.qml
            python3 $desktop/shared/words.py qml work-$name/shared
          fi
          if [ $name = lockscreen ]; then
            substituteInPlace work-$name/Playing.qml --replace-fail 'Mpris.Mpris2Model { id: players }' \
              'QtObject { id: players; property var currentPlayer: ({ playbackStatus: Mpris.PlaybackStatus.Playing, track: "A piece of music with a name that goes on and on", artist: "An orchestra, a choir and a conductor" }) }'
            substituteInPlace work-$name/Battery.qml --replace-fail 'Power.BatteryControlModel { id: power }' \
              'QtObject { id: power; property bool hasInternalBatteries: true; property bool pluggedIn: true; property int percent: 82 }'
          fi
          python3 $desktop/shared/words.py qml work-$name
          rounds=
          for how in "10 en_US.UTF-8" "20 en_US.UTF-8" "14 de_DE.UTF-8" ''${more:+"$more"}; do
            round $name $how & rounds="$rounds $!"
          done
          for one in $rounds; do wait $one || exit 1; done
          # Larger letters did arrive: no picture is the same at both sizes.
          for picture in $out/$name-10-en/*.png; do
            if cmp -s $picture $out/$name-20-en/$(basename $picture); then echo "$picture is the same at 20 points"; exit 1; fi
          done
        }
        stand login $desktop/login/Main.qml $desktop/shared/*.qml
        # (Something plays there, and it is a laptop.)
        stand lockscreen $desktop/lockscreen/*.qml $desktop/shared/*.qml
        for widget in launcher notices playing; do
          stand $widget $desktop/plasmoids/com.tlonix.$widget/contents/ui/* $desktop/shared/{Brand,Moon,Quiet}.qml
        done
        # In Spanish the row for a new alarm takes two lines at the smallest letters already.
        more="10 es_ES.UTF-8" stand clock-panel $desktop/plasmoids/com.tlonix.clock/contents/ui/* $desktop/shared/{Brand,Helpers}.qml
      '';

  # No package of ours installs into a folder that belongs to another
  # package. Plasma's packages (its shell, a look-and-feel, a wallpaper) are
  # folders; when two Nix packages install into one, NixOS puts the folder
  # together out of links, and Plasma refuses to load a file that a link
  # leads out of the folder. A script of ours in Plasma's shell package did
  # that to the lock screen. So: nothing inside Plasma's own shell folder,
  # and every package of that kind we install carries our own name (the
  # shell with Tlonix's locked screen is com.tlonix.shell).
  own-folders =
    pkgs.runCommand "tlonix-own-folders"
      {
        ours = [
          packages.sky
          packages.look
          packages.desktop
          packages.guide
          packages.install-sky
        ]
        ++ lib.optional (packages ? installer) packages.installer;
      }
      ''
        echo "Folders of Plasma's kind that Tlonix's packages install:" > $out
        for package in $ours; do
          # A shell of our own is a folder of its own; a file put into
          # Plasma's shell is what broke the lock screen.
          if [ -e $package/share/plasma/shells/org.kde.plasma.desktop ]; then
            echo "$package installs into Plasma's shell: $(find $package/share/plasma/shells/org.kde.plasma.desktop -type f | head -3)"
            exit 1
          fi
          if [ -n "$(find $package/share/plasma/shells -type l 2>/dev/null)" ]; then
            echo "$package has links in its shell, which Plasma refuses to follow"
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

  # The keys have one definition, no two actions share a key, and no Tlonix
  # key lands on a Plasma default unless the scheme names that override.
  keys =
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
      rebound = eval { tlonix.keys.terminal = "Meta+Shift+T"; };
      unbound = eval { tlonix.keys.music = null; };
      ghostty = eval { tlonix.terminal = "ghostty"; };
      german = eval { i18n.defaultLocale = "de_DE.UTF-8"; };
    in
    assert rebound.tlonix.keys.terminal == "Meta+Shift+T";
    assert unbound.tlonix.keys.music == null;
    assert plain.tlonix.desktop.settings.kwinrc.Desktops.Number == 4;
    # Virgil's window is always dark, so its title bar is; without Virgil there is no rule.
    assert
      let
        rules = plain.tlonix.desktop.settings.kwinrulesrc;
      in
      rules.${rules.General.rules}.wmclass == "tlonix-guide" && rules.${rules.General.rules}.decocolor == "TlonixNight";
    assert !((eval { tlonix.guide.enable = false; }).tlonix.desktop.settings.kwinrulesrc or { } ? tlonix-virgil);
    # The same screenshot program in every language, or an installation without
    # the internet would have to build it; only what it reads first differs.
    assert german.tlonix.packages.screenshots == plain.tlonix.packages.screenshots;
    assert german.tlonix.desktop.settings.spectaclerc.General.ocrLanguages == "deu,eng";
    # Tiles are there and off; one line starts with them.
    assert !plain.tlonix.desktop.settings.kwinrc.Plugins.krohnkiteEnabled;
    assert (eval { tlonix.tiles.enable = true; }).tlonix.desktop.settings.kwinrc.Plugins.krohnkiteEnabled;
    pkgs.runCommand "tlonix-keys-check" { nativeBuildInputs = [ pkgs.python3 ]; } ''
      python3 ${../keys/check.py} ${../keys/scheme.json} ${pkgs.writeText "resolved.json" (builtins.toJSON plain.tlonix.keys)}
      grep -qx 'X-KDE-Shortcuts=Meta+Return' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-terminal-key.desktop
      grep -qx 'X-KDE-Shortcuts=Meta+Shift+T' ${rebound.tlonix.packages.keys}/share/kglobalaccel/tlonix-terminal-key.desktop
      test ! -e ${unbound.tlonix.packages.keys}/share/kglobalaccel/tlonix-music-key.desktop
      # Held to talk: only Virgil's KWin script hears the key let go, so no desktop file may take it.
      if grep -R 'Meta+Alt+Space' ${plain.tlonix.packages.keys}/share/kglobalaccel; then exit 1; fi
      # A key the person changed, or took away, is shown as it is.
      mkdir -p rc && printf '[kwin]\nOverview=Meta+O,Meta+W,x\nShow Desktop=none,Meta+D,x\nTlonix Guide (Speak)=Meta+J,none,x\n\n[services][tlonix-terminal-key.desktop]\n_launch=Meta+Y\\tMeta+Z\n' > rc/kglobalshortcutsrc
      XDG_CONFIG_HOME=$PWD/rc ${plain.tlonix.packages.keys}/bin/tlonix-keys list > list
      grep -q '^Meta+O .*Overview' list
      grep -q '^Meta+J .*Speak' list
      grep -q '^Meta+Y .*Terminal' list
      if grep '^Meta+D ' list; then exit 1; fi
      # In the person's language, on the sheet and in the menu.
      sheet() { env "$@" XDG_CONFIG_HOME=$PWD/rc ${plain.tlonix.packages.keys}/bin/tlonix-keys list > said; }
      sheet LANG=de_DE.UTF-8
      grep -q '^Meta+Shift+F .*Dateien' said
      grep -q '^Meta+O .*Übersicht über alle Fenster' said
      sheet LANGUAGE=ja:pt_BR:en LANG=de_DE.UTF-8
      grep -q '^Meta+Shift+F .*Arquivos' said
      sheet LANGUAGE=en_GB:de LANG=de_DE.UTF-8
      grep -q '^Meta+Shift+F .*Files' said
      # And as a window, where the keys are not cut short.
      for language in en_US de_DE; do
        LANG=$language.UTF-8 HOME=$PWD XDG_CONFIG_HOME=$PWD/rc QT_QPA_PLATFORM=offscreen \
          FONTCONFIG_FILE=${pkgs.makeFontsConf { fontDirectories = [ pkgs.inter ]; }} \
          ${pkgs.python3.withPackages (ps: [ ps.pyqt6 ])}/bin/python3 -B ${./keys-sheet.py} ${plain.tlonix.packages.keys}/libexec/tlonix-keys.py
      done
      grep -qx 'Name\[de\]=Tasten' ${plain.tlonix.packages.keys}/share/applications/tlonix-keys.desktop
      grep -qx 'Name\[pt_BR\]=Navegador' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-browser-key.desktop
      # The login speaks before anybody has: it has the system's language from
      # the services' environment and from the one that PAM gives a session.
      grep -qx 'LANG=de_DE.UTF-8' ${german.environment.etc."locale.conf".source}
      grep -q '^LANG .*de_DE.UTF-8' ${german.environment.etc."pam/environment".source}
      grep -q 'pam_env.so.*/etc/pam/environment' ${pkgs.writeText "greeter" german.security.pam.services.sddm-greeter.text}
      grep -q 'Meta+K' ${plain.tlonix.packages.keys}/share/tlonix/KEYS.md
      grep -q 'data-tlonix-key="settings"' ${plain.tlonix.packages.keys}/share/tlonix/keys-rows.html
      grep -q 'Ctrl+. is not a global shortcut' ${plain.tlonix.packages.keys}/share/tlonix/KEYS.md
      grep -qx 'X-KDE-Shortcuts=Meta+Alt+T' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-tiles.desktop
      # The terminal over everything is kitty's: with another terminal its key is free.
      grep -qx 'X-KDE-Shortcuts=Meta+Ctrl+Return' ${plain.tlonix.packages.keys}/share/kglobalaccel/tlonix-drop-down-key.desktop
      test ! -e ${ghostty.tlonix.packages.keys}/share/kglobalaccel/tlonix-drop-down-key.desktop
      # The keys that KWin's own script holds are written into it.
      windows=share/kwin/scripts/tlonix-windows/contents/code/main.js
      grep -q '"Meta+Ctrl+1…4"' ${plain.tlonix.packages.keys}/$windows
      grep -q '"Meta+Alt+O"' ${plain.tlonix.packages.keys}/$windows
      if grep -q '@@' ${plain.tlonix.packages.keys}/$windows; then exit 1; fi
      # The settings' key is not the screenshot program's second one.
      grep -qx 'X-KDE-Shortcuts=Print' ${plain.tlonix.packages.screenshots}/share/kglobalaccel/org.kde.spectacle.desktop
      cmp ${plain.tlonix.packages.keys}/share/tlonix/KEYS.md ${../keys/KEYS.md}
      # The manual, in each language, names every key as the list has it.
      python3 ${../keys/manual.py} ${../keys/scheme.json} \
        ${../../site/manual.html} ${../../site/de/manual.html} ${../../site/es/manual.html} \
        ${../../site/fr/manual.html} ${../../site/pt-BR/manual.html}
      grep -q 'tlonix.keys' ${../../distro/README.md}
      touch $out
    '';
}
// lib.optionalAttrs (system == "x86_64-linux") {
  # `desktop-hand.run` and `desktop-look.run` go through every part and keep the
  # pictures, also of what went wrong; these are the judgements on them.
}
// lib.optionalAttrs (system == "x86_64-linux") (
  lib.genAttrs' [ "hand" "look" ] (
    part:
    let
      run = pkgs.testers.runNixOSTest (import ./desktop.nix { inherit module packages part; });
    in
    lib.nameValuePair "desktop-${part}" (
      pkgs.runCommand "tlonix-desktop-${part}-judged" { passthru = { inherit run; }; } ''
        if [ -s ${run}/failed.txt ]; then
          echo "These parts of the desktop test failed:"
          cat ${run}/failed.txt
          exit 1
        fi
        ln -s ${run} $out
      ''
    )
  )
)
// lib.optionalAttrs (system == "x86_64-linux") {
  printing = pkgs.testers.runNixOSTest (import ./printing.nix { inherit module; });
  # The `tlonix` command: it is installed with Tlonix and knows where the
  # machine's flake is; every level answers --help; status, generations, the
  # Worlds and Virgil say what the machine has; update and rollback print
  # what they will run and do nothing unless confirmed or given --yes; doctor
  # fails when the flake is missing. Run against a made-up machine with
  # stand-ins for nixos-rebuild, nix, sudo, tlonix-sky and tlonix-guide.
  cli =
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
      moved = eval {
        tlonix.updates.flake = "/home/alice/nixos-config";
        tlonix.updates.configuration = "mine";
      };
      hasCli = c: lib.any (p: (p.name or "") == "tlonix") c.environment.systemPackages;
    in
    assert hasCli plain;
    # A timer that comes with the desktop stands outside timers.target.
    assert lib.all (t: t.unitConfig.DefaultDependencies or true == false) (
      lib.attrValues (
        lib.filterAttrs (
          n: t: lib.hasPrefix "tlonix" n && lib.elem "graphical-session.target" t.wantedBy
        ) plain.systemd.user.timers
      )
    );
    assert lib.hasPrefix "flake=/etc/nixos\nconfiguration=tlonix\nweb_window=/nix/store/" plain.environment.etc."tlonix/cli.conf".text;
    assert lib.hasInfix "Tlonix/0.1" plain.environment.etc."firefox/policies/policies.json".text;
    assert lib.hasInfix "Mozilla/5.0" plain.environment.etc."firefox/policies/policies.json".text;
    assert lib.hasPrefix "flake=/home/alice/nixos-config\nconfiguration=mine\n" moved.environment.etc."tlonix/cli.conf".text;
    pkgs.runCommand "tlonix-cli-check"
      {
        nativeBuildInputs = [
          pkgs.util-linux
          pkgs.jq
          pkgs.python3
          packages.sky
        ];
        cli = packages.cli;
        conf = pkgs.writeText "cli.conf" plain.environment.etc."tlonix/cli.conf".text;
      }
      ''
        export HOME=$TMPDIR
        bash ${./cli.sh} | tee $out
      '';

  # The updater, run for real in every way it can end: waiting, a build that
  # fails, a full start menu, switched off in the middle, a version that does
  # not start; and which earlier systems stay (tests/updates.sh).
  updater =
    let
      machine =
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
      plain = machine { };
      efi = machine { boot.loader.systemd-boot.enable = true; };
      counting = c: c.boot.loader.systemd-boot.bootCounting.enable;
    in
    # A version that does not start is given up where the start menu can
    # count, and where the login that says "it started" is one we know.
    assert counting efi;
    assert efi.systemd.services.tlonix-started.requiredBy == [ "boot-complete.target" ];
    assert lib.hasSuffix "tlonix-fell-back /boot/loader/entries" efi.systemd.services.tlonix-fell-back.serviceConfig.ExecStart;
    assert !(counting plain) && !(plain.systemd.services ? tlonix-started);
    assert
      !(counting (machine {
        boot.loader.systemd-boot.enable = true;
        services.displayManager.sddm.enable = false;
      }));
    # Swept once a week, by NixOS's own service, after ours said what stays.
    assert plain.nix.gc.automatic && plain.nix.gc.options == "";
    assert lib.hasSuffix "/bin/tlonix-tidy" plain.systemd.services.nix-gc.preStart;
    assert plain.systemd.user.timers ? tlonix-update-notice;
    pkgs.runCommand "tlonix-updater-check"
      {
        nativeBuildInputs = [
          pkgs.getent
          pkgs.gitMinimal
          pkgs.jq
          pkgs.nix
          pkgs.util-linux
        ];
        updater = pkgs.writeText "tlonix-update" efi.systemd.services.tlonix-update.script;
        programs = pkgs.callPackage ../pkgs/updates { };
      }
      ''
        bash ${./updates.sh} | tee $out
      '';

  # From an idea to a running project: `tlonix new`, `env`, `git`, the coding
  # helper a person chose, and Tab (projects.sh). What `env` writes is read by
  # the real Nix; every package it names exists here and is free software;
  # every coding helper on Virgil's list is started by its real name.
  projects =
    let
      free = import nixpkgs { inherit system; };
      all = import nixpkgs {
        inherit system;
        config.allowUnfree = true;
      };
      kinds = (lib.importJSON ../pkgs/cli/kinds.json).kinds;
      # Beside the kinds: what is added for a lock file or a build file (env.sh).
      named = lib.unique (
        lib.concatMap (k: k.packages) (lib.attrValues kinds)
        ++ [
          "yarn"
          "rustup"
          "meson"
          "ninja"
          "gradle"
        ]
      );
      helpers = lib.filter (a: lib.elem "coding helper" (a.need or [ ])) (lib.importJSON ../../guide/apps.json).apps;
    in
    assert lib.all (
      name:
      (builtins.tryEval (lib.getAttrFromPath (lib.splitString "." name) free).drvPath).success
      || throw "kinds.json: ${name} is not here, or not free"
    ) named;
    assert lib.all (
      app:
      app.command == all.${app.attr}.meta.mainProgram
      || throw "apps.json: ${app.name}'s command is not what its package says"
    ) helpers;
    pkgs.runCommand "tlonix-projects-check"
      {
        nativeBuildInputs = [
          pkgs.util-linux
          pkgs.bashInteractive
          pkgs.direnv
          pkgs.git
          pkgs.nix
          pkgs.openssh
          packages.cli
        ];
        cli = packages.cli;
        inherit nixpkgs system;
        lock = ../../flake.lock;
      }
      ''
        export HOME=$TMPDIR
        bash ${./projects.sh} | tee $out
      '';

  # Every app Virgil offers can be had: its package is in this NixOS, is not
  # broken, runs on this kind of computer, and is as free as the shop says.
  # And one that needs more than its package gets it, says so in the sentence
  # a person says yes to, and brings nothing else (modules/app-needs.nix).
  apps =
    let
      all = import nixpkgs {
        inherit system;
        # (Broken and unsafe ones are looked at here, not refused by Nix.)
        config = {
          allowUnfree = true;
          allowBroken = true;
          allowInsecurePredicate = _: true;
        };
      };
      shop = lib.filter (a: a ? attr) (lib.importJSON ../../guide/apps.json).apps;
      sold = app: lib.attrByPath (lib.splitString "." app.attr) null all;
      wrong =
        app:
        let
          p = sold app;
        in
        if p == null then
          "NixOS has no package of that name"
        else if p.meta.broken or false then
          "its package is broken"
        else if p.meta.insecure or false then
          "its package has known holes"
        else if !(lib.meta.availableOn { inherit system; } p) then
          "its package does not run on ${system}"
        else if app.openSource != !(p.meta.unfree or false) then
          "its licence is not what the shop says"
        else
          null;

      machine =
        settings:
        (import "${nixpkgs}/nixos/lib/eval-config.nix" {
          inherit system;
          modules = [
            module
            {
              tlonix.enable = true;
              tlonix.guide.systemSettings = settings;
              system.stateVersion = "26.11";
              time.timeZone = "Europe/Lisbon";
              fileSystems."/" = {
                device = "/dev/disk/by-label/nixos";
                fsType = "ext4";
              };
              boot.loader.systemd-boot.enable = true;
            }
          ];
        }).config;
      plain = machine null;
      needs = plain.tlonix.apps.needs;
      # (Files of the repository: one written while Nix reads is not there yet.)
      every = machine ./fixtures/tlonix-every-need.json;
      one = machine ./fixtures/tlonix-one-need.json;
      asked = lib.importJSON ./fixtures/tlonix-every-need.json;
      has = c: name: lib.filter (p: lib.getName p == name) c.environment.systemPackages;
      ports = c: lib.naturalSort (map toString (c.networking.firewall.allowedTCPPorts ++ c.networking.firewall.allowedUDPPorts));
      camera = lib.elem "v4l2loopback";
      television = lib.elem "dvb_usb_rtl28xxu";
    in
    assert lib.all (app: wrong app == null || throw "apps.json: ${app.name}: ${wrong app}") shop;
    assert lib.allUnique (map (a: a.attr) shop);
    assert lib.all (
      name:
      lib.any (a: a.attr == name && lib.hasInfix needs.${name}.says a.summary) shop
      || throw "app-needs.nix: the shop's sentence for ${name} does not say \"${needs.${name}.says}\""
    ) (lib.attrNames needs);
    # "Every one" is every one, with the names of what is not open source.
    assert lib.naturalSort asked.packages == lib.naturalSort (lib.attrNames needs) || throw "fixtures/tlonix-every-need.json: the table has ${toString (lib.attrNames needs)}";
    assert lib.naturalSort asked.unfree == lib.naturalSort (lib.concatMap (a: lib.optionals (needs ? ${a.attr}) (a.closed or [ ])) shop);
    # Nobody asked: nothing of it is there.
    assert !(camera plain.boot.kernelModules) && !(television plain.boot.blacklistedKernelModules);
    assert !plain.services.tailscale.enable && !plain.virtualisation.libvirtd.enable && !plain.programs.steam.enable;
    assert !plain.tlonix.containers.enable && !plain.tlonix.boards.enable;
    assert ports plain == [ ];
    # All of them at once are a whole system, each with what it needs.
    assert lib.isString (builtins.unsafeDiscardStringContext every.system.build.toplevel.drvPath);
    assert lib.all (name: lib.elem name [ "docker" "podman" ] || lib.any (p: lib.hasInfix (lib.getName (sold { attr = name; })) (lib.getName p)) every.environment.systemPackages || throw "${name} itself is not installed") (lib.attrNames needs);
    assert camera every.boot.kernelModules && every.boot.extraModulePackages != [ ];
    # (The bare OBS would find neither the camera nor a plugin.)
    assert map (p: p.outPath) (lib.filter (p: lib.hasInfix "obs-studio" (lib.getName p)) every.environment.systemPackages) == [ every.programs.obs-studio.finalPackage.outPath ];
    assert every.programs.steam.enable && every.hardware.steam-hardware.enable && every.hardware.graphics.enable32Bit;
    assert every.services.tailscale.enable && every.services.tailscale.disableUpstreamLogging;
    assert every.virtualisation.libvirtd.enable && every.tlonix.containers.enable && every.tlonix.boards.enable;
    assert every.environment.sessionVariables.PLATFORMIO_SETTING_ENABLE_TELEMETRY == "no";
    assert every.systemd.user.services.syncthing.wantedBy == [ "graphical-session.target" ];
    assert lib.any (p: lib.getName p == "libsigrok") every.services.udev.packages;
    # The ports the sentences name, and no other; nobody is put into a group.
    assert ports every == [ "21027" "22000" "22000" "53317" "53317" ] || throw "open: ${toString (ports every)}";
    assert lib.all (g: g.members == [ ]) (map (n: every.users.groups.${n}) [ "podman" "plugdev" "libvirtd" ]);
    # JACK for Ardour, and for nothing that did not ask.
    assert every.security.rtkit.enable && !every.services.pipewire.jack.enable;
    assert !(every.environment.sessionVariables ? LD_LIBRARY_PATH);
    # One alone brings its own need and no other's.
    assert television one.boot.blacklistedKernelModules && !(camera one.boot.kernelModules) && ports one == [ ];
    assert !one.tlonix.containers.enable && !one.services.tailscale.enable;
    pkgs.runCommand "tlonix-apps-check" { ardour = lib.head (has every "ardour-with-jack"); } ''
      grep -h '^Exec=' $ardour/share/applications/*.desktop | tee exec
      grep -qE '^Exec=env PIPEWIRE_LATENCY=256/48000 /nix/store/[^ ]*/bin/pw-jack ardour[0-9]+$' exec
      test -x "$(grep -oE '/nix/store/[^ ]*/pw-jack' exec | head -1)"
      echo "${toString (lib.length shop)} apps, ${toString (lib.length (lib.attrNames needs))} of them with needs of their own" > $out
    '';

  # A person's files, as the disaster: a second, empty computer with only the
  # drive and the phrase; and everything that goes wrong before (backup.py).
  backup =
    let
      c =
        (pkgs.nixos {
          imports = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
          ];
        }).config;
      timer = c.systemd.user.timers.tlonix-backup;
      service = c.systemd.user.services.tlonix-backup;
    in
    # Nothing of it starts before a person has set it up.
    assert timer.unitConfig.ConditionPathExists == "%E/tlonix/backup.json";
    assert service.unitConfig.ConditionPathExists == "%E/tlonix/backup.json" && service.wantedBy == [ ];
    assert lib.hasSuffix "/bin/tlonix backup --by-itself" service.serviceConfig.ExecStart;
    pkgs.runCommand "tlonix-backup-check"
      {
        nativeBuildInputs = [
          pkgs.python3
          pkgs.util-linux
        ];
        CLI = packages.cli;
        RESTIC = pkgs.restic;
      }
      ''
        # (Its words: 2048, all different, none like another in its first four letters.)
        words=${../pkgs/cli/words.txt}
        test "$(sort -u $words | wc -l)" = 2048
        test "$(cut -c1-4 $words | sort -u | wc -l)" = 2048
        test "$(sha256sum < $words | cut -c1-16)" = 2f5eed53a4727b4b
        python3 -B ${./backup.py} 2>&1 | tee $out
      '';

  # Coding agents: the text they are told (made from this very system, and
  # placed where each really looks), `tlonix mcp` spoken to by a scripted
  # client, `tlonix ask` and `explain` against a stand-in for Virgil, and a
  # folder put back as it was (tests/agents.py).
  agents =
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
        }).config.environment.etc;
      plain = eval { };
      without = eval { tlonix.agents.instructions = false; };
      own = eval { environment.etc."claude-code/CLAUDE.md".text = "mine"; };
      told = eval { tlonix.updates.flake = "/home/alice/nixos-config"; };
      places = [
        "claude-code/CLAUDE.md"
        "codex/skills/tlonix"
        "opencode/opencode.json"
      ];
    in
    assert lib.all (p: plain ? ${p}) places;
    assert !(lib.any (p: without ? ${p}) places);
    assert without ? "tlonix/AGENTS.md";
    assert own."claude-code/CLAUDE.md".text == "mine";
    # (This one would take every other MCP server away from the person.)
    assert !(plain ? "claude-code/managed-mcp.json");
    assert
      (builtins.fromJSON plain."opencode/opencode.json".text).instructions == [ "/etc/tlonix/AGENTS.md" ];
    pkgs.runCommand "tlonix-agents-check"
      {
        nativeBuildInputs = [
          pkgs.python3
          pkgs.git
          pkgs.util-linux
        ];
        CLI = packages.cli;
        GUIDE = ../../guide/server;
        ABOUT = dirOf plain."tlonix/AGENTS.md".source;
        AGENTS = pkgs.callPackage ../pkgs/agents { };
      }
      ''
        export HOME=$TMPDIR
        cmp ${plain."claude-code/CLAUDE.md".source} $ABOUT/AGENTS.md
        test -s ${plain."codex/skills/tlonix".source}/SKILL.md
        grep -q '`/etc/nixos/flake.nix`' $ABOUT/AGENTS.md
        grep -q '`/home/alice/nixos-config/flake.nix`' ${told."tlonix/AGENTS.md".source}
        grep -q '^- `tlonix.agents.instructions` ' $ABOUT/options.md
        python3 -B ${./agents.py} 2>&1 | tee $out
      '';

  # This computer on a person's account, and their setup in a file: against a
  # stand-in for the website, Virgil, Plasma's keys and Nix (tests/account.py).
  # The hourly report is a person's own service, and starts nothing before
  # they linked the computer.
  account =
    let
      units =
        (pkgs.nixos {
          imports = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
          ];
        }).config.systemd;
      says = units.user.services.tlonix-account-report;
    in
    assert says.unitConfig.ConditionPathExists == "%S/tlonix/account.json";
    assert units.user.timers.tlonix-account-report.timerConfig.OnCalendar == "hourly";
    assert !(units.services ? tlonix-account-report);
    pkgs.runCommand "tlonix-account-check"
      {
        nativeBuildInputs = [
          pkgs.python3
          pkgs.git
        ];
        CLI = packages.cli;
        GUIDE = ../../guide/server;
        CATALOGUE = ../../guide/catalogue.json;
        SETUPS = ../pkgs/agents/tlonix_agents/setups.py;
        ABOUT = "/none";
      }
      ''
        export HOME=$TMPDIR
        cp ${./agents.py} agents.py
        cp ${./account.py} account.py
        python3 -B account.py 2>&1 | tee $out
      '';

  # The desktop apps Tlonix carries: only what their makers signed is taken.
  debs =
    pkgs.runCommand "tlonix-debs-check"
      {
        nativeBuildInputs = [
          pkgs.gnupg
          pkgs.jq
        ];
        debs = ../pkgs/debs;
      }
      ''
        bash ${./debs.sh} | tee $out
      '';

  # Any website as an app (`tlonix web`), against a small site of the test's own.
  webs = pkgs.runCommand "tlonix-webs-check" { CLI = packages.cli; } ''
    ${lib.getExe pkgs.python3} -B ${./webs.py} 2>&1 | tee $out
  '';

  # Tlonix in the terminal (distro/pkgs/shell), in a real interactive bash.
  shell =
    let
      eval =
        extra:
        (nixpkgs.lib.nixosSystem {
          inherit system;
          modules = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
            extra
          ];
        }).config;
      plain = eval { };
      without = eval { tlonix.shell.comfort = false; };
      commands = lib.importJSON ../pkgs/shell/commands.json;
      settings = pkgs.writeText "config.kdl" plain.environment.etc."zellij/config.kdl".text;
    in
    assert plain.tlonix.shell.comfort;
    assert lib.hasInfix "share/tlonix/shell.bash" plain.programs.bash.interactiveShellInit;
    assert plain.programs.direnv.enable;
    assert !without.programs.direnv.enable;
    assert !(lib.hasInfix "tlonix/shell.bash" without.programs.bash.interactiveShellInit);
    # Every command it answers for is in a package that exists, and exactly
    # the closed ones are marked so (nix shell would refuse those).
    assert lib.all (
      name: (pkgs.${name}.meta.unfree or false) == lib.elem name commands.closed
    ) (lib.attrValues commands.commands);
    pkgs.runCommand "tlonix-shell-check"
      {
        nativeBuildInputs = [
          pkgs.util-linux
          pkgs.bashInteractive
          pkgs.git
        ];
        shell = packages.shell;
        zellij = pkgs.callPackage ../pkgs/zellij { inherit settings; };
        plain = pkgs.zellij;
        inherit settings;
      }
      ''
        bash ${./shell.sh} | tee $out
        bash ${./zellij.sh} | tee -a $out
      '';

  # This computer on a Loki account: off, there is none of it; on, the agent is
  # the person's own service, starts only once they signed in, and the
  # configuration holds no key. Then sign-in and the real agent, against a
  # stand-in for Loki (loki.mjs).
  loki =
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
      hasCli = c: lib.any (p: (p.name or "") == "tlonix-loki") c.environment.systemPackages;
      off = eval { };
      on = eval { tlonix.loki.enable = true; };
      url = "http://127.0.0.1:8799";
      other = eval {
        tlonix.loki.enable = true;
        tlonix.loki.url = url;
      };
      unit = on.systemd.user.services.loki-agent;
      helperOff = on;
    in
    assert !(off.systemd.user.services ? loki-agent) && !hasCli off;
    assert hasCli on;
    assert !(on.systemd.services ? loki-agent);
    assert unit.wantedBy == [ "default.target" ];
    assert unit.unitConfig.ConditionPathExists == "%h/.config/loki/fleet-runner-token";
    assert unit.serviceConfig.Restart == "on-failure";
    assert unit.environment.LOKI_RUNNER_AS == "server";
    assert unit.environment.LOKI_WEB_URL == "https://loki.orangecat.ch";
    # It never tidies the folder a person works in (see loki.nix).
    assert !(unit.environment ? LOKI_BOX_PREPARE);
    assert other.systemd.user.services.loki-agent.environment.LOKI_WEB_URL == url;
    # The screen helper is a user unit only when the one switch is on, and
    # it is never a second agent. Loki Desktop's Nix package is x86_64 only.
    assert !(helperOff.systemd.user.services ? loki-screen-helper);
    assert
      !pkgs.stdenv.hostPlatform.isx86_64
      || (
        let
          helperOn = eval {
            tlonix.loki.enable = true;
            tlonix.loki.screenHelper = true;
          };
          helperUnit = helperOn.systemd.user.services.loki-screen-helper;
        in
        helperUnit.wantedBy == [ "graphical-session.target" ]
        && helperUnit.partOf == [ "graphical-session.target" ]
        && lib.hasInfix "--screen-helper" helperUnit.serviceConfig.ExecStart
        && !(lib.hasInfix "safety-start" helperUnit.serviceConfig.ExecStart)
        && helperUnit.environment.LOKI_WEB_URL == "https://loki.orangecat.ch"
        && helperOn.systemd.user.services.loki-agent.serviceConfig.ExecStart == unit.serviceConfig.ExecStart
      );
    assert lib.hasInfix "Tlonix/0.1" on.environment.etc."firefox/policies/policies.json".text;
    assert lib.hasInfix "Firefox/" on.environment.etc."firefox/policies/policies.json".text;
    pkgs.runCommand "tlonix-loki-check"
      {
        nativeBuildInputs = [
          pkgs.nodejs
          pkgs.git
          pkgs.procps
        ];
        agent = lib.getExe packages.loki-agent;
        shell = pkgs.runtimeShell;
        cli = lib.getExe (pkgs.callPackage ../pkgs/loki/cli.nix { inherit url; });
      }
      ''
        node ${./loki.mjs} | tee $out
        # The files the agent reads stay in the person's home: neither the
        # command nor the agent package carries a machine key, and the Nix
        # store holds no such file.
        cli_pkg=${pkgs.callPackage ../pkgs/loki/cli.nix { inherit url; }}
        agent_pkg=${packages.loki-agent}
        if grep -R --binary-files=without-match -E 'mk_[0-9a-f]{64}' "$cli_pkg" "$agent_pkg"; then
          echo "a machine key is in the Nix store"
          exit 1
        fi
        found=$(find "$cli_pkg" "$agent_pkg" \( -name machine-key -o -name machine-id -o -name fleet-runner-token \) -print)
        if [ -n "$found" ]; then
          echo "a key file is in the Nix store"
          echo "$found"
          exit 1
        fi
      '';

  login = pkgs.testers.runNixOSTest (import ./login.nix { inherit module; });
  # One look: the terminals, the prompt, zellij and the line around the window
  # in use have the desktop's light or dark and its accent (tests/colours.sh);
  # and what does the same for the programs of GTK and Qt 5 is there.
  colours =
    let
      eval =
        extra:
        (nixpkgs.lib.nixosSystem {
          inherit system;
          modules = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
            extra
          ];
        }).config;
      plain = eval { };
      has = c: name: lib.findFirst (p: lib.getName p == name) null c.environment.systemPackages;
      etc = c: name: pkgs.writeText (baseNameOf name) c.environment.etc.${name}.text;
      unit = plain.systemd.user.paths.tlonix-colours;
    in
    # As it comes, always dark; one line, or a person, says otherwise.
    assert lib.hasInfix "Colours=dark" plain.environment.etc."xdg/tlonixrc".text;
    assert lib.hasInfix "Colours=desktop" (eval { tlonix.terminalColours = "desktop"; })
    .environment.etc."xdg/tlonixrc".text;
    assert lib.elem "%E/kdeglobals" unit.pathConfig.PathChanged;
    assert lib.elem "%E/tlonixrc" unit.pathConfig.PathChanged;
    assert lib.elem "graphical-session.target" plain.systemd.user.services.tlonix-colours.wantedBy;
    assert lib.elem "graphical-session.target" plain.systemd.user.services.tlonix-colours.after;
    # Plasma's own part: GTK's colours are written from the desktop's, and Qt 5
    # programs ask Plasma, as Qt 6 ones do.
    assert has plain "kde-gtk-config" != null && has plain "breeze-gtk" != null;
    assert plain.services.desktopManager.plasma6.enableQt5Integration;
    assert plain.xdg.portal.enable;
    pkgs.runCommand "tlonix-colours-check"
      (
        inSoftware
        // {
          nativeBuildInputs = inSoftware.nativeBuildInputs ++ [
            packages.look
            pkgs.kdePackages.kconfig
            pkgs.kitty
            pkgs.zellij
            pkgs.lua5_4
            pkgs.python3
            pkgs.imagemagick
          ];
          QML_IMPORT_PATH = lib.makeSearchPath "lib/qt-6/qml" [
            pkgs.kdePackages.qtdeclarative
            pkgs.kdePackages.kirigami.unwrapped
          ];
          look = packages.look;
          inherit (packages.look) colours;
          kittyConf = etc plain "xdg/kitty/kitty.conf";
          zellijConf = etc plain "zellij/config.kdl";
          alacrittyConf = etc (eval { tlonix.terminal = "alacritty"; }) "alacritty/alacritty.toml";
          weztermConf = etc (eval { tlonix.terminal = "wezterm"; }) "xdg/wezterm/wezterm.lua";
          konsole = has plain "tlonix-konsole";
          ghostty = pkgs.callPackage ../pkgs/ghostty {
            inherit (packages.look) colours;
            ghostty = pkgs.runCommand "ghostty" { meta.mainProgram = "ghostty"; } ''
              mkdir -p $out/bin $out/share/dbus-1/services
              printf '#!${pkgs.runtimeShell}\necho "$@"\n' > $out/bin/ghostty
              chmod +x $out/bin/ghostty
              echo "Exec=$out/bin/ghostty --initial-window=false" > $out/share/dbus-1/services/com.mitchellh.ghostty.service
            '';
          };
        }
      )
      ''
        export LC_ALL=C.UTF-8
        mkdir -p stub/org/kde/kwin
        bash ${./colours.sh} | tee $out

        printf 'module org.kde.kwin\nsingleton Workspace 1.0 Workspace.qml\n' > stub/org/kde/kwin/qmldir
        cat > stub/org/kde/kwin/Workspace.qml <<'QML'
        pragma Singleton
        import QtQuick
        QtObject {
            property var activeWindow: ({ frameGeometry: Qt.rect(20, 20, 200, 100), fullScreen: false, maximizeMode: 0,
                normalWindow: true, managed: true, minimized: false, move: false, resourceClass: "kitty" })
        }
        QML
        HOME=$TMPDIR QT_QPA_PLATFORM=offscreen QT_FORCE_STDERR_LOGGING=1 timeout 60 qml -I $PWD/stub ${./edge.qml} -- \
          ${packages.tiles or (pkgs.callPackage ../pkgs/tiles { })}/share/kwin/scripts/krohnkite/contents/ui 2>&1 | tee edge
        grep -q 'EDGE true true true true$' edge
      '';

  # The first hour of somebody who builds things (modules/builders.nix).
  # Evaluated only: no closed program is fetched to prove that it may be.
  builders =
    let
      machine =
        extra:
        nixpkgs.lib.nixosSystem {
          inherit system;
          modules = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
            }
            extra
          ];
        };
      plain = (machine { }).config;
      # The names Virgil writes for each closed app (guide/server/system.mjs).
      names =
        app: app.closed or [ (lib.getName (machine { nixpkgs.config.allowUnfree = true; }).pkgs.${app.attr}) ];
      starts = pkg: (builtins.tryEval pkg.drvPath).success;
      apps = lib.filter (a: a ? attr && !a.openSource) (lib.importJSON ../../guide/apps.json).apps;
      # His file after one yes, to nixpkgs' own example of a closed program
      # (hello-unfree, which calls itself example-unfree-package).
      one = machine { tlonix.guide.systemSettings = ./fixtures/tlonix-closed.json; };
      rules = lib.findFirst (p: (p.name or "") == "tlonix-serial-rules") null plain.services.udev.packages;
    in
    # One yes, one program: the one agreed to is allowed, any other is not.
    assert starts one.pkgs.hello-unfree;
    assert !(starts one.pkgs.obsidian);
    assert !(starts (machine { }).pkgs.hello-unfree);
    assert lib.elem "example-unfree-package" (map lib.getName one.config.environment.systemPackages);
    assert lib.all (
      app: starts (machine { nixpkgs.config.allowUnfreePackages = names app; }).pkgs.${app.attr} || throw "${app.name}: apps.json does not name every closed package in it"
    ) apps;
    # A person's own rule keeps working beside it.
    assert starts
      (machine {
        tlonix.guide.systemSettings = ./fixtures/tlonix-closed.json;
        nixpkgs.config.allowUnfreePredicate = p: lib.getName p == "obsidian";
      }).pkgs.obsidian;
    assert plain.hardware.bluetooth.enable;
    assert !(machine { hardware.bluetooth.enable = false; }).config.hardware.bluetooth.enable;
    assert plain.programs.nix-ld.enable && plain.programs.appimage.binfmt;
    assert plain.programs.git.enable && plain.programs.ssh.startAgent;
    # Another keeper of keys is left alone.
    assert !(machine { programs.gnupg.agent = { enable = true; enableSSHSupport = true; }; }).config.programs.ssh.startAgent;
    assert lib.any (p: lib.getName p == "carlito") plain.fonts.packages;
    # Code has a face of its own, before Plasma's; a line of yours comes first.
    assert lib.head plain.fonts.fontconfig.defaultFonts.monospace == "JetBrains Mono";
    assert lib.head (machine { fonts.fontconfig.defaultFonts.monospace = lib.mkBefore [ "Hack" ]; }).config.fonts.fontconfig.defaultFonts.monospace == "Hack";
    assert lib.hasPrefix "JetBrains Mono," plain.tlonix.desktop.settings.kdeglobals.General.fixed;
    assert lib.all (name: lib.any (p: lib.getName p == name) plain.fonts.packages) [ "jetbrains-mono" "nerd-fonts-symbols-only" ];
    assert rules != null;
    pkgs.runCommand "tlonix-builders-check" { } ''
      grep -q 'TAG+="uaccess"' ${rules}/lib/udev/rules.d/70-tlonix-serial.rules
      grep -q '^AddKeysToAgent yes\|^  AddKeysToAgent yes' ${pkgs.writeText "ssh_config" plain.environment.etc."ssh/ssh_config".text}
      touch $out
    '';

  # The machine under the builder (modules/machine.nix): each option gives
  # what its description says, as a whole system that evaluates, and nothing
  # of it is there until somebody asks.
  machine =
    let
      eval =
        extra:
        (import "${nixpkgs}/nixos/lib/eval-config.nix" {
          inherit system;
          modules = [
            module
            {
              tlonix.enable = true;
              system.stateVersion = "26.11";
              time.timeZone = "Europe/Lisbon";
              fileSystems."/" = {
                device = "/dev/disk/by-label/nixos";
                fsType = "ext4";
              };
              boot.loader.systemd-boot.enable = true;
            }
            extra
          ];
        }).config;
      whole = c: lib.isString (builtins.unsafeDiscardStringContext c.system.build.toplevel.drvPath);
      fails = c: !(builtins.tryEval c.system.build.toplevel.drvPath).success;
      open = [
        "nvidia-x11"
        "nvidia-settings"
      ];
      plain = eval { };
      current = eval {
        tlonix.graphics.nvidia = "current";
        tlonix.containers.enable = true;
        tlonix.ai.local.enable = true;
        nixpkgs.config.allowUnfreePackages = open;
      };
      older = eval {
        tlonix.graphics.nvidia = "older";
        nixpkgs.config.allowUnfreePackages = open ++ [ "nvidia-kernel-modules" ];
      };
      # As Virgil's file says it, with two apps NixOS does not have (any more).
      file = eval {
        tlonix.guide.systemSettings = ./fixtures/tlonix-containers.json;
        tlonix.boards.enable = true;
      };
      firmware = eval { tlonix.guide.systemSettings = ./fixtures/tlonix-firmware.json; };
      has = name: c: lib.any (p: lib.getName p == name) c.environment.systemPackages;
      beside = eval {
        tlonix.containers.enable = true;
        virtualisation.docker.enable = true;
      };
    in
    assert !plain.virtualisation.podman.enable && !plain.hardware.nvidia.enabled && !plain.services.ollama.enable;
    assert !(plain.environment.etc ? "tlonix/apps-missing.json");
    # NVIDIA: the driver for the card, and only after its licence was accepted by name.
    assert whole current && current.hardware.nvidia.open;
    assert whole older && !older.hardware.nvidia.open;
    assert lib.hasPrefix "580." older.hardware.nvidia.package.version;
    assert lib.versionAtLeast current.hardware.nvidia.package.version "590";
    assert fails (eval { tlonix.graphics.nvidia = "current"; });
    assert fails (eval {
      tlonix.graphics.nvidia = "older";
      nixpkgs.config.allowUnfreePackages = open;
    });
    assert current.hardware.nvidia-container-toolkit.enable;
    # The local model uses the card, with the engine NixOS's cache has built.
    assert current.services.ollama.package.outPath == pkgs.ollama-vulkan.outPath;
    assert current.services.ollama.environmentVariables.OLLAMA_VULKAN == "1";
    assert !(plain.services.ollama.environmentVariables ? OLLAMA_VULKAN);
    # Containers: Podman under Docker's name; no Docker, nobody in a group.
    assert whole file && file.virtualisation.podman.enable && file.virtualisation.podman.dockerCompat;
    assert file.virtualisation.containers.registries.settings.unqualified-search-registries == [ "docker.io" ];
    assert file.systemd.sockets.podman.wantedBy == [ ] && file.systemd.user.sockets.podman.wantedBy == [ "sockets.target" ];
    assert lib.hasInfix "podman/podman.sock" file.environment.extraInit;
    # Beside Docker itself, `docker` stays Docker and programs go on finding it.
    assert !(lib.hasInfix "podman/podman.sock" beside.environment.extraInit) && !beside.virtualisation.podman.dockerCompat;
    assert !file.virtualisation.docker.enable && file.users.groups.podman.members == [ ];
    assert lib.any (p: lib.getName p == "docker-compose") file.environment.systemPackages;
    # An app NixOS dropped does not stop the updates: it is left out, and named.
    assert lib.any (p: lib.getName p == "hello") file.environment.systemPackages;
    assert
      builtins.fromJSON file.environment.etc."tlonix/apps-missing.json".text == [
        "no-longer-in-nixos"
        "python2Packages.gone"
      ];
    # The locked screen takes a finger; sudo and the login do not.
    assert plain.services.fprintd.enable && plain.security.pam.services.kde-fingerprint.fprintAuth;
    assert !plain.security.pam.services.sudo.fprintAuth && !plain.security.pam.services.login.fprintAuth;
    # Firmware: after a yes the updater is there, and looks for nothing by
    # itself; no app store comes with it. Your own line for fwupd stays yours.
    assert !plain.services.fwupd.enable;
    assert firmware.services.fwupd.enable && firmware.systemd.timers.fwupd-refresh.wantedBy == [ ];
    assert whole firmware && !(has "discover" firmware);
    assert !(eval { tlonix.firmware.enable = true; services.fwupd.enable = false; }).services.fwupd.enable;
    # Sound has precedence; films are decoded by Intel's chips, and the full
    # driver may stand beside the free one.
    assert plain.security.rtkit.enable && !(eval { security.rtkit.enable = false; }).security.rtkit.enable;
    assert lib.any (p: lib.getName p == "intel-media-driver") plain.hardware.graphics.extraPackages;
    assert lib.all (p: p.meta.priority > lib.meta.defaultPriority) plain.hardware.graphics.extraPackages;
    pkgs.runCommand "tlonix-machine-check" { } ''
      # The updater asks the address the ledger names, and sends no report by itself.
      remotes=${pkgs.fwupd}/etc/fwupd/remotes.d
      grep -q '^MetadataURI=https://cdn.fwupd.org/' $remotes/lvfs.conf
      grep -q '^ReportURI=https://fwupd.org/' $remotes/lvfs.conf
      test "$(grep -hoE '^(Metadata|Firmware|Report)[A-Za-z]*URI[A-Za-z]*=https?://[^/]+' $(grep -l '^Enabled=true' $remotes/*.conf) | sed 's/^[^=]*=//' | sort -u | paste -sd' ')" = "https://cdn.fwupd.org https://fwupd.org"
      if grep -qE '^Automatic[A-Za-z]*=true' $remotes/*.conf; then exit 1; fi
      test -e ${pkgs.intel-media-driver-free}/lib/dri/iHD_drv_video.so
      touch $out
    '';

  weight = pkgs.testers.runNixOSTest (import ./weight.nix { inherit module; });
  updates = pkgs.testers.runNixOSTest (import ./updates.nix { inherit module; });
  steady = pkgs.testers.runNixOSTest (import ./steady.nix { inherit module; });
  becomes = pkgs.testers.runNixOSTest (import ./becomes.nix { inherit nixpkgs self loki packages; });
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
      loki
      system
      ;
  }
)
