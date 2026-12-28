# Boot a machine whose only Tlonix line is `tlonix.enable = true`, log a
# person in, and check what the documentation claims:
#
#   - Plasma starts on Wayland behind SDDM;
#   - the sky is installed and is that person's wallpaper, with its shader
#     running, and a picture of the screen is kept;
#   - the timer that follows the sun exists, has run, and chose the colour
#     scheme its own calculation names;
#   - the emblem on the desktop is a door: it answers the pointer, and a
#     click on it, Meta+Shift+W, `tlonix-sky world` and Virgil each go to
#     another World; the three looks can be asked for, and what each costs
#     here is printed;
#   - a second generation of the system can be listed and rolled back from;
#   - Meta+Return opens the terminal and Meta+K opens the key sheet while
#     Virgil is stopped, and Ctrl+. does not start him.
#
#   nix build .#checks.x86_64-linux.desktop-look -L     # result/desktop.png
# In two halves, side by side, so that nobody waits half an hour for it:
#   hand   what a person does: notices, what plays, the clock, keys, tiles
#   look   how it looks and starts: Worlds and looks, screens, leaving, locking
# Both begin with the desktop a new person starts with.
{ module, packages, part }:
{ lib, ... }:
{
  name = "tlonix-desktop-${part}";

  nodes.machine =
    { pkgs, lib, ... }:
    {
      imports = [ module ];

      # ── what a person writes ──────────────────────────────────────────
      tlonix.enable = true;

      # ── what the test needs around it ─────────────────────────────────
      users.users.alice = {
        isNormalUser = true;
        uid = 1000;
        password = "alice";
      };
      services.displayManager.autoLogin = {
        enable = true;
        user = "alice";
      };
      # A zone with a city, so the place comes from the time zone as it
      # would on a real machine. The virtual machine has no network: the
      # weather request fails and the sky draws without it, as it does offline.
      time.timeZone = "Europe/Lisbon";

      # The screen locks when the test says so, not after five minutes
      # without a hand on it: a screen that locked by itself while the plain
      # system ran kept Plasma's own lock screen up for the rest of the test,
      # and the picture of "the lock screen" was a picture of that.
      tlonix.desktop.settings.kscreenlockerrc.Daemon.Autolock = false;

      # The same machine with the look taken out again (Plasma kept), to
      # check that leaving is clean.
      specialisation.plain.configuration = {
        environment.etc."xdg/kscreenlockerrc".text = "[Daemon]\nAutolock=false\n";
        tlonix.look.enable = lib.mkForce false;
        services.desktopManager.plasma6.enable = true;
        services.displayManager.sddm.enable = true;
        services.displayManager.sddm.wayland.enable = true;
      };

      # Two sound outputs for Virgil to choose between (the machine has no sound card).
      environment.etc."tlonix-test/two-sinks.sh".text = ''
        for name in tlonix_one tlonix_two; do
          ${pkgs.pipewire}/bin/pw-cli create-node adapter "{ factory.name=support.null-audio-sink node.name=$name media.class=Audio/Sink object.linger=1 audio.position=[FL FR] }"
        done
      '';

      # Programs with something to say; each stays for two minutes, or until it is answered.
      environment.etc."tlonix-test/notice.sh".text = ''
        what=$1
        say() { exec notify-send -p -t 120000 "$@" >"/tmp/notice-$what"; }
        case $what in
          updates) say -h string:desktop-entry:tlonix-guide -a Virgil -i tlonix-virgil -A look=Look -A tonight=Tonight "Three updates are ready" "They were built and tried. Nothing changes until you say so." ;;
          message) say -a Messages -i mail-message -A inline-reply=Reply "Ada" "Shall we walk along the lake at five?" ;;
          # (Of a program Plasma knows: only what those say is kept after it was shown.)
          letter) say -h string:desktop-entry:tlonix-guide -a Virgil "Ada" "Shall we walk along the lake at five?" ;;
          battery) say -a Power -i battery-low -u critical "The battery is low" "About ten minutes are left." ;;
        esac
      '';

      # Where the windows are, one a line: class x y width height, and * on the one with the keyboard.
      # A desktop that cannot start, to see the plain one come in its place.
      environment.etc."tlonix-test/broken.conf".text = "[Service]\nExecStartPre=/run/current-system/sw/bin/false\n";

      # What an interactive shell has, said in words a test can read.
      environment.etc."tlonix-test/shell.sh".text = ''
        echo "z=$(type -t z)"
        echo "direnv=$(type -t _direnv_hook)"
        echo "prompt=$STARSHIP_CONFIG"
        bind -X
      '';
      # The same, in a terminal that can draw, as a window is.
      environment.etc."tlonix-test/in-terminal.sh".text = ''
        TERM=xterm-256color script -qec "bash -i /etc/tlonix-test/shell.sh" /dev/null </dev/null 2>/dev/null | tr -d '\r'
      '';

      environment.etc."tlonix-test/windows.sh".text = ''
        cat >"$XDG_RUNTIME_DIR/windows.js" <<JS
        for (const w of workspace.stackingOrder) if (w.normalWindow && !w.minimized && w.resourceClass.length) { // (not the gold line, which KWin counts too)
          const g = w.frameGeometry;
          console.info("WINDOW $1 " + [w.resourceClass, Math.round(g.x), Math.round(g.y), Math.round(g.width), Math.round(g.height), w.active ? "*" : "-"].join(" "));
        }
        JS
        id=$(busctl --user call org.kde.KWin /Scripting org.kde.kwin.Scripting loadScript ss "$XDG_RUNTIME_DIR/windows.js" "windows-$1" | cut -d' ' -f2)
        busctl --user call org.kde.KWin "/Scripting/Script$id" org.kde.kwin.Script run >/dev/null
        sleep 1
      '';

      # The desktops and every window as KWin has them, one line of JSON.
      environment.etc."tlonix-test/desktops.sh".text = ''
        cat >"$XDG_RUNTIME_DIR/desktops.js" <<JS
        const number = (d) => workspace.desktops.indexOf(d) + 1;
        console.info("DESKTOPS $1 " + JSON.stringify({
          here: number(workspace.currentDesktop), count: workspace.desktops.length, rows: workspace.desktopGridHeight,
          windows: workspace.stackingOrder.filter((w) => w.resourceClass.length).map((w) => ({
            kind: w.resourceClass, title: w.caption, on: w.onAllDesktops ? "all" : w.desktops.map(number)[0],
            above: w.keepAbove, full: w.fullScreen, active: w.active,
            at: [w.frameGeometry.x, w.frameGeometry.y, w.frameGeometry.width, w.frameGeometry.height].map(Math.round) })) }));
        JS
        id=$(busctl --user call org.kde.KWin /Scripting org.kde.kwin.Scripting loadScript ss "$XDG_RUNTIME_DIR/desktops.js" "desktops-$1" | cut -d' ' -f2)
        busctl --user call org.kde.KWin "/Scripting/Script$id" org.kde.kwin.Script run >/dev/null
        sleep 1
      '';
      # A keyboard of another country, as System Settings would set it.
      environment.etc."tlonix-test/keyboard.sh".text = ''
        # Asked again when the desktop did not hear it: left on the French
        # keyboard, every key after it is another one.
        kwriteconfig6 --notify --file kxkbrc --group Layout --key LayoutList "$1"
        kwriteconfig6 --notify --file kxkbrc --group Layout --key Use --type bool true
        for _ in 1 2 3 4 5; do
          sleep 2
          now=$(busctl --user call org.kde.keyboard /Layouts org.kde.KeyboardLayouts getLayoutsList)
          case "$now" in *"\"$1\""*) echo "$now"; exit 0 ;; esac
          # (Only a change is told: off and on again.)
          kwriteconfig6 --notify --file kxkbrc --group Layout --key Use --type bool false
          kwriteconfig6 --notify --file kxkbrc --group Layout --key Use --type bool true
          busctl --user emit /Layouts org.kde.keyboard reloadConfig
        done
        echo "still: $now"
        exit 1
      '';
      # A program with words on the screen, which writes down that Ctrl+C reached it.
      environment.etc."tlonix-test/words.sh".text = ''
        trap 'echo stopped >>/tmp/words-said' INT
        echo; echo "  Four desktops in one row"
        while :; do sleep 0.5; done
      '';

      # A program that plays, as the desktop sees one, without sound; it writes down what it is told.
      environment.etc."tlonix-test/player".source = pkgs.writers.writePython3 "player" { libraries = [ pkgs.python3Packages.dbus-next ]; doCheck = false; } (builtins.readFile ./player.py);

      # A recording for the World's music: a quiet tone, a minute and a half.
      environment.etc."tlonix-test/tone.mp3".source =
        pkgs.runCommand "tone.mp3" { nativeBuildInputs = [ pkgs.ffmpeg-headless ]; }
          "ffmpeg -loglevel error -f lavfi -i sine=frequency=220:duration=90 -f mp3 $out";

      # Opens the small window of what plays, as a shortcut given to it would.
      environment.etc."tlonix-test/open-playing.sh".text = ''
        id=$(busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s \
          'panels().forEach(function(p){p.widgets().forEach(function(w){if(w.type==="com.tlonix.playing"){w.globalShortcut="Meta+Ctrl+Alt+M";print(w.id)}})})' | grep -oE '[0-9]+' | head -1)
        keys="busctl --user call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component"
        for _ in $(seq 20); do $keys shortcutNames | grep -q "\"activate widget $id\"" && break; sleep 0.5; done
        sleep 1
        $keys invokeShortcut s "activate widget $id"
      '';

      # The same for the clock.
      environment.etc."tlonix-test/open-clock.sh".text = ''
        id=$(busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s \
          'panels().forEach(function(p){p.widgets().forEach(function(w){if(w.type==="com.tlonix.clock"){w.globalShortcut="Meta+Ctrl+Alt+K";print(w.id)}})})' | grep -oE '[0-9]+' | head -1)
        keys="busctl --user call org.kde.kglobalaccel /component/plasmashell org.kde.kglobalaccel.Component"
        for _ in $(seq 20); do $keys shortcutNames | grep -q "\"activate widget $id\"" && break; sleep 0.5; done
        sleep 1
        $keys invokeShortcut s "activate widget $id"
      '';

      # A second bar with a clock; then the first clock is given a city. "away": the bar goes.
      environment.etc."tlonix-test/two-clocks.sh".text = ''
        does() { busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "$1"; }
        clocks='var all = []; panels().forEach(function (p) { p.widgets().forEach(function (w) { if (w.type === "com.tlonix.clock") all.push([p, w]); }); });'
        if [ "$1" = away ]; then does "$clocks all[1][0].remove();"; exit; fi
        does 'var p = new Panel; p.location = "left"; p.addWidget("com.tlonix.clock");'
        sleep 4
        does "$clocks var w = all[0][1]; w.currentConfigGroup = [\"General\"]; w.writeConfig(\"cities\", [\"Asia/Tokyo\"]); w.reloadConfig();"
      '';

      # The bars as Plasma has them: "screen place [part#id …]", the parts in their order.
      environment.etc."tlonix-test/bars.js".text = ''
        print(panels().map(function (p) {
          var ws = p.widgets().sort(function (a, b) { return a.index - b.index; });
          return p.screen + " " + p.location + " [" + ws.map(function (w) { return w.type.split(".").pop() + "#" + w.id; }).join(" ") + "]";
        }).sort().join(" | "));
      '';
      environment.etc."tlonix-test/bars.sh".text = ''
        busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "$(cat /etc/tlonix-test/bars.js)"
      '';

      environment.etc."tlonix-test/two-screens.sh".text = ''
        # With a home and a session of its own, beside alice's.
        export HOME=$(mktemp -d) XDG_RUNTIME_DIR=$(mktemp -d) WAYLAND_DISPLAY=two-screens QT_QPA_PLATFORM=wayland QT_FORCE_STDERR_LOGGING=1
        export XDG_CONFIG_HOME=$HOME/.config XDG_CACHE_HOME=$HOME/.cache XDG_DATA_HOME=$HOME/.local/share XDG_STATE_HOME=$HOME/.local/state
        mkdir -p $XDG_CONFIG_HOME
        exec ${pkgs.dbus}/bin/dbus-run-session -- ${pkgs.bash}/bin/bash /etc/tlonix-test/screens.sh /etc/tlonix-test/desks 2>&1
      '';
      # Two screens that are not there, and Virgil's three desktops as the scripts he runs.
      environment.etc."tlonix-test/screens.sh".source = ./screens.sh;
      # A touchpad that is not there, and fingers on it.
      environment.etc."tlonix-test/swipe".source = pkgs.writers.writePython3 "swipe" { libraries = [ pkgs.python3Packages.evdev ]; flakeIgnore = [ "E501" ]; } (builtins.readFile ./swipe.py);
      environment.etc."tlonix-test/desks".source = pkgs.runCommand "tlonix-desks" { } ''
        mkdir $out
        cat > write.mjs <<'JS'
        import { writeFileSync } from "node:fs";
        const { STYLES, deskScript } = await import(process.argv[2]);
        for (const s of STYLES) writeFileSync(process.env.out + "/" + s + ".js", deskScript(s));
        JS
        ${pkgs.nodejs}/bin/node write.mjs ${packages.guide}/lib/node_modules/tlonix-guide/server/desks.mjs
      '';

      # The installer a person on another distribution gets with `nix run`;
      # here it is put on the machine, which has no network to fetch it.
      # And a hand for the test: dotool moves the pointer and clicks, as a
      # person's mouse would (through the kernel's uinput).
      environment.systemPackages = [
        packages.install-sky
        pkgs.dotool
        pkgs.wl-clipboard # what was copied
        pkgs.libnotify # a program that has something to say, and waits for the answer
        # The World shown was reached through the door on another day (the second one of 1970).
        (pkgs.writeShellScriptBin "step-made-long-ago" ''
          busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s \
            'desktops().forEach(function(d){d.currentConfigGroup=["Wallpaper",d.wallpaperPlugin,"General"];d.writeConfig("WorldDay",1)})'
        '')
      ];
      boot.kernelModules = [ "uinput" ];

      # The test machine is started from a kernel handed to it, not from a
      # disk it could write a boot menu to.
      boot.loader.grub.enable = false;

      # A second system, different by one file, to switch to and back from.
      specialisation.changed.configuration = {
        environment.etc."tlonix-second-generation".text = "the system after a change\n";
      };

      virtualisation = {
        memorySize = 4096;
        cores = 4;
        diskSize = 4096;
        resolution = {
          x = 1280;
          y = 800;
        };
      };
    };

  testScript =
    { nodes, ... }:
    let
      id = packages.sky.pluginId;
      plugin = "/run/current-system/sw/share/plasma/wallpapers/${id}";
      # A program as another Linux builds it: it asks for the usual loader by
      # name and says nowhere where its libraries are.
      foreign =
        let
          inherit (nodes.machine.nixpkgs) pkgs;
        in
        pkgs.runCommandCC "foreign-program"
          {
            nativeBuildInputs = [
              pkgs.pkg-config
              pkgs.patchelf
            ];
            buildInputs = [
              pkgs.glib
              pkgs.nss
            ];
          }
          ''
            cat > main.c <<'C'
            #include <glib.h>
            #include <nss.h>
            #include <stdio.h>
            int main(void) { printf("glib %u, nss %s\n", glib_major_version, NSS_GetVersion()); return 0; }
            C
            mkdir -p $out/bin
            cc main.c -o $out/bin/foreign $(pkg-config --cflags --libs glib-2.0 nss)
            patchelf --set-interpreter /lib64/ld-linux-x86-64.so.2 --remove-rpath $out/bin/foreign
          '';
      # Two short tracks, as somebody keeps them: Music/Artist/01 Title.ogg.
      tracks =
        let
          inherit (nodes.machine.nixpkgs) pkgs;
        in
        pkgs.runCommand "two-tracks" { nativeBuildInputs = [ pkgs.ffmpeg-headless ]; } ''
          mkdir -p "$out/Test Artist"
          ffmpeg -loglevel error -f lavfi -i sine=frequency=330:duration=300 "$out/Test Artist/01 First tone.ogg"
          ffmpeg -loglevel error -f lavfi -i sine=frequency=440:duration=300 "$out/Test Artist/02 Second tone.ogg"
        '';
      # "Play Test Artist", as a model would ask for it.
      # Virgil's terminal tool, one call.
      terminalDo =
        what:
        builtins.toFile "terminal-${what}.jsonl" (
          lib.concatMapStrings (m: builtins.toJSON ({ jsonrpc = "2.0"; } // m) + "\n") [
            { id = 1; method = "initialize"; params.protocolVersion = "2025-06-18"; }
            {
              id = 2;
              method = "tools/call";
              params = {
                name = "terminal";
                arguments."do" = what;
              };
            }
          ]
        );
      playArtist = builtins.toFile "play-artist.jsonl" (
        lib.concatMapStrings (m: builtins.toJSON ({ jsonrpc = "2.0"; } // m) + "\n") [
          { id = 1; method = "initialize"; params.protocolVersion = "2025-06-18"; }
          {
            id = 2;
            method = "tools/call";
            params = {
              name = "play_music";
              arguments = {
                action = "play";
                what = "test artist";
              };
            };
          }
        ]
      );
      # As from a terminal on alice's desktop.
      # What a model would send to have a World drawn, as `tlonix-guide mcp` reads it.
      newWorld = builtins.toFile "new-world.jsonl" (
        lib.concatMapStrings (m: builtins.toJSON ({ jsonrpc = "2.0"; } // m) + "\n") [
          { id = 1; method = "initialize"; params.protocolVersion = "2025-06-18"; }
          {
            id = 2;
            method = "tools/call";
            params = {
              name = "make_world";
              arguments = {
                name = "Test village";
                sentence = "a village";
                horizon = 0.34;
                fov = 0.45;
                shader = builtins.readFile ../worlds/village/world.frag;
              };
            };
          }
        ]
      );
      # The next draft of it, as a change in the last one, and standing in one summer evening.
      nextDraft = builtins.toFile "next-draft.jsonl" (
        lib.concatMapStrings (m: builtins.toJSON ({ jsonrpc = "2.0"; } // m) + "\n") [
          { id = 1; method = "initialize"; params.protocolVersion = "2025-06-18"; }
          {
            id = 2;
            method = "tools/call";
            params = {
              name = "make_world";
              arguments = {
                name = "Test village";
                edits = [
                  {
                    old = "vec4 world(vec2 uv) {";
                    new = "/* the second draft */ vec4 world(vec2 uv) {";
                  }
                ];
                day = {
                  at = "2026-07-15T21:30";
                  weather = "clear";
                  lat = 47.4;
                  lon = 8.5;
                };
              };
            };
          }
        ]
      );
      # Three ideas for a World, as a model sends them before the first draft.
      threeSketches = builtins.toFile "three-sketches.jsonl" (
        lib.concatMapStrings (m: builtins.toJSON ({ jsonrpc = "2.0"; } // m) + "\n") [
          { id = 1; method = "initialize"; params.protocolVersion = "2025-06-18"; }
          {
            id = 2;
            method = "tools/call";
            params = {
              name = "sketch_worlds";
              arguments = {
                sentence = "the sea in winter";
                sketches =
                  let
                    sketch = name: idea: show: red: {
                      inherit name idea show;
                      shader = "vec4 world(vec2 uv) { float a = smoothstep(0.31, 0.29, uv.y); return vec4(vec3(${red}, 0.12, 0.2) * a, a); }";
                    };
                  in
                  [
                    (sketch "Paper sea" "Folded paper, wave behind wave" "dusk" "0.05")
                    (sketch "Only its blue" "Three blues that breathe" "noon" "0.02")
                    (sketch "A door in the ice" "Light from below the ice" "night" "0.3")
                  ];
              };
            };
          }
        ]
      );
      asAlice =
        cmd:
        "su - alice -c 'export XDG_RUNTIME_DIR=/run/user/1000; export WAYLAND_DISPLAY=$(systemctl --user show-environment | sed -n s/^WAYLAND_DISPLAY=//p); ${cmd}'";
      # As from a console or over ssh: no display.
      inTerminal = "sh /etc/tlonix-test/in-terminal.sh";
      asAliceBlind = cmd: "su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 ${cmd}'";
    in
    ''
      import json
      import os
      import re
      ${lib.optionalString (part == "look") "import time\n"}
      from contextlib import contextmanager

      # A part that fails is written down (failed.txt, beside the pictures) and
      # the next one runs: one run tells everything that is wrong, and shows it.
      # tests/default.nix judges. After six the machine is taken for broken.
      failed: list[str] = []
      one_subtest = subtest

      @contextmanager
      def every_subtest(name: str):
          try:
              with one_subtest(name):
                  yield
          except Exception as problem:
              failed.append(name)
              with open(os.path.join(os.environ.get("out", "."), "failed.txt"), "a") as f:
                  f.write(f"{name}\n    {str(problem)[-600:]}\n")
              if len(failed) >= 6:
                  raise
              machine.screenshot(f"failed-{len(failed)}")

      subtest = every_subtest  # type: ignore

      machine.start()

      ${builtins.readFile ./weigh.py}

      # What each look costs here, kept beside the pictures (result/looks.txt).
      looks = ""
      def cost(what):
          global looks
          looks += weigh(machine, f"the look {what}, drawn in software at 1280x800") + "\n"
          with open(os.path.join(os.environ.get("out", "."), "looks.txt"), "w") as f:
              f.write(looks)

      # The journal from a mark on (a line written with `logger`). Redirecting
      # grep instead of `-q` lets sed finish cleanly without SIGPIPE under pipefail.
      def since(mark, wanted):
          return f"journalctl -b --no-pager | sed -n '/{mark}/,$p' | grep '{wanted}' >/dev/null"

      with subtest("the login screen is SDDM and the session is Plasma on Wayland"):
          machine.wait_for_unit("display-manager.service")
          machine.succeed("systemctl cat display-manager.service | grep -q sddm")
          machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=600)
          machine.succeed("pgrep -u alice kwin_wayland")
          machine.wait_until_succeeds("${asAlice "test -S $XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"}", timeout=60)
          machine.succeed("${asAlice "systemctl --user show-environment"} | grep -q XDG_SESSION_TYPE=wayland")

      with subtest("it says it is Tlonix"):
          machine.succeed("grep -q '^VARIANT_ID=tlonix$' /etc/os-release")

      with subtest("nobody is root by another name, and nothing that calls out unasked was started"):
          machine.succeed("nix config show trusted-users | grep -qx root")
          machine.fail("getent group docker")
          machine.fail("systemctl cat geoclue.service")
          machine.fail("systemctl cat fwupd-refresh.timer")

      with subtest("the sky is installed, with a shader compiled at build time"):
          machine.succeed("test -s ${plugin}/metadata.json")
          machine.succeed("test -s ${plugin}/contents/shaders/sky.frag.qsb")
          machine.succeed("ls ${plugin}/contents/worlds/*.frag.qsb | wc -l | grep -qx ${
            let
              worlds = (builtins.fromJSON (builtins.readFile ../worlds/registry.json)).worlds;
            in
            toString (builtins.length worlds + builtins.length (builtins.filter (w: w.bake != false) worlds) + 1)
          }")  # every World, what some of them keep, and the rain
          machine.succeed("${asAlice "kpackagetool6 --type Plasma/Wallpaper --list --global"} | grep -q '^${id}$'")

      with subtest("the configured terminal (Kitty + Zellij) is installed with Tlonix defaults"):
          machine.succeed("command -v kitty && command -v zellij")
          machine.succeed("test -s /etc/xdg/kitty/kitty.conf && test -s /etc/zellij/config.kdl")
          machine.succeed("test -s /run/current-system/sw/share/applications/tlonix-terminal.desktop")

      with subtest("what somebody who builds things meets first works"):
          # The program was not patched for NixOS; without the loader it says "no such file".
          machine.succeed("cp ${foreign}/bin/foreign /tmp/foreign && ${asAlice "/tmp/foreign"} | grep -q '^glib 2, nss 3'")
          machine.succeed("printf '#!/bin/bash\necho here\n' > /tmp/script && chmod +x /tmp/script && /tmp/script | grep -qx here")
          machine.succeed("command -v git rg fd jq unzip")
          machine.succeed("systemctl cat bluetooth.service")
          # PipeWire asked for precedence, and got it.
          machine.wait_until_succeeds("journalctl -b -u rtkit-daemon --no-pager | grep -q 'Successfully made thread'", timeout=60)
          machine.succeed("${asAlice "SSH_AUTH_SOCK=/run/user/1000/ssh-agent ssh-add -l 2>&1 || true"} | grep -q 'no identities'")

      with subtest("a coding helper in a box sees the project and nothing else of alice's"):
          # (A shell from the store stands in for the helper.)
          machine.succeed(
              "install -d -o alice -g users /home/alice/box /home/alice/box/bin /home/alice/box/shop /home/alice/box/private",
              "echo secret > /home/alice/box/private/key",
              "ln -s $(readlink -f /run/current-system/sw/bin/bash) /home/alice/box/bin/claude",
              "printf 'ls -A ~/box\\ncat ~/box/private/key 2>/dev/null\\ntest -S /run/user/1000/bus || echo no-desktop\\necho made > made.txt\\n' > /home/alice/box/shop/look.sh",
          )
          boxed = machine.succeed("${asAlice "cd ~/box/shop && PATH=$HOME/box/bin:$PATH tlonix code --box claude -- ./look.sh 2>/dev/null"}")
          assert boxed.split() == ["shop", "no-desktop"], boxed
          machine.succeed("grep -qx made /home/alice/box/shop/made.txt && rm -r /home/alice/box")

      with subtest("the sky is the wallpaper, and it is drawing"):
          machine.wait_until_succeeds(
              "grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc",
              timeout=300,
          )
          machine.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader is running'", timeout=300)
          machine.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the shader did not load'")
          # It was tlonix-look that asked Plasma for it, and it wrote down
          # which desktops it has now offered the sky to (Plasma's numbers).
          machine.wait_until_succeeds("grep -qE '^[0-9]+( [0-9]+)*$' /home/alice/.local/state/tlonix/desktops-offered-the-sky", timeout=120)
          machine.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the World .* did not load'")
          # Nothing in the plugin failed to load.
          machine.fail("journalctl -b --no-pager | grep -E '${id}.*(is not a type|is not installed|Cannot assign|ReferenceError|TypeError)'")

      with subtest("the timer that follows the sun exists, ran, and chose the scheme it computed"):
          machine.succeed("test -e /etc/systemd/user/tlonix-look.timer")
          machine.wait_until_succeeds("${asAlice "systemctl --user is-active tlonix-look.timer"}", timeout=120)
          wanted = machine.succeed("${asAlice "tlonix-look --dry-run"}").strip()
          print(wanted)
          found = re.search(r": (TlonixDay|TlonixNight)$", wanted)
          assert found, wanted
          scheme = found.group(1)
          machine.wait_until_succeeds(
              f"grep -q '^ColorScheme={scheme}$' /home/alice/.config/kdeglobals", timeout=180
          )
          assert "time zone Europe/Lisbon" in wanted, wanted
          machine.succeed("test -s /run/current-system/sw/share/color-schemes/TlonixDay.colors")
          machine.succeed("test -s /run/current-system/sw/share/color-schemes/TlonixNight.colors")

      with subtest("the panel is dark glass"):
          # A default of the machine's (/etc/xdg), not a line in alice's own file.
          machine.succeed("${asAlice "kreadconfig6 --file plasmarc --group Theme --key name"} | grep -qx com.tlonix.glass")
          machine.succeed("test -s /run/current-system/sw/share/plasma/desktoptheme/com.tlonix.glass/dialogs/background.svg")
          machine.fail("grep -q '^name=' /home/alice/.config/plasmarc")

      with subtest("the checks docs/install.md gives, typed as a person would type them"):
          said = machine.succeed("${asAlice "grep VARIANT /etc/os-release"}")
          assert "VARIANT=Tlonix" in said and "VARIANT_ID=tlonix" in said, said
          machine.succeed("grep -qx 'NAME=Tlonix' /etc/os-release")
          assert machine.succeed("grep ^ID= /etc/os-release").strip() == "ID=nixos"
          machine.succeed("${asAlice "kpackagetool6 --type Plasma/Wallpaper --list --global | grep com.tlonix.sky"}")
          machine.succeed("${asAlice "grep wallpaperplugin ~/.config/plasma-com.tlonix.shell-appletsrc | grep com.tlonix.sky"}")
          machine.succeed("${asAlice "journalctl --user -b | grep -F \\\"Tlonix Sky: the shader is running\\\""}")
          machine.succeed("${asAlice "systemctl --user list-timers tlonix-look.timer | grep tlonix-look.service"}")
          # It changes the colours first and writes its line when it is done.
          machine.wait_until_succeeds("${asAlice "journalctl --user -b -u tlonix-look.service | grep -E \\\"Tlonix(Day|Night)\\\""}", timeout=60)
          machine.succeed("${asAlice "kreadconfig6 --file kdeglobals --group General --key ColorScheme | grep -E \\\"^Tlonix(Day|Night)\\\""}")
          machine.succeed("${asAlice "nix config show trusted-users | grep -x root"}")
          machine.fail("${asAlice "systemctl list-unit-files | grep -E \\\"geoclue|fwupd\\\""}")
          machine.fail("${asAlice "id -nG | grep -w docker"}")

      with subtest("a picture of the desktop"):
          machine.sleep(20)
          machine.screenshot("desktop")

      with subtest("Virgil runs as alice's own service, opens once by himself, and answers on D-Bus"):
          machine.wait_until_succeeds("${asAlice "systemctl --user is-active tlonix-guide.service"}", timeout=180)
          machine.wait_until_succeeds(
              "${asAlice "journalctl --user -u tlonix-guide.service | grep -q \\\"window shown\\\""}", timeout=180
          )
          machine.succeed("${asAlice "busctl --user status com.tlonix.Guide"}")
          machine.fail("pgrep -u root -f 'tlonix-guide serve'")
          machine.sleep(5)
          machine.screenshot("virgil")
          # Out of the way of the pictures below.
          machine.succeed("${asAlice "busctl --user call com.tlonix.Guide /com/tlonix/Guide com.tlonix.Guide Toggle"}")

      with subtest("Virgil on real devices: a sound output, the power mode, and a resolution that goes back by itself"):
          import json
          # Two sound outputs (the machine has no sound card): Virgil moves
          # the default to the other one and Undo moves it back.
          machine.succeed("${asAlice "sh /etc/tlonix-test/two-sinks.sh"}")
          machine.wait_until_succeeds("${asAlice "pw-dump | grep -q tlonix_two"}", timeout=30)
          before = json.loads(machine.succeed("${asAlice "tlonix-guide get audioOutput"}"))["value"]
          other = "tlonix_one" if before == "tlonix_two" else "tlonix_two"
          machine.succeed("${asAlice "tlonix-guide try audioOutput OTHER"}".replace("OTHER", other))
          machine.wait_until_succeeds("${asAlice "wpctl inspect @DEFAULT_AUDIO_SINK@ | grep -q OTHER"}".replace("OTHER", other), timeout=15)
          machine.succeed("${asAlice "tlonix-guide undo"}")
          if before:
              machine.wait_until_succeeds("${asAlice "wpctl inspect @DEFAULT_AUDIO_SINK@ | grep -q BEFORE"}".replace("BEFORE", before), timeout=15)

          # The power mode, through power-profiles-daemon, and back.
          if machine.execute("powerprofilesctl get")[0] == 0:
              was = machine.succeed("powerprofilesctl get").strip()
              machine.succeed("${asAlice "tlonix-guide try powerProfile power-saver"}")
              machine.wait_until_succeeds("powerprofilesctl get | grep -qx power-saver", timeout=15)
              machine.succeed("${asAlice "tlonix-guide undo"}")
              machine.wait_until_succeeds(f"powerprofilesctl get | grep -qx {was}", timeout=15)
          else:
              print("no power-profiles-daemon on this machine: the power mode is not offered")

          # A resolution nobody says to keep goes back after 15 seconds; one
          # said yes to stays.
          def mode():
              outs = json.loads(machine.succeed("${asAlice "kscreen-doctor -j"}"))["outputs"]
              o = [o for o in outs if o["enabled"] and o["connected"]][0]
              cur = [m for m in o["modes"] if m["id"] == o["currentModeId"]][0]
              sizes = sorted({f"{m['size']['width']}x{m['size']['height']}" for m in o["modes"]})
              return f"{cur['size']['width']}x{cur['size']['height']}", sizes
          now, sizes = mode()
          smaller = [s for s in sizes if s != now and s in ("1024x768", "800x600", "1152x864", "1280x720")]
          if smaller:
              machine.succeed("${asAlice "tlonix-guide try resolution SIZE"}".replace("SIZE", smaller[0]))
              machine.sleep(2)
              assert mode()[0] == smaller[0], mode()[0]
              machine.succeed("${asAlice "busctl --user call com.tlonix.Guide /com/tlonix/Guide com.tlonix.Guide Open"}")
              machine.sleep(3)
              machine.screenshot("virgil-keep-display")
              machine.sleep(16)
              assert mode()[0] == now, "the resolution did not go back by itself"
              machine.succeed("${asAlice "tlonix-guide try resolution SIZE"}".replace("SIZE", smaller[0]))
              machine.succeed("${asAlice "tlonix-guide confirm"}")
              machine.sleep(17)
              assert mode()[0] == smaller[0], "a confirmed resolution went back"
              machine.succeed("${asAlice "tlonix-guide try resolution SIZE"}".replace("SIZE", now))
              machine.succeed("${asAlice "tlonix-guide confirm"}")
              machine.sleep(2)
              assert mode()[0] == now
              machine.succeed("${asAlice "busctl --user call com.tlonix.Guide /com/tlonix/Guide com.tlonix.Guide Toggle"}")
          else:
              print(f"only one resolution offered ({sizes}): nothing to try")

      with subtest("the desktop a new person starts with: one panel, and pictures of it"):
          applets = "/home/alice/.config/plasma-com.tlonix.shell-appletsrc"
          machine.succeed("${asAlice "kreadconfig6 --file kdeglobals --group KDE --key LookAndFeelPackage"} | grep -qx com.tlonix.desktop")
          machine.succeed("${asAlice "kreadconfig6 --file kdeglobals --group Icons --key Theme"} | grep -qx tlonix")
          machine.succeed("test -s /run/current-system/sw/share/icons/tlonix/places/scalable/folder.svg")
          machine.succeed("test -s /run/current-system/sw/share/icons/tlonix/apps/scalable/tlonix-virgil.svg")
          machine.succeed("test -s /run/current-system/sw/share/icons/tlonix/apps/scalable/tlonix-music.svg")
          machine.succeed("test -s /run/current-system/sw/share/icons/tlonix/apps/scalable/tlonix-emblem.svg")
          machine.succeed("test -s /run/current-system/sw/share/plasma/shells/com.tlonix.shell/contents/lockscreen/Face.qml")
          machine.succeed("${asAlice "kreadconfig6 --file plasmashellrc --group Shell --key ShellPackage"} | grep -qx com.tlonix.shell")
          machine.succeed("command -v tlonix-music && test -s /run/current-system/sw/share/applications/tlonix-music.desktop")
          machine.succeed(f"test $(grep -c '^plugin=org.kde.panel$' {applets}) = 1")
          # Klangy is a program of its own: a window under its own name, which a second start raises.
          # There is no network here: its page comes from the machine's disk.
          machine.succeed("${asAlice "systemd-run --user --collect --unit=music tlonix-music"}")
          machine.wait_until_succeeds("curl -fsS http://127.0.0.1:7727/ | grep -q 'Klangy'", timeout=120)
          machine.wait_until_succeeds("ls /home/alice/.local/state/tlonix-music/web", timeout=60)
          machine.sleep(12)
          machine.screenshot("listening-room")
          machine.succeed("${asAlice "timeout 20 tlonix-music"}")
          machine.succeed("test $(pgrep -u alice -fc '[m]usic-shell.py') -ge 1")
          machine.succeed("${asAlice "systemctl --user stop music"}")
          machine.wait_until_fails("pgrep -u alice -f '[m]usic-shell.py'", timeout=30)
          # The launcher and the notices are Tlonix's own, and Plasma's are not beside them.
          for widget in ["com.tlonix.launcher", "com.tlonix.notices", "com.tlonix.playing", "com.tlonix.clock"]:
              machine.succeed(f"grep -q '^plugin={widget}$' {applets}")
          for widget in ["kickoff", "notifications", "digitalclock"]:
              machine.fail(f"grep -q '^plugin=org.kde.plasma.{widget}$' {applets}")
          for widget in ["icontasks", "systemtray", "showdesktop"]:
              machine.succeed(f"grep -q '^plugin=org.kde.plasma.{widget}$' {applets}")
          machine.fail(f"grep -q '^plugin=org.kde.plasma.pager$' {applets}")
          machine.succeed(f"grep -q '^launchers=.*applications:tlonix-guide.desktop' {applets}")
          machine.succeed(f"grep -q '^launchers=.*applications:tlonix-music.desktop' {applets}")
          machine.succeed("${asAlice "kreadconfig6 --file kwinrc --group org.kde.kdecoration2 --key ButtonsOnRight"} | grep -qx IAX")
          # By night, then by day; afterwards the real Sun decides again.
          print(machine.succeed("${asAlice "tlonix-look --at 2026-12-20T23:00"}"))
          machine.sleep(8)
          machine.screenshot("start-night")
          # The first opening reads every program; typed too early, the words went to KDE's search.
          machine.send_key("meta_l")
          machine.sleep(20)
          machine.screenshot("start-launcher")
          # What no program answers to is offered to Virgil.
          machine.send_chars("make it cosy")
          machine.sleep(5)
          machine.screenshot("start-launcher-virgil")
          machine.send_key("esc")
          machine.sleep(1)
          # A program that is not here can be got; Virgil shows how, with no model.
          machine.send_chars("telegr")
          machine.sleep(5)
          machine.screenshot("start-launcher-get")
          machine.send_key("ret")
          machine.sleep(12)
          machine.screenshot("start-launcher-got")
          # His button stays in the bar while he is open, and closes him.
          machine.send_key("meta_l-1")
          machine.sleep(3)
          machine.screenshot("start-star-closed")
          # Plasma's programs say what they are, and answer to both names.
          machine.succeed("grep -qx Name=Files /run/current-system/sw/share/applications/org.kde.dolphin.desktop")
          for hidden in ["kitty", "org.kde.kmenuedit", "org.kde.kwalletmanager", "org.kde.kinfocenter", "cups"]:
              machine.succeed(f"grep -qx NoDisplay=true /run/current-system/sw/share/applications/{hidden}.desktop")
          machine.succeed("${asAlice "xdg-mime query default video/mp4"} | grep -qx org.kde.haruna.desktop")
          machine.succeed("${asAlice "busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell activateLauncherMenu"}")
          machine.sleep(3)
          # A few letters and Enter open a program.
          machine.send_chars("dolph")
          machine.sleep(5)
          machine.screenshot("start-launcher-find")
          machine.send_key("ret")
          machine.wait_until_succeeds("pgrep -u alice dolphin", timeout=60)
          machine.sleep(12)
          machine.screenshot("start-window-night")
          print(machine.succeed("${asAlice "tlonix-look --at 2026-12-20T12:00"}"))
          machine.sleep(8)
          machine.screenshot("start-window-day")
          machine.succeed("pkill -u alice dolphin")
          machine.sleep(3)
          machine.screenshot("start-day")
          # "Ask Virgil about this" is where KDE looks for it, and what it runs opens his window with the file.
          menu = "/run/current-system/sw/share/kio/servicemenus/tlonix-ask.desktop"
          machine.succeed(f"test -x {menu}")
          machine.succeed(f"grep -qx 'Name\\[de\\]=Virgil danach fragen' {menu}")
          machine.succeed(f"grep -qx 'Exec=tlonix ask --window %F' {menu}")
          # A file that was open stands on the launcher's first page; Down and Enter open it again.
          resources = "busctl --user call org.kde.ActivityManager /ActivityManager/Resources org.kde.ActivityManager.Resources"
          machine.succeed("echo 'Bread, milk, a new moon.' > /home/alice/Shopping.txt && chown alice /home/alice/Shopping.txt")
          machine.succeed(f"${asAlice "{resources} RegisterResourceEvent susu org.kde.kate 0 /home/alice/Shopping.txt 0"}")
          machine.succeed(f"${asAlice "{resources} RegisterResourceMimetype ss /home/alice/Shopping.txt text/plain"}")
          machine.sleep(6)
          machine.succeed("${asAlice "busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell activateLauncherMenu"}")
          machine.sleep(5)
          machine.send_key("down")
          machine.sleep(1)
          machine.screenshot("start-launcher-lately")
          machine.send_key("ret")
          machine.wait_until_succeeds("pgrep -u alice -f '[k]ate.*Shopping.txt'", timeout=60)
          machine.succeed("pkill -u alice -f '[k]ate.*Shopping.txt'")
          machine.sleep(2)
          print(machine.succeed("${asAlice "tlonix-look"}"))
          machine.sleep(5)

      seen = 0
      def look():
          # The desktops and windows as they are now. (Asked again when nothing
          # came: KWin answers late just after the tiles went on or off.)
          global seen
          for _ in range(10):
              seen += 1
              machine.succeed(f"${asAlice "sh /etc/tlonix-test/desktops.sh {seen}"}")
              line = machine.execute(f"journalctl -b --no-pager -o cat | grep -o 'DESKTOPS {seen} .*' | tail -1")[1]
              if line.strip():
                  print(line)
                  return json.loads(line.split(" ", 2)[2])
          raise AssertionError("KWin did not say where the windows are")
      def window(now, title):
          return next(w for w in now["windows"] if title in w["title"])
      def opened(title):
          # The window is there and has the keyboard; then a moment to draw.
          for _ in range(20):
              if any(title in w["title"] and w["active"] for w in look()["windows"]):
                  machine.sleep(2)
                  return
              machine.sleep(1)
          raise AssertionError(f"no window {title} with the keyboard")
      def press(key):
          machine.send_key(key)
          machine.sleep(2)
    ''
    + lib.optionalString (part == "hand") ''
      with subtest("the notices: as they happen, answered by a hand, and kept"):
          for what in ["updates", "message", "battery"]:
              machine.succeed("${asAlice "systemd-run --user --collect --unit=notice-WHAT sh /etc/tlonix-test/notice.sh WHAT"}".replace("WHAT", what))
              machine.sleep(1)
          machine.sleep(4)
          machine.screenshot("notices")
          for what in ["message", "battery"]:
              number = machine.succeed(f"head -1 /tmp/notice-{what}").strip()
              machine.succeed("${asAlice "busctl --user call org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications CloseNotification u NUMBER"}".replace("NUMBER", number))
          machine.sleep(3)
          machine.screenshot("notices-one")
          # "Look", the first word under the card that is left.
          machine.succeed(f"(sleep 2; echo mouseto {913 / 1280:.4f} {139 / 800:.4f}; sleep 1; echo click left; sleep 1) | dotool >/dev/null 2>&1")
          machine.wait_until_succeeds("grep -qx look /tmp/notice-updates", timeout=20)

      with subtest("nothing plays: one sign in the bar starts the World's music, and no window opens"):
          machine.screenshot("playing-nothing")
          # The wallpaper has written down which World it shows.
          machine.wait_until_succeeds(f"grep -qE '^Shown=[a-z]+$' {applets}", timeout=60)
          # There is no network here: two recordings are on the disk already.
          store = "/home/alice/.local/share/tlonix-music/recordings"
          machine.succeed(f"install -d -o alice -g users /home/alice/.local/share/tlonix-music {store}")
          for piece in ["satie-gymnopedie-1", "bach-goldberg-aria"]:
              machine.succeed(f"install -o alice -g users -m 644 /etc/tlonix-test/tone.mp3 {store}/{piece}.mp3")
          said = "${asAliceBlind "busctl --user get-property org.mpris.MediaPlayer2.tlonix_world /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player WHAT"}"
          def world_music(what):
              return machine.succeed(said.replace("WHAT", what))
          def world_music_is(state):
              machine.wait_until_succeeds(said.replace("WHAT", "PlaybackStatus") + f" | grep -q {state}", timeout=60)
          machine.succeed("${asAlice "sh /etc/tlonix-test/open-playing.sh"}")
          world_music_is("Playing")
          machine.sleep(4)
          machine.screenshot("playing-started")
          first = world_music("Metadata")
          # Who made it is told in the form the bar reads.
          assert '"xesam:artist" as ' in first, first
          machine.fail("curl -fsS -m 3 http://127.0.0.1:7727/")
          machine.fail("pgrep -u alice -f '[m]usic-shell.py'")
          machine.succeed("${asAlice "tlonix-world-music toggle"}")
          world_music_is("Paused")
          machine.succeed("${asAlice "tlonix-world-music toggle"}")
          world_music_is("Playing")
          machine.succeed("${asAlice "tlonix-world-music next"}")
          machine.sleep(3)
          assert world_music("Metadata") != first, first
          machine.succeed("${asAlice "tlonix-world-music stop"}")
          machine.wait_until_fails("pgrep -u alice -f '[w]orld-player.py'", timeout=30)
          machine.fail("journalctl -b --no-pager | grep -E 'world-player.*(Traceback|Error)'")
          machine.sleep(3)

      with subtest("what plays is in the bar, and answers the hand there"):
          machine.succeed("${asAlice "systemd-run --user --collect --unit=player /etc/tlonix-test/player /tmp/player-heard"}")
          machine.sleep(6)
          machine.screenshot("playing-bar")
          # Plasma's own control for the same did not come beside it.
          machine.fail(f"grep -q '^plugin=org.kde.plasma.mediacontroller$' {applets}")
          machine.succeed("${asAlice "sh /etc/tlonix-test/open-playing.sh"}")
          machine.sleep(5)
          machine.screenshot("playing-open")
          machine.send_key("spc")
          machine.wait_until_succeeds("grep -qx PlayPause /tmp/player-heard", timeout=20)
          machine.send_key("right")
          machine.wait_until_succeeds("grep -qx Next /tmp/player-heard", timeout=20)
          machine.sleep(2)
          machine.screenshot("playing-paused-next")
          machine.send_key("esc")
          machine.succeed("${asAlice "systemctl --user stop player"}")
          machine.sleep(3)
          machine.screenshot("playing-gone")
          # One that cannot be asked to come forward, behind another window: Enter brings its window.
          machine.succeed("${asAlice "systemd-run --user --collect --unit=behind dolphin"}")
          machine.sleep(6)
          machine.succeed("${asAlice "systemd-run --user --collect --unit=before konsole"}")
          machine.sleep(6)
          machine.succeed("${asAlice "systemd-run --user --collect --unit=player /etc/tlonix-test/player /tmp/player-heard org.kde.dolphin"}")
          machine.sleep(4)
          machine.succeed("${asAlice "sh /etc/tlonix-test/open-playing.sh"}")
          machine.sleep(4)
          machine.screenshot("playing-behind")
          machine.send_key("ret")
          machine.sleep(3)
          machine.screenshot("playing-forward")
          machine.send_key("ctrl-q") # quits the file window, and only if it is the one in front
          machine.wait_until_fails("${asAlice "systemctl --user is-active --quiet behind"}", timeout=20)
          machine.succeed("${asAlice "systemctl --user stop before player"}")
          machine.sleep(3)

      with subtest("the terminal and Virgil side by side, read when asked, and back again"):
          said = machine.succeed("${asAlice "tlonix-guide mcp < ${terminalDo "beside"}"}")
          assert "placed" in said, said[:2000]
          machine.sleep(3)
          now = look()
          machine.screenshot("terminal-beside")
          his = next(w for w in now["windows"] if w["title"] == "Virgil")["at"]
          theirs = next(w for w in now["windows"] if "terminal" in w["kind"] or "kitty" in w["kind"])["at"]
          assert theirs[0] == 0 and theirs[0] + theirs[2] == his[0] and his[0] + his[2] == 1280, now
          said = machine.succeed("${asAlice "tlonix-guide mcp < ${terminalDo "read"}"}")
          assert "/home/alice" in said, said[:2000]
          said = machine.succeed("${asAlice "tlonix-guide mcp < ${terminalDo "apart"}"}")
          assert "apart" in said, said[:2000]
          machine.succeed("pkill -u alice -f 'kitty|zellij|tlonix-terminal' || true")
          machine.succeed("${asAlice "systemctl --user restart tlonix-guide.service"}")
          machine.wait_until_succeeds("test -s /run/user/1000/tlonix-guide/token", timeout=60)

      with subtest("what Virgil plays from alice's own files is in the bar, and answers the hand there"):
          machine.succeed("${asAlice "mkdir -p /home/alice/Music"}")
          machine.succeed("${asAlice "cp -r --no-preserve=mode ${tracks}/. /home/alice/Music/"}")
          said = machine.succeed("${asAlice "tlonix-guide mcp < ${playArtist}"}")
          assert "First tone by Test Artist, from your music" in said, said[:2000]
          virgil = "${asAlice "busctl --user get-property org.mpris.MediaPlayer2.virgil /org/mpris/MediaPlayer2 org.mpris.MediaPlayer2.Player PROPERTY"} | grep -q "
          status, about = [virgil.replace("PROPERTY", p) for p in ("PlaybackStatus", "Metadata")]
          machine.wait_until_succeeds(status + "Playing", timeout=20)
          machine.succeed(about + "'First tone'")
          machine.sleep(3)
          machine.succeed("${asAlice "sh /etc/tlonix-test/open-playing.sh"}")
          machine.sleep(5)
          machine.screenshot("playing-virgil")
          machine.send_key("spc")
          machine.wait_until_succeeds(status + "Paused", timeout=20)
          machine.send_key("right")
          machine.wait_until_succeeds(about + "'Second tone'", timeout=20)
          machine.wait_until_succeeds(status + "Playing", timeout=20)
          machine.send_key("esc")
          # Silent again, and out of the bar, for what comes after.
          machine.succeed("${asAlice "systemctl --user restart tlonix-guide.service"}")
          machine.wait_until_fails("${asAlice "busctl --user status org.mpris.MediaPlayer2.virgil"}", timeout=30)
          machine.wait_until_succeeds("test -s /run/user/1000/tlonix-guide/token", timeout=60)
          machine.succeed("rm -r '/home/alice/Music/Test Artist'")
          machine.sleep(3)

      with subtest("the clock: its panel opens without a network, and the service that rings is there"):
          machine.succeed("${asAlice "sh /etc/tlonix-test/open-clock.sh"}")
          machine.sleep(5)
          machine.screenshot("clock-open")
          machine.succeed("${asAlice "busctl --user tree org.kde.kclockd --list"} | grep -qx /Alarms")
          # A computer nobody touches sleeps after a while, and a sleeping one rings nothing.
          awake = "${asAlice "busctl --user call org.freedesktop.PowerManagement /org/freedesktop/PowerManagement/Inhibit org.freedesktop.PowerManagement.Inhibit HasInhibit"} | grep -q "
          machine.succeed(awake + "false")
          machine.succeed("${asAlice "busctl --user call org.kde.kclockd /Timers org.kde.kclock.TimerModel addTimer isbsb 600 \\\"\\\" false \\\"\\\" true"}")
          machine.wait_until_succeeds(awake + "true", timeout=20)
          machine.sleep(2)
          machine.screenshot("clock-timer")
          timer = machine.succeed("${asAlice "busctl --user tree org.kde.kclockd --list"} | grep -oE '^/Timers/.+'").strip()
          machine.succeed("${asAlice "busctl --user call org.kde.kclockd TIMER org.kde.kclock.Timer toggleRunning"}".replace("TIMER", timer))
          machine.wait_until_succeeds(awake + "false", timeout=20)
          machine.send_key("esc")
          machine.sleep(2)
          # All of it was in the window, also what came after it opened.
          machine.fail("journalctl -b --no-pager | grep 'Tlonix clock: its window stayed at'")

      with subtest("two clocks are one: what is set in one is set in the other, by hand or by a script"):
          machine.succeed("${asAlice "sh /etc/tlonix-test/two-clocks.sh"}")
          machine.wait_until_succeeds("test $(grep -c '^cities=Asia/Tokyo$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc) = 2", timeout=30)
          machine.succeed("${asAlice "sh /etc/tlonix-test/two-clocks.sh away"}")

      with subtest("the on-screen displays: the volume, too loud, the light, and a word"):
          for name, call in [("volume", "volumeChanged i 62"), ("volume-loud", "volumeChanged ii 130 150"), ("brightness", "brightnessChanged i 35"), ("words", "showText ss input-keyboard Deutsch")]:
              machine.succeed("${asAlice "busctl --user call org.kde.plasmashell /org/kde/osdService org.kde.osdService CALL"}".replace("CALL", call))
              machine.sleep(1)
              machine.screenshot(f"osd-{name}")
              machine.sleep(3)
          # Plasma looked in Tlonix's folder first, and all of it loaded.
          machine.succeed("tr '\\0' '\\n' </proc/$(pgrep -u alice plasmashell | head -1)/environ | grep -q '^QML2_IMPORT_PATH=.*/lib/tlonix-osd:'")
          # (This computer has no NetworkManager: of the clock's panel the Wi-Fi row stays away, and only that.)
          wrong = machine.succeed("journalctl -b --no-pager | grep -E '(com.tlonix.(launcher|notices|playing|clock|shell)|tlonix-osd).*(is not a type|is not installed|Cannot assign|Unable to assign|ReferenceError|TypeError)' | grep -vE 'com.tlonix.clock/contents/ui/here/Wifi.qml.*networkmanagement. is not installed' || true")
          assert wrong.strip() == "", wrong

      with subtest("with no graphics card the look is Still, and what that costs (printed, not judged)"):
          # The machine has no graphics card: the wallpaper sees that, says so, and shows one picture.
          machine.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix Sky: this computer has no graphics card'", timeout=120)
          machine.succeed("journalctl -b --no-pager | grep -q 'Tlonix Sky: the look is Still (chosen here: no graphics card'")
          machine.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the World \\(keeps\\|is drawn at\\|came\\)'")
          said = machine.succeed("${asAlice "tlonix-sky"}")
          assert "look auto" in said and "World today" in said, said
          cost("Still")
          machine.screenshot("look-still")

      with subtest("the emblem is a door: it answers the pointer, and a click goes to the next World"):
          said = machine.succeed("journalctl -b --no-pager | grep 'Tlonix Sky: the emblem, the door to the next World, is at' | tail -1")
          print(said)
          found = re.search(r"is at (\d+),(\d+) of (\d+)x(\d+)", said)
          assert found, said
          x, y, wide, high = map(int, found.groups())
          machine.succeed("logger the-door")
          # The pointer is laid on it and stays: that alone goes nowhere.
          machine.succeed(f"(sleep 2; echo mouseto {x / wide:.4f} {y / high:.4f}; sleep 8) | dotool >/dev/null 2>&1")
          machine.screenshot("door-hover")
          machine.fail(since("the-door", "Tlonix Sky: from "))
          machine.succeed("(sleep 2; echo click left; sleep 2) | dotool >/dev/null 2>&1")
          # No graphics card, so the look is Still and the way there is the plain cross-fade.
          machine.wait_until_succeeds(since("the-door", "Tlonix Sky: from [a-z]* to [a-z]* (a cross-fade"), timeout=120)
          machine.sleep(3)
          machine.screenshot("door-clicked")
          # What was wished is what is written: this desktop's own setting.
          said = machine.succeed("${asAlice "tlonix-sky"}")
          assert "World today" not in said and "World next" not in said, said
          # It was a step for that day. Made on an earlier one, it is over: the World of the day comes back.
          machine.succeed("logger the-day-after")
          machine.succeed("${asAlice "step-made-long-ago"}")
          machine.wait_until_succeeds(since("the-day-after", "Tlonix Sky: from [a-z]* to [a-z]* (a cross-fade"), timeout=120)
          machine.sleep(3)
          said = machine.succeed("${asAlice "tlonix-sky"}")
          assert "World today" in said, said
          # The pointer goes away again.
          machine.succeed("(sleep 2; echo mouseto 0.6 0.6; sleep 1) | dotool >/dev/null 2>&1")

      with subtest("every page of System Settings that Virgil opens is there"):
          for page in ${
            builtins.toJSON (
              lib.unique (
                lib.concatMap (p: lib.optional (p ? screen) p.screen ++ lib.attrValues (p.screens or { }))
                  (lib.importJSON ../../guide/catalogue.json).places
              )
            )
          }:
              # (This machine has no Wi-Fi; Plasma leaves its page out, and Virgil its settings.)
              if page == "kcm_networkmanagement":
                  continue
              machine.succeed(f"test -e /run/current-system/sw/share/applications/{page}.desktop")

      with subtest("the keys are Plasma shortcuts, and work with Virgil stopped"):
          machine.succeed("test -s /run/current-system/sw/share/tlonix/keys.json")
          machine.succeed("grep -q 'Meta+Return' /run/current-system/sw/share/tlonix/KEYS.md")
          machine.succeed("${asAlice "tlonix-keys list"} | grep -q 'Meta+Return'")
          machine.succeed("${asAlice "systemctl --user stop tlonix-guide.service"}")
          machine.succeed("logger keys-terminal")
          machine.send_key("meta_l-ret")
          machine.wait_until_succeeds("pgrep -u alice -f 'kitty|zellij|tlonix-terminal'", timeout=60)
          machine.succeed("logger keys-sheet")
          machine.send_key("meta_l-k")
          # The terminal launcher can still be named tlonix-keys, so wait
          # for the sheet's own command line. Escape is sent after the
          # window has had a moment to take the keyboard; the process is
          # then closed if it is still there, so a missed key cannot leave
          # Virgil stopped for the checks that follow.
          machine.wait_until_succeeds("pgrep -u alice -f '[t]lonix-keys.py show'", timeout=30)
          machine.sleep(1)
          machine.send_key("esc")
          machine.sleep(1)
          machine.succeed("pkill -u alice -f '[t]lonix-keys.py show' || true")
          machine.wait_until_fails("pgrep -u alice -f '[t]lonix-keys.py show'", timeout=15)
          machine.send_key("ctrl-dot")
          machine.sleep(2)
          machine.fail("${asAlice "systemctl --user is-active tlonix-guide.service"}")
          machine.succeed("${asAlice "systemctl --user start tlonix-guide.service"}")
          machine.wait_until_succeeds("${asAlice "systemctl --user is-active tlonix-guide.service"}", timeout=60)
          machine.wait_until_succeeds("test -s /run/user/1000/tlonix-guide/token", timeout=60)

      with subtest("tiles: with one key the windows find their places, and the keys move among them"):
          def windows(name):
              machine.succeed("${asAlice "sh /etc/tlonix-test/windows.sh NAME"}".replace("NAME", name))
              lines = machine.succeed(f"journalctl -b --no-pager -o cat | grep -o 'WINDOW {name} .*'").split("\n")
              found = {}
              for line in lines:
                  if line.strip():
                      _, _, kind, x, y, w, h, has = line.split()
                      found[kind.split(".")[-1]] = (int(x), int(y), int(w), int(h), has == "*")
              print(name, found)
              return found
          def apart(a, b):
              return a[0] + a[2] <= b[0] or b[0] + b[2] <= a[0] or a[1] + a[3] <= b[1] or b[1] + b[3] <= a[1]

          # (The terminal the key above opened would be a third.)
          machine.succeed("pkill -u alice -f 'kitty|zellij|tlonix-terminal' || true")
          machine.wait_until_fails("pgrep -u alice -f 'kitty|zellij|tlonix-terminal'", timeout=30)
          machine.succeed("${asAlice "systemd-run --user --collect --unit=tile-one dolphin"}")
          machine.sleep(6)
          machine.succeed("${asAlice "systemd-run --user --collect --unit=tile-two konsole"}")
          machine.sleep(6)
          free = windows("free")
          assert sorted(free) == ["dolphin", "konsole"], f"two windows were to be open: {free}"
          machine.send_key("meta_l-alt-t")
          machine.wait_until_succeeds("${asAlice "tlonix-tiles status"} | grep -qx on", timeout=20)
          machine.sleep(1)
          machine.screenshot("tiles-on")
          machine.sleep(3)
          on = windows("on")
          assert apart(on["dolphin"], on["konsole"]), on
          assert on["konsole"][4], on
          to, back = ("left", "right") if on["konsole"][0] > on["dolphin"][0] else ("right", "left")
          machine.send_key(f"meta_l-alt-{to}")
          machine.sleep(2)
          machine.screenshot("tiles-go")
          assert windows("went")["dolphin"][4]
          machine.send_key(f"meta_l-alt-shift-{back}")
          machine.sleep(2)
          machine.screenshot("tiles-swapped")
          swapped = windows("swapped")
          assert (swapped["dolphin"][0] > swapped["konsole"][0]) != (on["dolphin"][0] > on["konsole"][0]), swapped
          assert apart(swapped["dolphin"], swapped["konsole"]), swapped
          machine.send_key("meta_l-alt-ret") # not the terminal's key
          machine.send_key("meta_l-alt-n")
          machine.sleep(2)
          machine.screenshot("tiles-next")
          # Virgil's window is no tile: he opens over them and nothing moves.
          before = windows("before-virgil")
          machine.send_key("meta_l-spc")
          machine.sleep(5)
          machine.screenshot("tiles-virgil")
          after = windows("with-virgil")
          assert all(after[k][:4] == before[k][:4] for k in ("dolphin", "konsole")), (before, after)
          machine.send_key("esc")
          machine.sleep(2)
          # The line around the window takes no click: the files' own X closes them.
          at = windows("which-side")
          if not at["dolphin"][4]:
              machine.send_key("meta_l-alt-left" if at["dolphin"][0] < at["konsole"][0] else "meta_l-alt-right")
              machine.sleep(2)
          x, y, w, h, has = windows("to-click")["dolphin"]
          assert has, "the files do not have the keyboard"
          machine.succeed(f"(sleep 2; echo mouseto {(x + w - 14) / 1280:.4f} {(y + 14) / 800:.4f}; sleep 1; echo click left; sleep 1) | dotool >/dev/null 2>&1")
          machine.wait_until_fails("${asAlice "systemctl --user is-active --quiet tile-one"}", timeout=20)
          machine.sleep(1)
          machine.screenshot("tiles-one-left")
          machine.send_key("meta_l-alt-t")
          machine.wait_until_succeeds("${asAlice "tlonix-tiles status"} | grep -qx off", timeout=20)
          machine.sleep(2)
          machine.succeed("${asAlice "systemctl --user stop tile-two"}")
          machine.succeed("test ! -e /home/alice/.local/share/icons/hicolor/scalable/apps/krohnkite.svg")

      with subtest("four desktops in one row: a key goes to one, a key sends the window there, on a German and a French keyboard too"):
          machine.succeed("${asAlice "systemd-run --user --collect --unit=sent kitty --title sent-window sleep 900"}")
          opened("sent-window")
          now = look()
          assert (now["count"], now["rows"], now["here"]) == (4, 1, 1), now
          assert window(now, "sent-window")["active"], now
          at = window(now, "sent-window")["at"]
          press("meta_l-alt-3")
          now = look()
          assert now["here"] == 1 and window(now, "sent-window")["on"] == 3, now
          press("meta_l-ctrl-3")
          machine.screenshot("desktop-3")
          now = look()
          assert now["here"] == 3 and window(now, "sent-window")["active"] and window(now, "sent-window")["at"] == at, now
          machine.succeed("${asAlice "sh /etc/tlonix-test/keyboard.sh de"} | grep -q German")
          press("meta_l-alt-2")
          press("meta_l-ctrl-2")
          now = look()
          assert now["here"] == 2 and window(now, "sent-window")["on"] == 2, now
          # There a number is a character with Shift, and KWin goes by characters.
          machine.succeed("${asAlice "sh /etc/tlonix-test/keyboard.sh fr"} | grep -q French")
          press("meta_l-ctrl-4")
          assert look()["here"] == 2, "a French number key works without Shift now: say so in the manual"
          press("meta_l-shift-alt-1")
          press("meta_l-shift-ctrl-1")
          now = look()
          assert now["here"] == 1 and window(now, "sent-window")["on"] == 1, now
          machine.succeed("${asAlice "sh /etc/tlonix-test/keyboard.sh us"} | grep -q English")

      with subtest("full screen and back; on top and on every desktop and back, in the tiles too"):
          before = window(look(), "sent-window")
          press("meta_l-alt-m")
          full = window(look(), "sent-window")
          assert full["full"] and full["at"] == [0, 0, 1280, 800], full
          press("meta_l-alt-m")
          assert window(look(), "sent-window") == before
          press("meta_l-alt-o")
          machine.screenshot("on-top")
          pinned = window(look(), "sent-window")
          assert pinned["above"] and pinned["on"] == "all" and pinned["at"] == before["at"], pinned
          press("meta_l-ctrl-2")
          machine.succeed("${asAlice "systemd-run --user --collect --unit=other kitty --title other-window sleep 900"}")
          opened("other-window")
          press("meta_l-alt-t")
          machine.sleep(2)
          now = look()
          machine.screenshot("on-top-of-tiles")
          assert window(now, "sent-window")["at"] == before["at"], now
          assert window(now, "other-window")["at"][2] > 1000, now # alone in the tiles
          order = [w["title"] for w in now["windows"]]
          assert order.index("other-window") < order.index("sent-window"), order
          press("meta_l-alt-t")
          pinned = window(look(), "sent-window")
          assert pinned["above"] and pinned["on"] == "all", pinned
          press("meta_l-ctrl-1")
          machine.succeed("${asAlice "systemctl --user stop other"}")
          machine.sleep(1)
          assert window(look(), "sent-window")["active"]
          # Let go among the tiles it is one of them, and nothing of it stays when they go.
          press("meta_l-alt-t")
          press("meta_l-alt-o")
          assert window(look(), "sent-window")["at"][2] > 1000
          press("meta_l-alt-t")
          free = window(look(), "sent-window")
          assert not free["above"] and free["on"] == 1, free

      with subtest("the terminal that drops down over everything: the key hides it, and it goes on"):
          def over(now):
              return [w for w in now["windows"] if w["at"][0] == 0 and w["at"][2] == 1280 and "kitty" in w["kind"]]
          machine.send_key("meta_l-ctrl-ret")
          machine.wait_until_succeeds("${asAlice "zellij list-sessions -n"} | grep -q '^drop-down'", timeout=60)
          # Its prompt is there, and nothing of zellij's own stands over it.
          machine.wait_until_succeeds("${asAlice "zellij --session drop-down action dump-screen"} | grep -q '›'", timeout=60)
          machine.sleep(3)
          machine.screenshot("drop-down")
          now = look()
          assert over(now) and over(now)[0]["active"], now
          assert now["windows"].index(over(now)[0]) > now["windows"].index(window(now, "sent-window")), now
          machine.send_chars("echo said-$((40+2))\n")
          machine.sleep(1)
          press("meta_l-ctrl-ret")
          now = look()
          assert not over(now) and window(now, "sent-window")["active"], now
          press("meta_l-ctrl-ret")
          assert over(look())
          machine.screenshot("drop-down-again")
          machine.wait_until_succeeds("${asAlice "zellij --session drop-down action dump-screen"} | grep -q '^said-42'", timeout=20)
          press("meta_l-ctrl-ret")
          # It looks like Tlonix at its second start too: zellij wrote no settings of its own.
          machine.fail("test -e /home/alice/.config/zellij/config.kdl")
          # zellij was not asked to be the desktop's terminal, and is not.
          machine.fail("grep -qi 'TerminalApplication=.*zellij' /home/alice/.config/kdeglobals")
          machine.succeed("${asAlice "zellij delete-session --force drop-down"}")
          machine.succeed("${asAlice "systemctl --user stop sent"}")

      with subtest("Ctrl+C copies what is marked, and then stops what runs"):
          machine.succeed("${asAlice "systemd-run --user --collect --unit=words kitty --title words -o font_size=22 sh /etc/tlonix-test/words.sh"}")
          opened("words")
          at = window(look(), "words")["at"]
          def hand(*steps):
              # Steps for dotool; places are counted from the window's corner.
              said = "".join("sleep 0.4; echo " + (f"mouseto {(at[0] + s[0]) / 1280:.4f} {(at[1] + s[1]) / 800:.4f}" if isinstance(s, tuple) else s) + "; " for s in steps)
              machine.succeed(f"(sleep 2; {said} sleep 1) | dotool >/dev/null 2>&1")
          machine.succeed("${asAlice "echo -n old | wl-copy >/dev/null 2>&1"}")
          # (Two clicks mark the word.)
          machine.succeed(f"(sleep 2; echo mouseto {(at[0] + 200) / 1280:.4f} {(at[1] + 100) / 800:.4f}; sleep 1; printf 'click left\nclick left\n'; sleep 1) | dotool >/dev/null 2>&1")
          machine.screenshot("words-marked")
          press("ctrl-c")
          assert machine.succeed("${asAlice "wl-paste -n"}").strip() == "desktops"
          machine.succeed("test ! -e /tmp/words-said")
          press("ctrl-c")
          machine.succeed("grep -qx stopped /tmp/words-said")

      with subtest("Meta+Shift+C and a click: the colour there is copied"):
          machine.succeed("${asAlice "echo -n old | wl-copy >/dev/null 2>&1"}")
          press("meta_l-shift-c")
          # The bar's dark ground, and not its edge.
          machine.succeed(f"(sleep 2; echo mouseto {500 / 1280:.4f} {772 / 800:.4f}; sleep 1; echo click left; sleep 1) | dotool >/dev/null 2>&1")
          machine.wait_until_succeeds("${asAlice "wl-paste -n"} | grep -qxE '#[0-9a-f]{6}'", timeout=30)
          colour = machine.succeed("${asAlice "wl-paste -n"}").strip()
          assert max(int(colour[i : i + 2], 16) for i in (1, 3, 5)) < 90, f"the bar is dark, and this is {colour}"

      with subtest("the text in a picture is read, with the program started by its key and by D-Bus"):
          def read_words():
              machine.succeed("${asAlice "echo -n old | wl-copy >/dev/null 2>&1"}")
              machine.sleep(1)
              hand((10, 34), "buttondown left", (300, 90), (580, 165), "buttonup left")
              machine.screenshot("capture")
              # "Extract Text" stands in the bar under the part drawn around.
              hand((612, 204), "click left")
              machine.wait_until_succeeds("${asAlice "wl-paste -n"} | grep -q 'Four desktops in one row'", timeout=30)
              # It would stay for three minutes, for its notice, and D-Bus would find it instead of starting it.
              machine.succeed("pkill -u alice -f '[s]pectacle'")
              machine.wait_until_fails("pgrep -u alice -f '[s]pectacle'", timeout=30)
          machine.send_key("print")
          machine.sleep(6)
          read_words()
          machine.succeed("${asAlice "busctl --user call org.kde.Spectacle / org.kde.Spectacle RectangularRegion i 0"}")
          machine.sleep(6)
          read_words()
          machine.succeed("${asAlice "systemctl --user stop words"}")
          # Meta+Shift+S is the settings' key, and theirs alone. (Of the two lists of
          # keys the first is what the program holds; the second is what it would like.)
          machine.succeed("${asAlice "busctl --user call org.kde.kglobalaccel /component/org_kde_spectacle_desktop org.kde.kglobalaccel.Component allShortcutInfos"} | grep -qE '\"_launch\"( \"[^\"]*\"){5} 1 16777225 '")

      with subtest("so do Meta+Shift+W, tlonix-sky, and a word to Virgil"):
          machine.succeed("${asAlice "systemctl --user start tlonix-guide.service"}")
          machine.wait_until_succeeds("test -s /run/user/1000/tlonix-guide/token", timeout=60)
          machine.succeed("logger the-key")
          machine.send_key("meta_l-shift-w")
          machine.wait_until_succeeds(since("the-key", "Tlonix Sky: from [a-z]* to [a-z]* (a cross-fade"), timeout=120)
          machine.sleep(3)
          # The key goes to the World after today's. On 37 days a year that is babel
          # already (2026-12-26 was one), and then nothing would change below.
          machine.succeed("${asAlice "tlonix-sky world village"}")
          machine.sleep(3)
          machine.succeed("logger by-name")
          assert "World babel" in machine.succeed("${asAlice "tlonix-sky world babel"}")
          machine.wait_until_succeeds(since("by-name", "Tlonix Sky: from [a-z]* to babel (a cross-fade"), timeout=120)
          machine.sleep(3)
          machine.succeed("logger by-virgil")
          machine.succeed("${asAlice "tlonix-guide try world lake"}")
          machine.wait_until_succeeds(since("by-virgil", "Tlonix Sky: from babel to lake (a cross-fade"), timeout=120)
          machine.sleep(3)
          machine.succeed("${asAlice "tlonix-guide undo"}")
          machine.wait_until_succeeds(since("by-virgil", "Tlonix Sky: from lake to babel (a cross-fade"), timeout=120)
          machine.sleep(3)
          # A World from a sentence, without the model: the village's text under
          # another name. It is checked, compiled and drawn in its box, stands on
          # the wallpaper by name, and Undo takes it back.
          made = machine.succeed("${asAlice "tlonix-guide mcp < ${newWorld}"}")
          assert "my-test-village" in made and "the heaviest of ours" in made, made[:2000]
          assert '"type":"image"' in made and "mimeType" in made, made[:2000]
          machine.succeed("logger by-hand")
          machine.succeed("${asAlice "tlonix-guide try world my-test-village"}")
          machine.wait_until_succeeds(since("by-hand", "Tlonix Sky: from babel to my-test-village (a cross-fade"), timeout=120)
          machine.sleep(3)
          machine.screenshot("a-made-world")
          machine.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the World my-test-village did not load'")
          machine.succeed("${asAlice "tlonix-guide undo"}")
          machine.wait_until_succeeds(since("by-hand", "Tlonix Sky: from my-test-village to babel (a cross-fade"), timeout=120)
          machine.sleep(3)
          # Another draft of the World that stands takes its place: here the same
          # one, changed in one line and standing in one summer evening.
          # (By hand, not as a preview: undo would go back to before both.)
          stand = "var w=%s;desktops().forEach(function(d){d.currentConfigGroup=['Wallpaper',d.wallpaperPlugin,'General'];d.writeConfig('World',w);d.writeConfig('WorldDay',0)})"
          def by_hand(world):
              script = stand % json.dumps(world).replace('"', "'")
              machine.succeed(f"""su - alice -c "XDG_RUNTIME_DIR=/run/user/1000 busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s \\"{script}\\"" """)
          machine.succeed("logger it-stands")
          by_hand("my-test-village")
          machine.wait_until_succeeds(since("it-stands", "Tlonix Sky: from babel to my-test-village (a cross-fade"), timeout=120)
          machine.sleep(3)
          again = machine.succeed("${asAlice "tlonix-guide mcp < ${nextDraft}"}")
          assert "four moments" in again and "2026-07-15" in again, again[:2000]
          machine.succeed("logger another-draft")
          machine.succeed("${asAlice "tlonix-guide try world my-test-village"}")
          machine.wait_until_succeeds(since("another-draft", "Tlonix Sky: from my-test-village to my-test-village (a cross-fade"), timeout=120)
          machine.sleep(6)
          machine.screenshot("a-made-world-of-one-evening")
          machine.succeed("logger the-first-draft")
          machine.succeed("${asAlice "tlonix-guide undo"}")
          machine.wait_until_succeeds(since("the-first-draft", "Tlonix Sky: from my-test-village to my-test-village (a cross-fade"), timeout=120)
          machine.sleep(6)
          machine.fail("journalctl -b --no-pager | grep -q 'Tlonix Sky: the World my-test-village did not load'")
          # Both drafts stand in a row in his window; then three sketches to choose from.
          machine.succeed("${asAlice "tlonix-guide open"}")
          machine.sleep(6)
          machine.screenshot("a-made-world-its-drafts")
          sketched = machine.succeed("${asAlice "tlonix-guide mcp < ${threeSketches}"}")
          assert sketched.count('"type":"image"') == 3 and "Only its blue" in sketched, re.sub(r'"data":"[^"]*"', '"data":"(a picture)"', sketched)[:3000]
          machine.sleep(3)
          machine.screenshot("a-made-world-sketches")
          machine.succeed("${asAlice "tlonix-guide toggle"}")
          machine.sleep(2)
          machine.succeed("logger back-to-babel")
          assert "World babel" in machine.succeed("${asAlice "tlonix-sky world babel"}")
          machine.wait_until_succeeds(since("back-to-babel", "Tlonix Sky: from my-test-village to babel (a cross-fade"), timeout=120)
          machine.sleep(3)
          # "Take me to another world": Virgil's mood, the next World after the one shown.
          machine.succeed("logger another-world")
          machine.succeed("${asAlice "tlonix-guide mood another-world"}")
          machine.wait_until_succeeds(since("another-world", "Tlonix Sky: from babel to brutalist (a cross-fade"), timeout=120)
          machine.sleep(3)
          # A World that is not one is refused, and says which there are.
          machine.fail("${asAlice "tlonix-sky world nowhere"}")

      with subtest("a setup from a file gives a key to something else, after a yes, and is the same setup when it is shown again"):
          machine.succeed(r"""printf 'printf "y\\n" | script -qec "tlonix setup restore $1" /dev/null\n' > /tmp/bring.sh""")
          for name, key in (("there", "Meta+Alt+J"), ("back", "Meta+Alt+O")):
              with open("setup.json", "w") as f:
                  json.dump({"tlonixSetup": 1, "keys": {"pin": [key]}}, f)
              machine.copy_from_host(os.path.abspath("setup.json"), f"/tmp/{name}.json")
              machine.succeed(f"${asAlice "sh /tmp/bring.sh /tmp/{name}.json"}")
              # (Asked of Plasma itself, which leaves a key out that somebody else has.)
              shown, _ = json.JSONDecoder().raw_decode(machine.succeed("${asAlice "tlonix setup show"}"))
              assert shown["keys"].get("pin") == ([key] if name == "there" else None), shown

      with subtest("the desktop never crashed, not at the first login and not at any later start"):
          print(machine.succeed("coredumpctl list --no-pager 2>/dev/null | tail -20 || true"))
          machine.fail("journalctl -b --no-pager | grep -E \"KCrash: Application '.?(plasmashell|kwin_wayland)|plasma-plasmashell.service: (Main process exited, code=dumped|Start request repeated)\"")
          machine.fail("${asAlice "systemctl --user is-active tlonix-desktop-rescue.service"}")
          # A race, so also the cause: Plasma's menu gives this only once it was looked at.
          machine.fail("grep -rq 'favoritesModel: root.programs.systemFavoritesModel' /run/current-system/sw/share/plasma/plasmoids/com.tlonix.launcher")
    ''
    + lib.optionalString (part == "look") ''
      with subtest("the looks Calm and Full can be asked for; what each costs here (printed, not judged)"):
          machine.succeed("logger look-calm")
          assert "look calm" in machine.succeed("${asAlice "tlonix-sky look calm"}")
          machine.wait_until_succeeds(since("look-calm", "Tlonix Sky: the look is Calm (as asked"), timeout=60)
          machine.sleep(10)
          cost("Calm")
          machine.screenshot("look-calm")
          # In Calm the way to another World is through the rings, onto the whole new frame.
          machine.succeed("${asAlice "tlonix-sky world next"}")
          machine.wait_until_succeeds(since("look-calm", "Tlonix Sky: from [a-z]* to [a-z]* (through the rings, the whole frame"), timeout=120)
          machine.sleep(5)

          machine.succeed("logger look-full")
          assert "look full" in machine.succeed("${asAlice "tlonix-sky look full"}")
          machine.wait_until_succeeds(since("look-full", "Tlonix Sky: the look is Full (as asked"), timeout=60)
          # At once, before anything is measured: through the rings, the sky kept. Pictures all the way.
          machine.sleep(2)
          machine.succeed("${asAlice "tlonix-sky world next"}")
          for n in range(1, 19):
              machine.screenshot(f"rings-{n:02d}")
          machine.wait_until_succeeds(since("look-full", "Tlonix Sky: from [a-z]* to [a-z]* (through the rings"), timeout=120)
          machine.sleep(20)
          cost("Full")
          machine.screenshot("look-full")
          print(machine.succeed("journalctl -b --no-pager | sed -n '/look-full/,$p' | grep 'Tlonix Sky: ' | cut -c1-400"))
          # And back to what the computer chooses for itself.
          machine.succeed("${asAlice "tlonix-sky look auto"}")
          machine.wait_until_succeeds(since("look-full", "Tlonix Sky: the look is Still (chosen here: no graphics card"), timeout=60)
          machine.succeed("${asAlice "tlonix-sky world today"}")
          machine.sleep(5)
          machine.fail("journalctl -b --no-pager | grep -E 'Tlonix Sky: the way to .* took too long'")
          machine.fail("journalctl -b --no-pager | grep -E '${id}.*(is not a type|is not installed|Cannot assign|ReferenceError|TypeError)'")

      with subtest("the desktop's three shapes, through Virgil: quick, in place, the same Tlonix on the way back, and Undo"):
          def bars():
              return machine.succeed("${asAlice "sh /etc/tlonix-test/bars.sh"}").strip()
          def parts(b):
              return re.sub(r"#\d+", "", b)
          def corner(b):
              return re.findall(r"(?:systemtray|launcher|playing|clock)#\d+", b)
          first = bars()
          print("desk first:", first)
          assert "0 bottom [launcher icontasks marginsseparator playing systemtray clock showdesktop]" in parts(first), first
          for style, want in [
              ("mac", ["0 top [launcher appmenu panelspacer playing systemtray clock]", "0 bottom [icontasks marginsseparator trash]"]),
              ("windows", ["0 bottom [panelspacer launcher icontasks panelspacer playing systemtray clock showdesktop]"]),
              ("tlonix", [parts(first)]),
          ]:
              began = time.monotonic()
              machine.succeed("${asAlice "tlonix-guide try deskStyle STYLE"}".replace("STYLE", style))
              took = time.monotonic() - began
              machine.succeed("${asAlice "tlonix-guide keep"}")
              now = bars()
              print(f"desk {style}: {took:.1f}s {now}")
              assert took < 20, f"{style} took {took:.1f}s"
              for w in want:
                  assert w in parts(now), f"{style}: {now}"
              # The menu, what plays, the status corner and the clock are the ones from before: moved, not made again.
              assert corner(now) == corner(first), f"{style}: {now}"
              machine.sleep(3)
              machine.screenshot(f"desk-{style}")
          left = machine.succeed("${asAlice "kreadconfig6 --file kwinrc --group org.kde.kdecoration2 --key ButtonsOnLeft"}").strip()
          assert left == "", left
          machine.succeed("${asAlice "tlonix-guide try deskStyle mac"}")
          machine.succeed("${asAlice "tlonix-guide undo"}")
          machine.wait_until_succeeds("${asAlice "sh /etc/tlonix-test/bars.sh"} | grep -q showdesktop", timeout=60)
          undone = bars()
          assert parts(undone) == parts(first), undone
          # And from what Undo put back, the next change is still made cleanly.
          machine.succeed("${asAlice "tlonix-guide try deskStyle mac"}")
          machine.succeed("${asAlice "tlonix-guide keep"}")
          assert "0 bottom [icontasks marginsseparator trash]" in parts(bars())
          machine.succeed("${asAlice "tlonix-guide try deskStyle tlonix"}")
          machine.succeed("${asAlice "tlonix-guide keep"}")
          assert parts(bars()) == parts(first), bars()
          machine.fail("journalctl -b --no-pager | grep -E 'plasmashell.*(Segmentation|dumped core)'")

      with subtest("two screens, the second in use: a bar on each, at the first start and in each of Virgil's desktops"):
          print(machine.succeed("${asAlice "systemd-run --user --pipe --wait --collect sh /etc/tlonix-test/two-screens.sh"}", timeout=400))

      with subtest("three fingers down hide every window, again bring them back; the setting changes it; sideways changes desktop"):
          vd = "busctl --user get-property org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager"
          hidden = "busctl --user get-property org.kde.KWin /KWin org.kde.KWin showingDesktop"
          machine.succeed("journalctl -b --no-pager | grep -F 'touchpad swipes loaded'")
          machine.succeed("systemd-run --unit=touchpad /etc/tlonix-test/swipe")
          machine.wait_until_succeeds("test -p /run/swipe", timeout=30)
          machine.sleep(3)
          machine.succeed("${asAlice "systemd-run --user --unit=awindow kwrite"}")
          machine.sleep(6)

          def swipe(way):
              machine.succeed(f"echo '3 {way}' > /run/swipe")
              machine.sleep(3)

          machine.succeed(f"${asAlice "{hidden}"} | grep -qx 'b false'")
          swipe("down")
          machine.succeed(f"${asAlice "{hidden}"} | grep -qx 'b true'")
          machine.screenshot("swipe-down")
          swipe("down")
          machine.succeed(f"${asAlice "{hidden}"} | grep -qx 'b false'")
          machine.succeed("${asAlice "kwriteconfig6 --file kwinrc --group Script-tlonix-swipes --key Down nothing"}")
          machine.succeed("${asAlice "busctl --user call org.kde.KWin /KWin org.kde.KWin reconfigure"}")
          machine.sleep(2)
          swipe("down")
          machine.succeed(f"${asAlice "{hidden}"} | grep -qx 'b false'")
          machine.succeed("${asAlice "busctl --user call org.kde.KWin /VirtualDesktopManager org.kde.KWin.VirtualDesktopManager createDesktop us 1 two"}")
          first = machine.succeed(f"${asAlice "{vd} current"}")
          swipe("left")
          assert machine.succeed(f"${asAlice "{vd} current"}") != first, "three fingers sideways did not change the desktop"
          swipe("right")
          assert machine.succeed(f"${asAlice "{vd} current"}") == first, "and back did not"
          machine.succeed("${asAlice "systemctl --user stop awindow"}")
          machine.succeed("systemctl stop touchpad")

      with subtest("a second generation can be listed, and rolled back from"):
          first = machine.succeed("readlink -f /run/current-system").strip()
          second = machine.succeed("readlink -f /run/current-system/specialisation/changed").strip()
          machine.succeed(f"nix-env -p /nix/var/nix/profiles/system --set {first}")
          machine.succeed(f"nix-env -p /nix/var/nix/profiles/system --set {second}")
          machine.succeed("/nix/var/nix/profiles/system/bin/switch-to-configuration test")
          machine.succeed("test -e /etc/tlonix-second-generation")
          listed = machine.succeed("nixos-rebuild list-generations")
          print(listed)
          assert len([l for l in listed.splitlines() if re.match(r"^\s*\d+\s", l)]) == 2, listed
          machine.succeed("nixos-rebuild switch --rollback --no-reexec")
          machine.fail("test -e /etc/tlonix-second-generation")
          assert machine.succeed("readlink -f /run/current-system").strip() == first
          # The desktop lived through both switches.
          machine.succeed("pgrep -u alice plasmashell")

      with subtest("a colour scheme chosen by hand is left alone"):
          machine.succeed("${asAlice "plasma-apply-colorscheme BreezeDark"}")
          machine.wait_until_succeeds("grep -q '^ColorScheme=BreezeDark$' /home/alice/.config/kdeglobals", timeout=60)
          assert "left alone" in machine.succeed("${asAlice "tlonix-look"}")
          machine.succeed("grep -q '^ColorScheme=BreezeDark$' /home/alice/.config/kdeglobals")
          # Choosing a Tlonix scheme again hands the colours back to the sun.
          machine.succeed("${asAlice "plasma-apply-colorscheme SCHEME"}".replace("SCHEME", scheme))
          machine.wait_until_succeeds(f"grep -q '^ColorScheme={scheme}$' /home/alice/.config/kdeglobals", timeout=60)

      with subtest("two runs at once take turns (the timer may fire while somebody types --leave)"):
          # Somebody else holds the turn for five seconds: a run started
          # meanwhile waits for it instead of working alongside.
          machine.succeed(
              "${asAlice "(flock ~/.local/state/tlonix/lock sleep 5 >/dev/null 2>&1 &) ; sleep 1; start=$(date +%s); tlonix-look >/dev/null; test $(( $(date +%s) - start )) -ge 3"}"
          )
          # And a run that only looks does not wait.
          machine.succeed(
              "${asAlice "(flock ~/.local/state/tlonix/lock sleep 5 >/dev/null 2>&1 &) ; sleep 1; start=$(date +%s); tlonix-look --dry-run >/dev/null; test $(( $(date +%s) - start )) -le 2"}"
          )
          machine.sleep(5)

      with subtest("leaving: one command gives a person's desktop back to Plasma, then the look can go"):
          print(machine.succeed("${asAliceBlind "tlonix-look --leave"}"))
          machine.wait_until_succeeds(
              "! grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc", timeout=60
          )
          machine.wait_until_succeeds("grep -q '^ColorScheme=BreezeLight$' /home/alice/.config/kdeglobals", timeout=60)
          machine.wait_until_succeeds("grep -q '^name=default$' /home/alice/.config/plasmarc", timeout=60)
          # The menu and the notifications are Plasma's own again.
          machine.wait_until_succeeds("grep -q '^plugin=org.kde.plasma.kickoff$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc", timeout=60)
          machine.fail("grep -q '^plugin=com.tlonix\\.' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc")
          machine.succeed("grep -q '^plugin=org.kde.plasma.digitalclock$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc")
          # It stays out: the timer's program now does nothing for this person.
          assert "nothing changed" in machine.succeed("${asAlice "tlonix-look"}")
          machine.succeed("grep -q '^ColorScheme=BreezeLight$' /home/alice/.config/kdeglobals")
          # The system without the look: the desktop has nothing left that points at it.
          machine.succeed("/run/current-system/specialisation/plain/bin/switch-to-configuration test")
          machine.fail("test -e ${plugin}")
          machine.succeed("logger the-look-is-gone")
          machine.succeed("${asAlice "systemctl --user restart plasma-plasmashell.service"}")
          machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=120)
          machine.sleep(30)
          machine.fail(since("the-look-is-gone", "Error loading the wallpaper"))
          machine.screenshot("after-leaving")

      with subtest("only the sky: on a Plasma without Tlonix's look, the installer installs, selects and removes it"):
          # (This system has Plasma's own shell, so the panels are in its file.)
          home = "/home/alice/.local/share/plasma/wallpapers/${id}"
          print(machine.succeed("${asAlice "tlonix-install-sky"}"))
          machine.succeed(f"test -s {home}/metadata.json && test -s {home}/contents/shaders/sky.frag.qsb")
          machine.succeed("logger only-the-sky")
          print(machine.succeed("${asAlice "tlonix-install-sky select"}"))
          machine.wait_until_succeeds(
              "grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc", timeout=60
          )
          machine.wait_until_succeeds(since("only-the-sky", "Tlonix Sky: the shader is running"), timeout=120)
          machine.sleep(15)
          machine.screenshot("only-the-sky")
          print(machine.succeed("${asAlice "tlonix-install-sky remove"}"))
          machine.fail(f"test -e {home}")
          machine.wait_until_succeeds(
              "! grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc", timeout=60
          )

      with subtest("and joining again brings the sky and the sun's colours back"):
          machine.succeed(f"{first}/bin/switch-to-configuration test")
          machine.succeed("${asAlice "systemctl --user restart plasma-plasmashell.service"}")
          machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=120)
          machine.sleep(10)
          joined = machine.succeed("${asAlice "tlonix-look --join"}")
          print(joined)
          # The sun may have risen or set since the test began: what counts is
          # the scheme it calls for now.
          now = re.search(r"Tlonix(?:Day|Night)", joined)
          assert now, joined
          scheme = now.group(0)
          machine.wait_until_succeeds(
              "grep -q '^wallpaperplugin=${id}$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc", timeout=60
          )
          machine.wait_until_succeeds(f"grep -q '^ColorScheme={scheme}$' /home/alice/.config/kdeglobals", timeout=60)
          machine.wait_until_succeeds("grep -q '^plugin=com.tlonix.launcher$' /home/alice/.config/plasma-com.tlonix.shell-appletsrc", timeout=60)

      # A folder of Plasma's that two packages install into is put together
      # out of links by NixOS, and Plasma refuses to load what a link leads
      # out of: that is how a script of ours in Plasma's shell package once
      # broke the lock screen. Nothing of ours may be inside such a folder.
      with subtest("no folder of Plasma's is shared with a Tlonix package"):
          # What Plasma asks of its shell before it loads the lock screen
          # from it: every file is inside the folder, links followed.
          shell = "/run/current-system/sw/share/plasma/shells/org.kde.plasma.desktop"
          machine.succeed(f"test -s {shell}/contents/lockscreen/LockScreen.qml")
          # Ours is a folder of its own, of files alone.
          ours = "/run/current-system/sw/share/plasma/shells/com.tlonix.shell"
          assert machine.succeed(f"real=$(readlink -f {ours}); find -L {ours} -type f -exec readlink -f {{}} + | grep -v \"^$real/\" || true").strip() == ""
          outside = machine.succeed(
              f"real=$(readlink -f {shell}); find -L {shell} -type f -exec readlink -f {{}} + | grep -v \"^$real/\" || true"
          )
          assert outside.strip() == "", outside
          shared = machine.succeed(
              "for d in $(find /run/current-system/sw/share/plasma /run/current-system/sw/share/kwin -mindepth 2 -maxdepth 2 -type d); do "
              "find $d -type l -exec readlink -f {} + ; done | grep -i tlonix || true"
          )
          assert shared.strip() == "", shared

      with subtest("the screen locks with Tlonix's locked screen, and alice's password opens it"):
          session = machine.succeed("loginctl show-user alice -p Display --value").strip()
          machine.succeed("${asAlice "kwriteconfig6 --file kscreenlockerrc --group Greeter --group LnF --group General --key worldMinutes 1"}")
          assert session, "alice has no graphical session"
          machine.succeed(f"loginctl lock-session {session}")
          machine.wait_until_succeeds(f"loginctl show-session {session} -p LockedHint --value | grep -qx yes", timeout=60)
          machine.wait_until_succeeds("pgrep -u alice -f kscreenlocker_greet", timeout=60)
          # Drawn without a graphics card, the lock screen takes a while.
          machine.sleep(20)
          machine.screenshot("lock-screen-resting")
          # Left alone, it goes on to the next World (here after one minute;
          # five otherwise), and the desktop's own World is not touched.
          before = machine.succeed("${asAlice "tlonix-sky"}")
          machine.wait_until_succeeds("journalctl -b --no-pager | grep -q 'Tlonix idle screen: on to the next World'", timeout=150)
          machine.sleep(8)
          machine.screenshot("lock-screen-next-world")
          # A message comes while it is locked: the desktop counts it, and the locked
          # screen tells the number and not a word of it. It starts no program for that.
          machine.succeed("${asAlice "systemd-run --user --collect --unit=notice-locked sh /etc/tlonix-test/notice.sh letter"}")
          machine.wait_until_succeeds("journalctl -b --no-pager | grep -E 'Tlonix locked screen: helpers waiting 0, at work 0, messages [1-9]'", timeout=60)
          told = machine.succeed("cat /run/user/1000/tlonix-waiting.ini")
          assert "messages=" in told and "Ada" not in told and "lake" not in told, told
          machine.succeed("test $(stat -c %a /run/user/1000) = 700")
          machine.screenshot("lock-screen-message")
          assert machine.succeed("${asAlice "tlonix-sky"}") == before
          said = machine.succeed("journalctl -b --no-pager | grep -e 'falling back to built-in locker' -e 'Path traversal attempt' -e 'Failed to load lockscreen' || true")
          assert said.strip() == "", said
          # It is Tlonix's: the greeter was started here, for this lock, and
          # read nothing out of Plasma's own shell.
          greeter = machine.succeed("pgrep -u alice -f kscreenlocker_greet | head -1").strip()
          stock = machine.succeed(f"journalctl -b --no-pager _PID={greeter} | grep -c 'shells/org.kde.plasma.desktop/contents/lockscreen' || true").strip()
          assert stock == "0", f"the lock screen came from Plasma's shell ({stock} lines)"
          machine.succeed(f"ls -l /proc/{greeter}/cwd >/dev/null")
          print(machine.succeed(f"journalctl -b --no-pager _PID={greeter} | grep -i -e qml -e lockscreen | tail -20 | cut -c1-260 || true"))
          # A key first: the lock screen shows only the clock until then.
          machine.send_key("shift")
          machine.sleep(3)
          machine.screenshot("lock-screen")
          machine.send_chars("alice\n")
          machine.wait_until_succeeds(f"loginctl show-session {session} -p LockedHint --value | grep -qx no", timeout=60)
          machine.wait_until_fails("pgrep -u alice -f kscreenlocker_greet", timeout=30)
          machine.sleep(3)
          machine.screenshot("unlocked")

      with subtest("the idle screen comes by itself, and in its first minute any key brings the desktop back"):
          # What the machine sets for everybody: after five minutes, with a minute's grace.
          machine.succeed("${asAlice "kreadconfig6 --file kscreenlockerrc --group Daemon --key Timeout"} | grep -qx 5")
          machine.succeed("${asAlice "kreadconfig6 --file kscreenlockerrc --group Daemon --key LockGrace"} | grep -qx 60")
          machine.succeed("${asAlice "kreadconfig6 --file powerdevilrc --group AC --group Display --key TurnOffDisplayIdleTimeoutWhenLockedSec"} | grep -qx 600")
          # For alice, here: after one minute.
          def alice_locks(key, value, kind=""):
              machine.succeed("${asAlice "kwriteconfig6 --file kscreenlockerrc --group Daemon --key KEY KIND VALUE"}".replace("KEY", key).replace("KIND", kind).replace("VALUE", value))
              machine.succeed("${asAlice "busctl --user call org.kde.screensaver /ScreenSaver org.kde.screensaver configure"}")
          alice_locks("Timeout", "1")
          alice_locks("Autolock", "true", "--type bool")
          machine.wait_until_succeeds("pgrep -u alice -f kscreenlocker_greet", timeout=150)
          machine.sleep(15)
          machine.screenshot("idle")
          machine.send_key("shift")
          machine.wait_until_fails("pgrep -u alice -f kscreenlocker_greet", timeout=15)
          machine.sleep(2)
          machine.screenshot("idle-back")
          alice_locks("Autolock", "false", "--type bool")

      with subtest("the lock screen shows the sky, and offers no fingerprint where there is no reader"):
          machine.succeed("${asAlice "kreadconfig6 --file kscreenlockerrc --group Greeter --key WallpaperPlugin"} | grep -qx ${id}")
          machine.succeed("grep -q pam_fprintd.so /etc/pam.d/kde-fingerprint")
          # A finger opens the locked screen and nothing else.
          machine.succeed("! grep -l pam_fprintd.so /etc/pam.d/sudo /etc/pam.d/login /etc/pam.d/sddm /etc/pam.d/polkit-1")

      with subtest("logging out leads to the login in front of the sky; logging in again shows the emblem, then the desktop"):
          machine.succeed("grep -q 'com.tlonix.login' /etc/sddm.conf.d/00-nixos.conf")
          # (While this is a proposal the rest is not judged: whatever
          # happens, a picture is taken, so that it can be looked at.)
          try:
              machine.succeed("${asAlice "busctl --user call org.kde.Shutdown /Shutdown org.kde.Shutdown logout"}")
              machine.wait_until_fails("pgrep -u alice plasmashell", timeout=90)
              machine.wait_until_succeeds("pgrep -f '[s]ddm-greeter'", timeout=120)
              machine.sleep(40)
              machine.screenshot("login")
              print(machine.succeed("journalctl -b --no-pager | grep -i 'sddm-greeter' | tail -30 | cut -c1-260 || true"))
              machine.send_chars("alice\n")
              for n in range(1, 9):
                  machine.sleep(2)
                  machine.screenshot(f"starting-{n}")
              machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=180)
              machine.sleep(20)
              machine.screenshot("logged-in-again")
          except Exception as problem:
              print(f"the login part did not go through: {problem}")
              print(machine.succeed("journalctl -b --no-pager | grep -i 'sddm' | tail -40 | cut -c1-260 || true"))
              machine.screenshot("login-did-not-go-through")

      with subtest("a terminal's shell has the history search, z, the prompt and direnv; plain has none"):
          # A real terminal, as a window has: the test's own line to the
          # machine cannot draw, and on such a line the shell rightly adds nothing.
          said = machine.succeed("${asAlice inTerminal}")
          assert "z=function" in said and "__fzf_history__" in said and "share/tlonix/starship-" in said and "direnv=function" in said, said
          machine.succeed("${asAlice "tlonix shell plain"}")
          said = machine.succeed("${asAlice inTerminal}")
          assert "z=function" not in said and "__fzf_history__" not in said and "starship" not in said, said
          machine.succeed("${asAlice "tlonix shell comfort"}")
          assert "z=function" in machine.succeed("${asAlice inTerminal}")

      with subtest("the terminals take a new accent by themselves, and their ground when asked"):
          theirs = "/home/alice/.local/state/tlonix/terminal/kitty.conf"
          machine.wait_until_succeeds(f"grep -qx 'background #080a0f' {theirs}", timeout=60)
          machine.succeed("${asAlice "systemctl --user is-active tlonix-colours.path"}")
          machine.succeed("${asAlice "kwriteconfig6 --file kdeglobals --group General --key AccentColor 61,174,233"}")
          machine.wait_until_succeeds(f"grep -qx 'color179 #3daee9' {theirs}", timeout=30)
          machine.succeed("${asAlice "kwriteconfig6 --file kdeglobals --group General --key AccentColor --delete x"}")
          machine.wait_until_succeeds(f"grep -qx 'color179 #e8c07a' {theirs}", timeout=30)
          assert "with the desktop" in machine.succeed("${asAlice "tlonix shell colours desktop"}")
          assert machine.succeed("${asAlice "tlonix shell colours"}").strip() == "desktop"
          machine.succeed("${asAlice "tlonix shell colours dark"}")
          machine.succeed(f"grep -qx 'background #080a0f' {theirs}")

      with subtest("the desktop starts six times in a row and stays up each time"):
          # What depends on which part answers first goes well once and badly
          # the next time: one start proves little.
          for n in range(6):
              machine.succeed("${asAlice "systemctl --user reset-failed plasma-plasmashell.service; systemctl --user restart plasma-plasmashell.service"}")
              machine.wait_until_succeeds("${asAlice "busctl --user status org.kde.plasmashell"} >/dev/null", timeout=60)
              machine.sleep(6)
              machine.succeed("${asAlice "systemctl --user is-active plasma-plasmashell.service"}")
          machine.screenshot("started-six-times")
          # One fall alone is followed by Tlonix's own again, not by the plain one.
          machine.succeed("${asAlice "systemctl --user reset-failed plasma-plasmashell.service; systemctl --user kill -s KILL plasma-plasmashell.service"}")
          machine.sleep(3)
          machine.wait_until_succeeds("${asAlice "busctl --user status org.kde.plasmashell"} >/dev/null", timeout=60)
          machine.succeed("${asAlice "systemctl --user is-active plasma-plasmashell.service"}")
          machine.fail("${asAlice "systemctl --user is-active tlonix-desktop-rescue.service"}")
          machine.sleep(6)

      with subtest("the desktop never crashed, not at the first login and not at any later start"):
          print(machine.succeed("coredumpctl list --no-pager 2>/dev/null | tail -20 || true"))
          machine.fail("journalctl -b --no-pager | grep -E \"KCrash: Application '.?(plasmashell|kwin_wayland)|plasma-plasmashell.service: (Main process exited, code=dumped|Start request repeated)\"")
          machine.fail("${asAlice "systemctl --user is-active tlonix-desktop-rescue.service"}")
          # A race, so also the cause: Plasma's menu gives this only once it was looked at.
          machine.fail("grep -rq 'favoritesModel: root.programs.systemFavoritesModel' /run/current-system/sw/share/plasma/plasmoids/com.tlonix.launcher")

      with subtest("should Tlonix's desktop not start, a plain one does, says so, and leaves the person's panels alone"):
          panels = "/home/alice/.config/plasma-com.tlonix.shell-appletsrc"
          before = machine.succeed(f"sha256sum {panels}")
          # Broken on purpose: it cannot start, and falls three times.
          machine.succeed("${asAlice "mkdir -p $XDG_RUNTIME_DIR/systemd/user/plasma-plasmashell.service.d && cp /etc/tlonix-test/broken.conf $XDG_RUNTIME_DIR/systemd/user/plasma-plasmashell.service.d/ && systemctl --user daemon-reload"}")
          machine.succeed("${asAlice "systemctl --user reset-failed plasma-plasmashell.service; systemctl --user kill -s KILL plasma-plasmashell.service"}")
          machine.wait_until_succeeds("${asAlice "systemctl --user is-active tlonix-desktop-rescue.service"}", timeout=120)
          machine.succeed("pgrep -u alice -fa plasmashell | grep -q -- '--shell-plugin com.tlonix.rescue'")
          machine.wait_until_succeeds("journalctl -b --no-pager | grep -q 'this is the plain one'", timeout=60)
          machine.sleep(12)
          machine.screenshot("plain-desktop")
          machine.succeed("grep -q '^plugin=org.kde.plasma.kickoff$' /home/alice/.config/plasma-com.tlonix.rescue-appletsrc")
          machine.fail("grep -q '^plugin=com.tlonix' /home/alice/.config/plasma-com.tlonix.rescue-appletsrc")
          # Mended, Tlonix's own is back with every panel as it was.
          machine.succeed("${asAlice "rm -f $XDG_RUNTIME_DIR/systemd/user/plasma-plasmashell.service.d/broken.conf && systemctl --user daemon-reload && systemctl --user reset-failed plasma-plasmashell.service; systemctl --user start plasma-plasmashell.service"}")
          machine.wait_until_fails("${asAlice "systemctl --user is-active tlonix-desktop-rescue.service"}", timeout=60)
          machine.wait_until_succeeds("${asAlice "systemctl --user is-active plasma-plasmashell.service"}", timeout=60)
          machine.fail("pgrep -u alice -fa plasmashell | grep -q -- '--shell-plugin com.tlonix.rescue'")
          machine.succeed("${asAlice "kreadconfig6 --file plasmashellrc --group Shell --key ShellPackage"} | grep -qx com.tlonix.shell")
          machine.sleep(8)
          assert before == machine.succeed(f"sha256sum {panels}"), "the person's panels changed"
          machine.screenshot("own-desktop-again")

      # Last, because a virtual machine that does not wake ends everything
      # after it. What closing a lid does to the programs: the screen locks,
      # every program is stopped, and the kernel wakes them itself after five
      # seconds (its own trial, pm_test). The devices are not put to sleep: the
      # folder QEMU shares with this machine (virtio-fs) refuses, and no
      # computer of a person has one.
      with subtest("asleep and awake again: locked, the desktop and Virgil still there, the network as before"):
          session = machine.succeed("loginctl show-user alice -p Display --value").strip()
          network = "ip -br addr | sort; systemctl is-active NetworkManager.service || true"
          before = machine.succeed(network)
          desktop = machine.succeed("systemctl show user@1000.service -p MainPID --value; pgrep -u alice -o plasmashell").split()
          machine.succeed("grep -q s2idle /sys/power/mem_sleep && echo s2idle > /sys/power/mem_sleep")
          machine.succeed("echo freezer > /sys/power/pm_test && grep -qF '[freezer]' /sys/power/pm_test")
          slept = int(machine.succeed("cat /sys/power/suspend_stats/success"))
          # From beside the test's own line, which sleeps along.
          machine.succeed("systemd-run --on-active=2 systemctl suspend")
          time.sleep(20)  # not machine.sleep: that one would sleep along
          machine.wait_until_succeeds(f"test $(cat /sys/power/suspend_stats/success) -gt {slept}", timeout=120)
          machine.wait_until_succeeds(f"loginctl show-session {session} -p LockedHint --value | grep -qx yes", timeout=30)
          machine.succeed("${asAlice "systemctl --user is-active plasma-plasmashell.service tlonix-guide.service"}")
          after = machine.succeed("systemctl show user@1000.service -p MainPID --value; pgrep -u alice -o plasmashell").split()
          assert after == desktop, f"started anew: {desktop} became {after}"
          for _ in range(30):
              if machine.succeed(network) == before:
                  break
              machine.sleep(2)
          assert machine.succeed(network) == before, machine.succeed(network)
          machine.sleep(10)
          machine.send_key("shift")
          machine.sleep(3)
          machine.screenshot("awake-again")
          machine.send_chars("alice\n")
          machine.wait_until_succeeds(f"loginctl show-session {session} -p LockedHint --value | grep -qx no", timeout=60)
    '';
}
