# Tlonix as a NixOS module.
#
#   imports = [ tlonix.nixosModules.tlonix ];
#   tlonix.enable = true;
#
# The look, the base and Virgil (the guide) on top of an existing NixOS. It
# names no user, no machine and no place: everything per-person is a default
# that person can change, and nothing proprietary is switched on.
{
  config,
  options,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix;

  # A place is never kept more exactly than a tenth of a degree (a cell about
  # eleven kilometres wide), whatever was written in the configuration.
  tenth = x: (builtins.floor (x * 10 + 0.5)) / 10.0;
  location =
    if cfg.sky.location == null then
      null
    else
      {
        latitude = tenth cfg.sky.location.latitude;
        longitude = tenth cfg.sky.location.longitude;
      };

  sky = pkgs.callPackage ../pkgs/sky {
    defaultLocation = location;
    defaultWeather = cfg.sky.weather.enable;
    defaultLook = cfg.sky.look;
  };
  look = pkgs.callPackage ../pkgs/look {
    inherit sky;
    defaultLocation = location;
  };

  # The desktop a new person starts with: the panel, the login, the splash.
  desktop = pkgs.callPackage ../pkgs/desktop {
    inherit sky look location;
    defaultWeather = cfg.sky.weather.enable;
  };

  # The keys: one definition (distro/keys/scheme.json), rebound with tlonix.keys.
  scheme = lib.importJSON ../keys/scheme.json;
  keyType = lib.types.nullOr lib.types.str;
  resolvedKeys = lib.mapAttrs (
    name: meta:
    if (meta.needsGuide or false) && !cfg.guide.enable then
      null
    # The drop-down is a thing of kitty's; another terminal is not made to have one.
    else if (meta.terminal or cfg.terminal) != cfg.terminal then
      null
    else
      cfg.keys.${name} or meta.key
  ) scheme.actions;
  zellij = pkgs.callPackage ../pkgs/zellij { };
  # Ghostty, told where Tlonix's colours are.
  ghostty = pkgs.callPackage ../pkgs/ghostty { inherit (look) colours; };

  keysPackage = pkgs.callPackage ../pkgs/keys {
    schemeJson = ../keys/scheme.json;
    resolvedJson = pkgs.writeText "tlonix-keys.json" (builtins.toJSON resolvedKeys);
    skyExec = "${sky}/bin/tlonix-sky world next";
    tilesExec = "${tiles}/bin/tlonix-tiles";
    # A session of its own in zellij.
    dropDownExec = "${pkgs.kitty}/bin/kitten quick-access-terminal ${pkgs.writeShellScript "tlonix-drop-down" ''
      exec ${lib.getExe zellij} attach --create drop-down
    ''}";
  };

  # The languages the screenshot program reads at first: the system's, and
  # English. (The system's first: tesseract leans on the first one, and read "schön"
  # as "schén" with English before German.)
  readable =
    lib.attrValues (
      lib.filterAttrs (l: _: lib.hasPrefix l config.i18n.defaultLocale) {
        de = "deu";
        es = "spa";
        fr = "fra";
        it = "ita";
        pt = "por";
      }
    )
    ++ [ "eng" ];
  screenshots = pkgs.callPackage ../pkgs/spectacle { };
  wantsScreenshots =
    !(lib.elem "spectacle" (map lib.getName config.environment.plasma6.excludePackages));

  # Windows that find their own places, on and off with one key.
  tiles = pkgs.callPackage ../pkgs/tiles { };

  # One of KDE's settings files, as text: [group] and key=value.
  kconfig =
    groups:
    lib.concatStrings (
      lib.mapAttrsToList (
        group: keys:
        let
          set = lib.filterAttrs (_: v: v != null) keys;
        in
        lib.optionalString (set != { }) (
          "[${group}]\n"
          + lib.concatStrings (
            lib.mapAttrsToList (
              key: v: "${key}=${if lib.isBool v then lib.boolToString v else toString v}\n"
            ) set
          )
          + "\n"
        )
      ) groups
    );

  # The menu entries in the person's language (the words: pkgs/desktop/shared/words.json).
  inherit (import ../pkgs/desktop/shared/words.nix { inherit lib; }) entries;

  # Virgil, the guide: Meta+Space, say or touch what you want.
  guide = pkgs.callPackage ../../guide/nix/package.nix { };
  # What Virgil wrote into the machine's flake (apps, the local model), read
  # if the flake points at it. A missing file is an empty one.
  systemSettings =
    if cfg.guide.systemSettings != null && builtins.pathExists cfg.guide.systemSettings then
      lib.importJSON cfg.guide.systemSettings
    else
      { };
  whisperModels = pkgs.callPackage ../../guide/nix/whisper-models.nix { };
  # Those that a module installs, with what they need, are not installed a
  # second time as a bare package (app-needs.nix).
  guideNames = lib.subtractLists (lib.attrNames (
    lib.filterAttrs (_: need: need.brings or false) cfg.apps.needs
  )) (systemSettings.packages or [ ]);
  # An app that NixOS no longer has under its name is left out and named
  # (/etc/tlonix/apps-missing.json), so that one app cannot stop every update.
  # Only a missing name: one that NixOS refuses to build still says so.
  guideApp =
    name:
    let
      found = builtins.tryEval (
        let
          p = lib.attrByPath (lib.splitString "." name) null pkgs;
        in
        builtins.seq p p
      );
    in
    if found.success then found.value else null;
  guideApps = lib.filter (p: p != null) (map guideApp guideNames);
  missingApps = lib.filter (name: guideApp name == null) guideNames;
  guideDesktopItem = pkgs.makeDesktopItem {
    name = "tlonix-guide";
    desktopName = "Virgil";
    genericName = "Say what you want";
    comment = "Change your computer by saying or touching what you want";
    exec = "${lib.getExe guide} open";
    icon = "tlonix-virgil";
    categories = [
      "Settings"
      "System"
    ];
    keywords = [
      "settings"
      "preferences"
      "guide"
      "voice"
    ];
    extraConfig = entries {
      GenericName = "Say what you want";
      Comment = "Change your computer by saying or touching what you want";
    };
  };

  # The black screen while the computer starts: the emblem, the name, and the
  # question for the disk's passphrase.
  start = pkgs.callPackage ../pkgs/start { };

  # What draws the login is started by NixOS's own command. Where there is a
  # touch screen (udev knows), the same command is told of Plasma's keys to
  # tap; anywhere else, and whenever that cannot be found out, it is the plain
  # one, so that nobody is left without a login for want of a keyboard.
  loginScreen =
    let
      plain = options.services.displayManager.sddm.wayland.compositorCommand.default;
      # Nobody is logged in there who has chosen colours: the night's.
      night = pkgs.runCommandLocal "tlonix-login-colours" { } ''
        mkdir $out
        cp ${look}/share/color-schemes/TlonixNight.colors $out/kdeglobals
      '';
      keys = pkgs.writeShellScript "tlonix-login-keys" ''
        export XDG_CONFIG_DIRS=${night}:/etc/xdg XDG_CURRENT_DESKTOP=KDE KDE_SESSION_VERSION=6
        exec ${lib.getExe' pkgs.kdePackages.plasma-keyboard "plasma-keyboard"}
      '';
    in
    pkgs.writeShellScript "tlonix-login-screen" ''
      if [ -x ${keys} ] && ${lib.getExe pkgs.gnugrep} -qsx E:ID_INPUT_TOUCHSCREEN=1 /run/udev/data/c13:*; then
        exec ${plain} --inputmethod ${keys}
      fi
      exec ${plain}
    '';

  uiFont = size: "Inter,${toString size},-1,5,400,0,0,0,0,0,0,0,0,0,0,1";

  terminalPackages =
    if cfg.terminal == "kitty-zellij" then
      [
        pkgs.kitty
        zellij
      ]
    else if cfg.terminal == "ghostty" then
      [
        ghostty
        zellij
      ]
    else if cfg.terminal == "alacritty" then
      [
        pkgs.alacritty
        pkgs.tmux
      ]
    else if cfg.terminal == "wezterm" then
      [ pkgs.wezterm ]
    else
      [ ];

  terminalApp =
    if cfg.terminal == "kitty-zellij" then
      "kitty"
    else if cfg.terminal == "ghostty" then
      "ghostty"
    else if cfg.terminal == "alacritty" then
      "alacritty"
    else if cfg.terminal == "wezterm" then
      "wezterm"
    else
      "konsole";

  terminalExec =
    if cfg.terminal == "kitty-zellij" then
      "${lib.getExe pkgs.kitty} --class tlonix-terminal -e ${lib.getExe zellij}" # (its window belongs to the button that opened it)
    else if cfg.terminal == "ghostty" then
      "${lib.getExe ghostty} -e ${lib.getExe zellij}"
    else if cfg.terminal == "alacritty" then
      lib.getExe pkgs.alacritty
    else if cfg.terminal == "wezterm" then
      lib.getExe pkgs.wezterm
    else
      "konsole";

  terminalDesktopItem = pkgs.makeDesktopItem {
    name = "tlonix-terminal";
    desktopName = "Terminal";
    genericName = "Tlonix terminal";
    comment = "Open your configured Tlonix terminal";
    exec = terminalExec;
    icon = "utilities-terminal";
    categories = [
      "System"
      "TerminalEmulator"
    ];
    keywords = [
      "terminal"
      "shell"
      "kitty"
      "zellij"
      "command"
    ];
    extraConfig = entries {
      GenericName = "Tlonix terminal";
      Comment = "Open your configured Tlonix terminal";
    };
  };

  # Klangy: a program with its own window, not a page in a browser.
  music = pkgs.callPackage ../../music/nix/package.nix { };

  # tlonix: one command for the machine (status, update, rollback, generations,
  # the Worlds, Virgil, doctor), with --help on every level.
  agents = pkgs.callPackage ../pkgs/agents { };
  cli = pkgs.callPackage ../pkgs/cli { inherit agents; };

  # A command in a window of the terminal chosen here. The clock's panel goes to
  # a coding helper's session with it (com.tlonix.clock).
  inTerminal = pkgs.writeShellApplication {
    name = "tlonix-in-terminal";
    text = ''
      exec ${
        {
          kitty = "${lib.getExe pkgs.kitty} --class tlonix-terminal -e";
          ghostty = "${lib.getExe ghostty} -e";
          alacritty = "${lib.getExe pkgs.alacritty} -e";
          wezterm = "${lib.getExe pkgs.wezterm} start --";
          konsole = "konsole -e";
        }
        .${terminalApp}
      } "$@"
    '';
  };

  # "Find out why" on the notice that a program crashed (com.tlonix.notices):
  # the terminal that shows what would be sent, asks, and stays open to be read.
  whyCrash = pkgs.writeShellApplication {
    name = "tlonix-why-crash";
    text = ''
      if [ "''${1:-}" != here ]; then
        exec ${lib.getExe inTerminal} "$0" here
      fi
      ${cli}/bin/tlonix explain crash || true
      printf '\nEnter closes this window. '
      read -r _ || true
    '';
  };

  # What coding agents are told about this computer, written from what it is:
  # the commands it has, the options it knows, where its description lies.
  agentFacts = {
    inherit (config.tlonix.updates) flake configuration;
    systemSettings =
      if cfg.guide.enable && cfg.guide.systemSettings != null then
        baseNameOf (toString cfg.guide.systemSettings)
      else
        null;
    direnv = config.programs.direnv.enable;
    nixLd = config.programs.nix-ld.enable;
    guide = cfg.guide.enable;
    noGuide = !cfg.guide.enable;
  };
  aboutForAgents = agents.about {
    inherit cli;
    facts = agentFacts;
    options = { inherit (options) tlonix; };
  };

  # What the shell in a terminal gets (tlonix.shell.comfort).
  shell = pkgs.callPackage ../pkgs/shell { };

  # Plasma's programs under names that say what they are ("Files", not
  # "Dolphin"), and what nobody asked for by name out of the menu: a second
  # and third terminal, a viewer of crashes, a second text editor, the menu's
  # own editor. All of it
  # still starts by its command.
  plainNames =
    let
      excluded = map lib.getName config.environment.plasma6.excludePackages;
      kept = lib.filter (p: !(lib.elem (lib.getName p) excluded)) (
        with pkgs.kdePackages;
        [
          dolphin
          gwenview
          okular
          kate
          elisa
          ark
          screenshots
          konsole
          khelpcenter
          drkonqi
          kmenuedit
          kwalletmanager
          kinfocenter
        ]
        ++ [ pkgs.cups ]
        ++ lib.optional config.programs.kdeconnect.enable config.programs.kdeconnect.package
      );
      hide = [
        "org.kde.konsole"
        "org.kde.kwrite"
        "org.kde.khelpcenter"
        "org.kde.drkonqi.coredump.gui"
        # Tools for the desktop itself, each also a page of System Settings or
        # a right click; and a link to a printing service that may not be on.
        "org.kde.kmenuedit"
        "org.kde.kwalletmanager"
        "org.kde.kinfocenter"
        "cups"
        "org.kde.kdeconnect.sms"
        "org.kde.kdeconnect.nonplasma"
        "kitty"
        "dev.zellij.Zellij"
        "com.mitchellh.ghostty"
        "Alacritty"
        "org.wezfurlong.wezterm"
      ];
    in
    lib.hiPrio (
      pkgs.runCommand "tlonix-plain-names" { nativeBuildInputs = [ pkgs.python3 ]; } ''
        python3 ${../pkgs/names/plain-names.py} $out/share/applications hide=${lib.concatStringsSep "," hide} \
          ${lib.escapeShellArgs (kept ++ cfg.basics ++ terminalPackages)}
        ls $out/share/applications/*.desktop > /dev/null
      ''
    );

  musicDesktopItem = pkgs.makeDesktopItem {
    name = "tlonix-music";
    desktopName = "Klangy";
    genericName = "Tlonix music";
    comment = "Say what you feel and hear it";
    exec = lib.getExe music;
    icon = "tlonix-music";
    categories = [
      "AudioVideo"
      "Audio"
      "Music"
    ];
    keywords = [
      "music"
      "klangy"
      "listening"
      "room"
      "audio"
      "sound"
      "radio"
      "tlonix"
    ];
    extraConfig = entries {
      GenericName = "Tlonix music";
      Comment = "Say what you feel and hear it";
    };
  };

  kittyDefaultConf = ''
    # Tlonix default Kitty configuration (/etc/xdg/kitty/kitty.conf).
    # Create ~/.config/kitty/kitty.conf to override any setting.
    ${look.terminal.gold (look.terminal.kitty look.terminal.palettes.night)}
    # The desktop's accent and, if you asked for it, its light or dark
    # (tlonix-colours writes it; before the first login it is not there).
    include ''${HOME}/.local/state/tlonix/terminal/kitty.conf
    window_padding_width 10
    font_size 11.5
    # What programs write in colour (the colours as in Zellij below).
    color0 #12151e
    color1 #e06c75
    color2 #98c379
    color3 #e8c07a
    color4 #7aa2f7
    color5 #bb9af7
    color6 #7dcfff
    color7 #c8c5be
    color8 #7c7c88
    color9 #f08c94
    color10 #b1d694
    color11 #f4d59c
    color12 #9dbafa
    color13 #cfb6fa
    color14 #a6dfff
    color15 #ece8df
    enable_audio_bell no
    confirm_os_window_close 0
    # Ctrl+C copies what is marked and takes the mark away, so the next one
    # stops what runs, as it does when nothing is marked.
    # (Inside zellij the mouse marks for zellij, which copies at once; with
    # Shift it marks for kitty. Ctrl+V stays the program's own: editors and
    # coding helpers use it. Ctrl+Shift+V pastes.)
    map ctrl+c copy_and_clear_or_interrupt
  '';

  # The terminal that drops down over everything (tlonix.keys.dropDown).
  dropDownConf = ''
    # Tlonix default for kitty's quick access terminal.
    # Create ~/.config/kitty/quick-access-terminal.conf to override any setting.
    lines 22
    background_opacity 0.97
    # A click on a window behind it goes there; the terminal stays.
    focus_policy on-demand
  '';

  zellijDefaultConf = ''
    // Tlonix default Zellij configuration (/etc/zellij/config.kdl).
    // Create ~/.config/zellij/config.kdl to override any setting.
    simplified_ui false
    pane_frames true
    show_startup_tips false
    show_release_notes false
    // One accent for what is in use, everything else is quiet. Of the two,
    // zellij takes the one that suits the terminal's ground.
    theme_dark "tlonix"
    theme_light "tlonix-day"
    themes {
    ${look.terminal.zellij "tlonix" look.terminal.palettes.night}${look.terminal.zellij "tlonix-day" look.terminal.palettes.day}}
  '';

  # The other terminals: the colours that come with Tlonix, then the ones
  # tlonix-colours wrote. (Each reads this only where a person has no file.)
  alacrittyDefaultConf = ''
    # Tlonix default for Alacritty (/etc/alacritty/alacritty.toml).
    # Create ~/.config/alacritty/alacritty.toml and it is read instead.
    [general]
    import = [
      "${look.colours}/default/alacritty.toml",
      "~/.local/state/tlonix/terminal/alacritty.toml",
    ]
  '';
  weztermDefaultConf = ''
    -- Tlonix default for WezTerm (/etc/xdg/wezterm/wezterm.lua).
    -- Create ~/.config/wezterm/wezterm.lua and it is read instead.
    local wezterm = require 'wezterm'
    local config = wezterm.config_builder()
    local ours = wezterm.home_dir .. '/.local/state/tlonix/terminal/wezterm.lua'
    wezterm.add_to_config_reload_watch_list(ours)
    local there, colours = pcall(dofile, ours)
    if not there then colours = dofile '${look.colours}/default/wezterm.lua' end
    config.colors = colours
    config.window_frame = { active_titlebar_bg = colours.background, inactive_titlebar_bg = colours.background }
    return config
  '';
  # Konsole, which Dolphin and Kate also have inside them.
  konsoleDefaults = pkgs.runCommand "tlonix-konsole" { } ''
    install -Dm644 ${look.colours}/default/Tlonix.colorscheme -t $out/share/konsole
    install -Dm644 ${pkgs.writeText "Tlonix.profile" ''
      [Appearance]
      ColorScheme=Tlonix

      [General]
      Name=Tlonix
      Parent=FALLBACK/
    ''} $out/share/konsole/Tlonix.profile
  '';

  # Time zones that name no city, so no place can be taken from them.
  zone = config.time.timeZone;
  placeless =
    zone != null
    && (
      lib.hasPrefix "Etc/" zone
      || lib.elem zone [
        "UTC"
        "UCT"
        "GMT"
        "GMT0"
        "GMT+0"
        "GMT-0"
        "Greenwich"
        "Universal"
        "Zulu"
        "Factory"
      ]
    );
in
{
  imports = [
    # This computer on a person's Loki account: tlonix.loki.
    ./loki.nix
    # The desktop goes first on a busy computer: tlonix.steady.
    ./steady.nix
    # Keeping the machine current: tlonix.updates.
    ./updates.nix
    # What somebody who builds things expects to be there: tlonix.shell.tools.
    ./builders.nix
    # Containers, the graphics card, a local model on it, boards.
    ./machine.nix
    # What an app needs besides its package: app-needs.nix.
    ./apps.nix
  ];

  options.tlonix = {
    enable = lib.mkEnableOption "Tlonix: the base and, unless switched off, the look";

    look.enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        The Tlonix desktop: KDE Plasma 6 on Wayland behind the SDDM login
        screen, the sky as the wallpaper of every desktop that still shows
        Plasma's default, the Tlonix Day and Tlonix Night colour schemes
        switched by the sun, and a dark panel. Each of these is a default a
        person can change in System Settings; none is forced back.
      '';
    };

    terminal = lib.mkOption {
      type = lib.types.enum [
        "kitty-zellij"
        "ghostty"
        "alacritty"
        "wezterm"
        "konsole"
      ];
      default = systemSettings.terminal or "kitty-zellij";
      defaultText = lib.literalExpression ''"kitty-zellij" (or whatever Virgil wrote to tlonix.json)'';
      description = ''
        The terminal pinned to the Tlonix dock and set as the desktop default.
        "kitty-zellij" installs Kitty and Zellij with Tlonix dark
        moon-gold defaults under /etc (override in ~/.config). Switch to
        "ghostty", "alacritty", "wezterm", or "konsole" in one line or by
        asking Virgil.
      '';
    };

    terminalColours = lib.mkOption {
      type = lib.types.enum [
        "dark"
        "desktop"
      ];
      default = "dark";
      example = "desktop";
      description = ''
        "dark": terminals are always dark. "desktop": they are light while
        the desktop is light, and dark while it is dark, also in windows that
        are open (Konsole: in the next one). The accent is the desktop's
        either way. This is what a person has who chose nothing; each one
        chooses with `tlonix shell colours desktop` or `dark`. A terminal's
        settings file of your own stays in charge and is never written to.
      '';
    };

    shell.comfort = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        What a builder reaches for in a terminal, already there in every
        one of them: Ctrl+R searches everything ever typed, Alt+C and `z`
        go to a folder by a few letters, the prompt shows the folder, the
        branch and what is not saved, and a project's own tools appear on
        entering its folder (direnv). It adds and takes nothing away; a
        person's own ~/.bashrc is read after it and wins. One person has
        none of it with `tlonix shell plain`; false leaves it out for all.
      '';
    };

    basics = lib.mkOption {
      type = lib.types.listOf lib.types.package;
      default = [
        pkgs.haruna
        pkgs.kdePackages.kcalc
        pkgs.kdePackages.kclock
      ];
      defaultText = lib.literalExpression "[ pkgs.haruna pkgs.kdePackages.kcalc pkgs.kdePackages.kclock ]";
      example = lib.literalExpression "[ pkgs.vlc ]";
      description = ''
        What anybody expects of a computer on its first day and Plasma does
        not bring: something that plays a film, a calculator, and the clock app
        that rings the alarms and timers of the clock in the bar. A list of
        your own replaces all three; an empty one leaves them out.
      '';
    };

    sky.location = lib.mkOption {
      type = lib.types.nullOr (
        lib.types.submodule {
          options = {
            latitude = lib.mkOption {
              type = lib.types.addCheck lib.types.number (x: x >= -90 && x <= 90);
              example = 38.7;
              description = "Degrees north of the equator (south is negative).";
            };
            longitude = lib.mkOption {
              type = lib.types.addCheck lib.types.number (x: x >= -180 && x <= 180);
              example = -9.1;
              description = "Degrees east of Greenwich (west is negative).";
            };
          };
        }
      );
      default = null;
      example = {
        latitude = 38.7;
        longitude = -9.1;
      };
      description = ''
        Where the sky is. `null` takes the city the system's time zone is
        named after (the tz database gives one for every zone that names a
        place), which needs no network and asks nobody. A zone that names no
        city, such as UTC, gives no place: nothing is guessed, the wallpaper
        says so instead of drawing a sky, and the colours stay as they are.
        A place given here is rounded to 0.1 degree before anything uses it.
      '';
    };

    sky.weather.enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Let the sky show the real weather. Every 15 minutes the wallpaper asks
        api.open-meteo.com for the weather at the place above, rounded to 0.1
        degree, and sends nothing else. `false` makes no call; the sun, the
        moon and the stars are computed on the machine either way. It is also
        what the clock in the bar starts with, for whoever has not chosen.
      '';
    };

    sky.look = lib.mkOption {
      type = lib.types.enum [
        "auto"
        "full"
        "calm"
        "still"
      ];
      default = "auto";
      example = "calm";
      description = ''
        How much of the wallpaper moves, on a desktop that has not chosen for
        itself. "full": the World under the sky is alive (drawn up to thirty
        times a second in rain, a few times a second in calm weather).
        "calm": the World is a picture, drawn again when the sky has changed
        (once a minute, and with the weather); the sky over it goes on,
        slowly. "still": one picture of the sky and the World, made again
        every five minutes, which costs next to nothing; for a computer
        without a graphics card, or an old one. "auto": the wallpaper
        measures the computer and chooses: Full where the World comes as
        often as it is asked for, Calm where it does not, Still where there
        is no graphics card. Each person can change it in the wallpaper's
        settings, by `tlonix-sky look calm`, or by asking Virgil.
      '';
    };

    printing.enable = lib.mkOption {
      type = lib.types.bool;
      default = systemSettings.printing or false;
      defaultText = lib.literalExpression "true once Virgil's question about printers was approved";
      description = ''
        Print over the network. Off until somebody says yes, because finding
        a printer means asking the local network which ones are there (mDNS).
        Current printers need no driver. The computer itself announces
        nothing and shares no printer. For a current printer on a USB cable
        add `services.ipp-usb.enable = true;`: the computer then also
        announces its name to the network.
      '';
    };

    ai.local.enable = lib.mkOption {
      type = lib.types.bool;
      default = systemSettings.ai.local or false;
      defaultText = lib.literalExpression "true once Virgil's \"Turn on\" was approved";
      description = ''
        Run a language model on this machine with Ollama, for Virgil's wishes
        in your own words. Nothing said to Virgil then leaves the computer.
        Switching it on downloads the model (`tlonix.ai.local.model`) once,
        from ollama.com, when the system switches; afterwards it works without
        the network. Virgil's "Turn on" sets this through the normal build and
        approval.
      '';
    };

    agents.instructions = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Tell coding agents how this computer works: what is declared where,
        how to add a program, what never to do, how to go back. It is one
        short text, /etc/tlonix/AGENTS.md, made from the system itself, and it
        is placed where Claude Code, Codex and opencode read instructions for
        a whole machine. They get no new right by it. A person cannot leave
        out a machine's text from their own folder, so `false` here does.
      '';
    };

    ai.local.model = lib.mkOption {
      type = lib.types.str;
      default = "qwen2.5:1.5b";
      description = ''
        The local model: small enough for a laptop's processor, and able to
        call Virgil's tools. About a gigabyte on disk, loaded on first use.
      '';
    };

    guide = {
      enable = lib.mkOption {
        type = lib.types.bool;
        default = cfg.look.enable;
        defaultText = lib.literalExpression "config.tlonix.look.enable";
        description = ''
          Virgil, the guide: Meta+Space opens a small window where you say or
          touch what you want ("bigger text", "warmer in the evening"), and
          the desktop changes as you go. Keep writes it down, Undo puts it
          back. It runs as each person's own service, never as root; a change
          to the system (an app, the time zone) is built first and switched
          only after the system's password dialog. `false` removes it.
        '';
      };

      shortcut = lib.mkOption {
        type = lib.types.str;
        default = if cfg.keys.virgil == null then "" else cfg.keys.virgil;
        defaultText = lib.literalExpression "config.tlonix.keys.virgil";
        description = "The keys that open and close Virgil's window. The same as tlonix.keys.virgil; set either.";
      };

      standardApps = lib.mkOption {
        type = lib.types.bool;
        default = true;
        description = ''
          Put bitbaum's own apps (Loki, OrangeCat, Heidi and the others) in the
          menu of each person, once. They are web apps: nothing is downloaded
          until one is opened, and one that is removed stays removed.
        '';
      };

      altShortcut = lib.mkOption {
        type = lib.types.str;
        default = "";
        description = ''
          A second global shortcut that opens and closes Virgil. Empty by
          default: Ctrl+. stays inside the website guide and inside apps.
          Set a key here only if you want a second global grab.
        '';
      };

      listenShortcut = lib.mkOption {
        type = lib.types.str;
        default = if cfg.keys.virgilSpeak == null then "" else cfg.keys.virgilSpeak;
        defaultText = lib.literalExpression "config.tlonix.keys.virgilSpeak";
        description = ''
          The keys that open Virgil already listening: hold them, talk, let
          go; or press them before and after. Set to "" to disable.
        '';
      };

      provider = {
        kind = lib.mkOption {
          type = lib.types.enum [
            "auto"
            "ollama"
            "openai-compat"
            "api-key"
            "claude-cli"
            "none"
          ];
          default = "auto";
          description = ''
            Who answers wishes the window cannot place by itself. "auto" takes
            the first that is there: the local model (tlonix.ai.local.enable),
            an OpenAI-compatible endpoint (OpenAI, OpenRouter, DeepSeek, Groq,
            Gemini, or local llama.cpp/vLLM), your own Anthropic key in your
            keyring, your own Claude Code (with `command` set), and otherwise
            none, with a button to turn on the local model. There is no paid
            default.
          '';
        };
        model = lib.mkOption {
          type = lib.types.nullOr lib.types.str;
          default = null;
          description = "The model your own API key, OpenAI-compatible endpoint, or Claude Code should use.";
        };
        url = lib.mkOption {
          type = lib.types.nullOr lib.types.str;
          default = null;
          example = "https://openrouter.ai/api/v1";
          description = "Base URL for an OpenAI-compatible endpoint (OpenAI, OpenRouter, DeepSeek, Groq, Gemini, or local llama.cpp/vLLM).";
        };
        command = lib.mkOption {
          type = lib.types.nullOr lib.types.str;
          default = null;
          example = "claude";
          description = "Your own Claude Code, if Virgil may use it (it then gets the catalogue's tools only).";
        };
      };

      voice.enable = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Put a speech model for Virgil into the system itself: whisper.cpp's
          (148 MB, from huggingface.co, at build time), for a machine that must
          hear without downloading anything later. Not needed to speak to him:
          the microphone in his window offers quicker models and says how
          large each is (guide/speech.json).
        '';
      };

      voice.language = lib.mkOption {
        type = lib.types.str;
        default =
          let
            code = lib.head (lib.splitString "_" config.i18n.defaultLocale);
          in
          if builtins.match "[a-z][a-z]" code != null then code else "en";
        defaultText = lib.literalExpression ''the system language's code: "de" for de_CH.UTF-8'';
        example = "auto";
        description = ''
          The language spoken to Virgil: "en", a code such as "de" or "fr",
          or "auto" to hear which one it is (a second or more slower, and
          less sure on a short sentence). English uses whisper.cpp's English
          model; anything else its multilingual one (also 148 MB).
        '';
      };

      flake = {
        dir = lib.mkOption {
          type = lib.types.str;
          default = "/etc/nixos";
          description = "Where this machine's flake is. System changes are built from a copy of it and put in place only after approval.";
        };
        host = lib.mkOption {
          type = lib.types.str;
          default = "tlonix";
          description = "The flake's nixosConfigurations name for this machine.";
        };
      };

      systemSettings = lib.mkOption {
        type = lib.types.nullOr lib.types.path;
        default = null;
        example = lib.literalExpression "./tlonix.json";
        description = ''
          The file in the machine's flake where Virgil writes, after you
          approve: apps you install, the local model, the system language and
          the battery's charge limit. The template points here.
        '';
      };

      keptSettings = lib.mkOption {
        type = lib.types.nullOr lib.types.path;
        default = null;
        example = lib.literalExpression "./home/settings.json";
        description = ''
          The file in the machine's flake where Virgil writes desktop
          settings a person Keeps. The template points at home/settings.json.
          The file is made writable by the users group so Keep needs no
          password; a rebuild reads it as part of the machine. Without this
          option, kept settings stay in ~/.config/tlonix/settings.json.
        '';
      };
    };

    light.enable = lib.mkOption {
      type = lib.types.bool;
      default = systemSettings.light or false;
      defaultText = lib.literalExpression "false, until Virgil's setup of a weak computer was approved";
      description = ''
        Tlonix for a computer with little memory or an old processor: memory
        is compressed before anything is written to the disk as swap (zram),
        files are not indexed in the background, windows appear and go
        without animation and nothing is blurred behind them, and Virgil
        starts when he is called instead of when you log in. Each of these is
        a default: a line of your own for the same thing wins.
      '';
    };

    keys = lib.mapAttrs (name: meta: lib.mkOption {
      type = keyType;
      default = meta.key;
      description = "${meta.does}. Null unbinds it. Change it here or in System Settings, Shortcuts.";
    }) scheme.actions;

    tiles.enable = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = ''
        Whether windows find their own places from the first login: one big,
        the others beside it, none on top of another. Off or on, Meta+Alt+T
        (`tlonix.keys.tiles`) changes it, and what a person chose last stays.
      '';
    };

    desktop.settings = lib.mkOption {
      type =
        with lib.types;
        attrsOf (
          attrsOf (
            attrsOf (
              nullOr (oneOf [
                bool
                int
                float
                str
              ])
            )
          )
        );
      default = { };
      example = lib.literalExpression ''
        {
          # The window buttons on the left, as on a Mac.
          kwinrc."org.kde.kdecoration2".ButtonsOnLeft = "XIA";
          kwinrc."org.kde.kdecoration2".ButtonsOnRight = "";
          # Tlonix's value for this key: gone, Plasma's own applies.
          plasmarc.Theme.name = null;
        }
      '';
      description = ''
        The desktop, written down: KDE's settings as file, group and key,
        placed in /etc/xdg, where Plasma reads them as the starting values
        for everybody on this machine. Tlonix's own choices are in here as
        defaults: a line of yours for the same key replaces Tlonix's, and
        `null` removes it. Whatever a person then changes by hand in System
        Settings is kept in their home folder and wins over all of this;
        nothing here is ever written over a person's choice.

        A group inside a group is written with `][` between the names, as
        KDE's files do: `"Greeter][Wallpaper"`.
      '';
    };

    packages = lib.mkOption {
      type = lib.types.attrsOf lib.types.package;
      readOnly = true;
      internal = true;
      description = "The packages this configuration of Tlonix is built from.";
    };
  };

  config = lib.mkIf cfg.enable (
    lib.mkMerge [
      # ── the base ────────────────────────────────────────────────────────
      {
        tlonix.packages = {
          inherit
            sky
            look
            guide
            desktop
            ;
          keys = keysPackage;
          inherit tiles screenshots cli;
        };

        # The system is one description in text, built with flakes.
        nix.settings.experimental-features = [
          "nix-command"
          "flakes"
        ];

        # It is NixOS, and says which one: `grep VARIANT /etc/os-release`.
        system.nixos.variant_id = lib.mkDefault "tlonix";
        system.nixos.variantName = lib.mkDefault "Tlonix";
        # The name people read: in /etc/os-release (NAME, PRETTY_NAME), in
        # the menu the computer starts with, in "About this System". What
        # programs look for stays as it was: ID=nixos, VARIANT_ID=tlonix.
        system.nixos.distroName = lib.mkDefault "Tlonix";

        # Every rebuild keeps the system before it, and the boot menu offers
        # them. Fifteen is enough to go back weeks and keeps a small boot
        # partition from filling up. Only the boot loader in use reads these.
        boot.loader.systemd-boot.configurationLimit = lib.mkDefault 15;
        boot.loader.grub.configurationLimit = lib.mkDefault 15;

        environment.systemPackages = [ cli ];

        # The terminal: read by every interactive bash, before ~/.bashrc.
        programs.bash.interactiveShellInit = lib.mkIf cfg.shell.comfort ''
          . ${shell}/share/tlonix/shell.bash
        '';
        # A project's own tools on entering its folder (and nix-direnv, so
        # a flake's shell is kept and not built again at every `cd`).
        programs.direnv.enable = lib.mkIf cfg.shell.comfort (lib.mkDefault true);

        # Where the machine's flake is, for `tlonix update` and `tlonix status`:
        # the same folder and configuration the automatic updates use.
        environment.etc."tlonix/cli.conf".text = ''
          flake=${config.tlonix.updates.flake}
          configuration=${config.tlonix.updates.configuration}
        ''
        # What `tlonix web` opens a website with, where no browser can do it.
        + lib.optionalString cfg.guide.enable "web_window=${lib.getExe guide.shell}\n";

        # A computer its owner linked to their account says once an hour how it
        # is (`tlonix account`). Until then the file is not there and nothing is
        # started. By the clock, because an hour counted from the last start
        # would never begin where the file was missing the first time.
        systemd.user.services.tlonix-account-report = {
          description = "Tell your tlonix.com account how this computer is";
          unitConfig.ConditionPathExists = "%S/tlonix/account.json";
          path = [ pkgs.systemd ];
          serviceConfig = {
            Type = "oneshot";
            ExecStart = "${lib.getExe cli} account report --hourly";
          };
        };
        # With `tlonix account steer on`, and never before: it asks the website
        # whether the owner wants something. Nothing connects to this computer.
        systemd.user.services.tlonix-account-listen = {
          description = "What your page on tlonix.com may ask of this computer";
          unitConfig.ConditionPathExists = "%S/tlonix/steer";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ];
          path = [
            pkgs.systemd
            pkgs.wireplumber
            pkgs.libcanberra-gtk3
            "/run/current-system/sw"
          ];
          serviceConfig = {
            ExecStart = "${lib.getExe cli} account listen";
            Restart = "on-failure";
            RestartSec = 30;
          };
        };
        systemd.user.timers.tlonix-account-report = {
          description = "Tell your tlonix.com account how this computer is, every hour";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ];
          unitConfig.DefaultDependencies = false; # (why: tlonix-look's timer)
          timerConfig = {
            OnCalendar = "hourly";
            RandomizedDelaySec = "10min";
          };
        };

        # The same page for a person, for `tlonix agents add` and `tlonix mcp`.
        environment.etc."tlonix/AGENTS.md".source = "${aboutForAgents}/AGENTS.md";
        environment.etc."tlonix/options.md".source = "${aboutForAgents}/options.md";
        environment.etc."tlonix/skill".source = "${aboutForAgents}/skill";
        environment.etc."tlonix/facts.json".text = builtins.toJSON agentFacts;
      }

      # Where each agent looks for a machine's own instructions. (Checked with
      # the programs themselves: distro/tests/agents-read.py. A file of your
      # own in one of these places wins.)
      (lib.mkIf cfg.agents.instructions {
        environment.etc = {
          "claude-code/CLAUDE.md".source = lib.mkDefault "${aboutForAgents}/AGENTS.md";
          "codex/skills/tlonix".source = lib.mkDefault "${aboutForAgents}/skill/tlonix";
          "opencode/opencode.json".text = lib.mkDefault (
            builtins.toJSON {
              "$schema" = "https://opencode.ai/config.json";
              instructions = [ "/etc/tlonix/AGENTS.md" ];
            }
          );
        };
      })

      # ── the look ────────────────────────────────────────────────────────
      (lib.mkIf cfg.look.enable {
        services.desktopManager.plasma6.enable = true;
        services.displayManager.sddm.enable = lib.mkDefault true;
        services.displayManager.sddm.wayland.enable = lib.mkDefault true;
        services.displayManager.defaultSession = lib.mkDefault "plasma"; # Plasma on Wayland

        # From the first second it is Tlonix: the emblem on black instead of
        # lines of text, and the disk's passphrase asked there (Esc shows the
        # text). The list of versions to go back to waits two seconds.
        # `boot.plymouth.enable = false;` brings the text back.
        boot.plymouth.enable = lib.mkDefault true;
        boot.plymouth.theme = lib.mkDefault "tlonix";
        boot.plymouth.themePackages = [ start ];
        boot.plymouth.font = lib.mkDefault "${pkgs.inter}/share/fonts/truetype/InterVariable.ttf";
        boot.kernelParams = lib.mkIf config.boot.plymouth.enable [ "quiet" ];
        boot.consoleLogLevel = lib.mkIf config.boot.plymouth.enable (lib.mkDefault 3);
        boot.loader.timeout = lib.mkDefault 2;

        # A tablet, or a laptop folded over: the picture turns with it. The
        # service starts only where there is a sensor for it.
        hardware.sensor.iio.enable = lib.mkDefault true;

        # NixOS's Plasma module starts two services that use the network
        # without being asked each time: the location service (it sends the
        # Wi-Fi networks in range to a server to learn where the machine is)
        # and the firmware updater (it fetches the list of firmware from the
        # Linux Vendor Firmware Service once a day). Tlonix leaves both off
        # until the configuration says otherwise, in one line each:
        #   services.fwupd.enable = true;      services.geoclue2.enable = true;
        # (tlonix.firmware.enable, in machine.nix, is the updater without its
        # daily look.)
        # (900: stronger than Plasma's default, weaker than your own line.)
        services.geoclue2.enable = lib.mkOverride 900 false;
        services.fwupd.enable = lib.mkOverride 900 false;

        # NixOS's Plasma module also installs KDE's mail and calendar
        # programs (KMail, Kontact, Merkuro), and with them a store for mail
        # and calendars that starts at every login, for everybody, whether
        # or not they ever open one of them: sixteen programs and a database,
        # measured by the check `weight`. Tlonix leaves them out until the
        # configuration asks:    programs.kde-pim.enable = true;
        programs.kde-pim.enable = lib.mkOverride 900 false;

        warnings = lib.optional (cfg.sky.location == null && (zone == null || placeless)) ''
          Tlonix: the sky has no place to be drawn for. ${
            if zone == null then
              "time.timeZone is not set"
            else
              "The time zone ${zone} names no city"
          }, and tlonix.sky.location is not given. Unless the time zone is set by
          hand on the running system, the wallpaper will say that it has no
          place, and the colours will not follow the sun. Set time.timeZone to
          your zone (for example "Europe/Lisbon"), or tlonix.sky.location.
        '';

        # The wallpaper, the colour schemes, the desktop, Klangy,
        # and the configured terminal; all found through /run/current-system/sw.
        environment.systemPackages = [
          (lib.hiPrio keysPackage)
          tiles
          sky
          look
          desktop
          terminalDesktopItem
          konsoleDefaults
          music
          musicDesktopItem
          plainNames
        ]
        ++ lib.optional wantsScreenshots screenshots
        ++ cfg.basics
        ++ terminalPackages;

        # A film opens in the player, not in the browser or nowhere.
        xdg.mime.defaultApplications = lib.mkIf (lib.elem pkgs.haruna cfg.basics) (
          lib.genAttrs [
            "video/mp4"
            "video/x-matroska"
            "video/webm"
            "video/quicktime"
            "video/x-msvideo"
            "video/mpeg"
            "video/ogg"
          ] (_: lib.mkDefault "org.kde.haruna.desktop")
        );

        # Tlonix's desktop, as defaults (see tlonix.desktop.settings).
        tlonix.desktop.settings = {
          # Light or dark in a terminal; a person's own is in ~/.config/tlonixrc.
          tlonixrc.Terminal.Colours = lib.mkDefault cfg.terminalColours;
          konsolerc."Desktop Entry".DefaultProfile = lib.mkDefault "Tlonix.profile";
          # The Global Theme: the panel a new person gets, the icons, and the splash.
          kdeglobals.KDE.LookAndFeelPackage = lib.mkDefault desktop.lookAndFeelId;
          kdeglobals.Icons.Theme = lib.mkDefault desktop.iconTheme;
          kdeglobals.General.TerminalApplication = lib.mkDefault terminalApp;
          # One typeface, from the bar to the last menu: the one the launcher,
          # the notices and Virgil are set in. (Writing Inter does not have
          # comes from Noto, as before. As Qt writes a font: family, size, …, weight.)
          kdeglobals.General.font = lib.mkDefault (uiFont 10);
          kdeglobals.General.menuFont = lib.mkDefault (uiFont 10);
          kdeglobals.General.toolBarFont = lib.mkDefault (uiFont 10);
          # Code, and everything that has to stand in columns.
          kdeglobals.General.fixed = lib.mkDefault "JetBrains Mono,10,-1,5,400,0,0,0,0,0,0,0,0,0,0,1";
          kdeglobals.General.smallestReadableFont = lib.mkDefault (uiFont 8);
          kdeglobals.WM.activeFont = lib.mkDefault (uiFont 10);
          ksplashrc.KSplash.Theme = lib.mkDefault desktop.lookAndFeelId;
          # The panel and what opens from it: dark glass, by day as well.
          plasmarc.Theme.name = lib.mkDefault desktop.style;
          # A window's title bar: its name, and on the right the three
          # buttons everybody looks for. Nothing on the left.
          kwinrc."org.kde.kdecoration2".ButtonsOnLeft = lib.mkDefault "";
          kwinrc."org.kde.kdecoration2".ButtonsOnRight = lib.mkDefault "IAX";
          # Virgil's window is dark by day too, so its title bar is as well.
          # (2: always. A person's own window rules, once there are any, are
          # shown and kept in System Settings beside this one.)
          kwinrulesrc.General.count = lib.mkIf cfg.guide.enable (lib.mkDefault 1);
          kwinrulesrc.General.rules = lib.mkIf cfg.guide.enable (lib.mkDefault "tlonix-virgil");
          kwinrulesrc.tlonix-virgil = lib.mkIf cfg.guide.enable {
            Description = lib.mkDefault "Virgil: a dark title bar";
            wmclass = lib.mkDefault "tlonix-guide";
            wmclassmatch = lib.mkDefault 1;
            decocolor = lib.mkDefault "TlonixNight";
            decocolorrule = lib.mkDefault 2;
          };
          # A screen plugged in later gets the sky and a bar at once (pkgs/look/screens).
          kwinrc.Plugins."com.tlonix.screensEnabled" = lib.mkDefault true;
          # Plasma takes its locked screen from its shell, so the shell is
          # ours: Plasma's own, with Tlonix's locked screen in it.
          plasmashellrc.Shell.ShellPackage = lib.mkDefault desktop.shellId;
          # The locked screen shows the sky too.
          kscreenlockerrc.Greeter.WallpaperPlugin = lib.mkDefault sky.pluginId;
          # The idle screen is the locked screen left alone. After five
          # minutes it comes; for its first minute any key or movement brings
          # the desktop back without a password. (Locked by hand, it asks at once.)
          kscreenlockerrc.Daemon.Timeout = lib.mkDefault 5;
          kscreenlockerrc.Daemon.LockGrace = lib.mkDefault 60;
          # Four desktops in one row, for Meta+Ctrl+1 to 4. (Virgil and System
          # Settings change how many; what a person has already stays.)
          kwinrc.Desktops.Number = lib.mkDefault 4;
          kwinrc.Desktops.Rows = lib.mkDefault 1;
          # Tiles (Meta+Alt+T): a little room between the windows, and three
          # arrangements, not twelve. Virgil's window stays where it is.
          kwinrc.Plugins.krohnkiteEnabled = lib.mkDefault cfg.tiles.enable;
          kwinrc."Script-krohnkite" =
            lib.genAttrs [ "screenGapLeft" "screenGapRight" "screenGapTop" "screenGapBottom" "screenGapBetween" ] (
              _: lib.mkDefault 10
            )
            // lib.genAttrs (map (l: "${l}LayoutEnabled") [
              "threeColumn"
              "spiral"
              "quarter"
              "stacked"
              "spread"
              "stair"
              "binaryTree"
              "cascade"
              "floating"
            ]) (_: lib.mkDefault false)
            // {
              tileLayoutOrder = lib.mkDefault 1;
              columnsLayoutOrder = lib.mkDefault 2;
              monocleLayoutOrder = lib.mkDefault 3;
              ignoreClass = lib.mkDefault "tlonix-guide";
            };
          # It reads text in these languages from the first picture on.
          spectaclerc.General.ocrLanguages = lib.mkDefault (lib.concatStringsSep "," readable);
          # Plugged in, the screen shows it for ten minutes before it goes
          # dark (Plasma: one). On battery Plasma's one minute stays.
          powerdevilrc."AC][Display".TurnOffDisplayIdleTimeoutWhenLockedSec = lib.mkDefault 600;
        };

        # The on-screen displays (the volume, the light, ...) are Tlonix's
        # own. Plasma finds its by the name of a module, and looks in our
        # folder first; only plasmashell is told. (Put in front of the paths
        # the session already has: Plasma's shell needs those too. And not
        # with QML_IMPORT_PATH, beside which Qt reads no QML2_IMPORT_PATH.)
        systemd.user.services.plasma-plasmashell = {
          overrideStrategy = "asDropin";
          enableDefaultPath = false;
          serviceConfig.ExecStart = [
            "" # (an empty line first: instead of Plasma's own, not after it)
            (pkgs.writeShellScript "tlonix-plasmashell" ''
              export QML2_IMPORT_PATH="${desktop}/${desktop.osd}''${QML2_IMPORT_PATH:+:$QML2_IMPORT_PATH}"
              exec ${pkgs.kdePackages.plasma-workspace}/bin/plasmashell --no-respawn
            '')
          ];
          # Ours and the plain one are never there together.
          # (Stopped in its first moment it would count as failed: forgotten.)
          serviceConfig.ExecStartPre = [
            "-${pkgs.systemd}/bin/systemctl --user stop tlonix-desktop-rescue.service"
            "-${pkgs.systemd}/bin/systemctl --user reset-failed tlonix-desktop-rescue.service"
          ];
          # Should it fall three times in a minute, systemd stops trying, and
          # a person would sit in front of a black screen. Then a plain one.
          # (systemd asks for it at every fall; it comes only at the last.)
          unitConfig.OnFailure = "tlonix-desktop-rescue.service";
        };
        # The plain desktop: Plasma's own shell and widgets, none of ours, in
        # a layout made new each time. It says what it is. The next login
        # tries Tlonix's own again.
        systemd.user.services.tlonix-desktop-rescue = {
          description = "A plain desktop, when Tlonix's own did not start";
          partOf = [ "graphical-session.target" ];
          enableDefaultPath = false;
          serviceConfig = {
            # (Not Type=dbus: systemd lets one unit only wait for a bus name,
            # and that is the desktop's own.)
            Type = "exec";
            Slice = "session.slice";
            # Only when systemd has given up: one fall is followed by a new
            # start of Tlonix's own, and that is better than this. It waits for
            # the outcome: asked while this is still looking, systemd does not
            # ask again, and after quick falls nobody would come at all.
            ExecCondition = pkgs.writeShellScript "tlonix-desktop-gave-up" ''
              trap 'exit 0' TERM # stopped, because Tlonix's own starts again: that is no failure
              for _ in $(${pkgs.coreutils}/bin/seq 300); do
                now=$(${pkgs.systemd}/bin/systemctl --user show -p Result -p ActiveState plasma-plasmashell.service)
                case "$now" in
                  *Result=start-limit-hit*) exit 0 ;;
                  *ActiveState=active*) exit 1 ;;
                esac
                ${pkgs.coreutils}/bin/sleep 0.2
              done
              exit 1
            '';
            ExecStartPre = "${pkgs.coreutils}/bin/rm -f %E/plasma-${desktop.rescueId}-appletsrc";
            ExecStart = "${pkgs.kdePackages.plasma-workspace}/bin/plasmashell --no-respawn --shell-plugin ${desktop.rescueId}";
            ExecStartPost = "-${pkgs.writeShellScript "tlonix-desktop-rescue-says" ''
              echo "Tlonix's own desktop did not start; this is the plain one."
              for _ in $(${pkgs.coreutils}/bin/seq 20); do
                ${pkgs.systemd}/bin/busctl --user call org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications Notify susssasa{sv}i \
                  Tlonix 0 dialog-warning "This is a plain desktop" \
                  "Tlonix's own did not start, so here is a plain one to go on with. Logging out and in tries again. If it stays like this, pick the version before in the list when the computer starts." \
                  0 0 0 >/dev/null 2>&1 && break
                ${pkgs.coreutils}/bin/sleep 1
              done
            ''}";
          };
        };
        environment.etc =
          lib.mapAttrs' (
            file: groups: lib.nameValuePair "xdg/${file}" { text = kconfig groups; }
          ) (lib.filterAttrs (_: groups: kconfig groups != "") cfg.desktop.settings)
          // {
            # Plasma keeps a person's panels in a file named after the shell.
            # So that nobody's panels start over the day the shell becomes
            # ours, theirs are carried across once, before the desktop starts.
            # A running timer is seen in the clock's panel; KClock's own card for
            # it stays in the notices all the time, and removing the timer while
            # the card is there can bring its service down.
            "xdg/kclockrc".text = "[Global]\ntimerNotification=Never\n";
            "xdg/plasma-workspace/env/tlonix-shell.sh".text = ''
              c="''${XDG_CONFIG_HOME:-$HOME/.config}"
              if [ ! -e "$c/plasma-${desktop.shellId}-appletsrc" ] && [ -e "$c/plasma-org.kde.plasma.desktop-appletsrc" ]; then
                cp "$c/plasma-org.kde.plasma.desktop-appletsrc" "$c/plasma-${desktop.shellId}-appletsrc"
              fi
            '';
          }
          // lib.optionalAttrs (cfg.terminal == "kitty-zellij") {
            "xdg/kitty/kitty.conf".text = kittyDefaultConf;
            "xdg/kitty/quick-access-terminal.conf".text = dropDownConf;
          }
          // lib.optionalAttrs (cfg.terminal == "kitty-zellij" || cfg.terminal == "ghostty") {
            # (Zellij looks in ~/.config/zellij, then here, and not in /etc/xdg.)
            "zellij/config.kdl".text = zellijDefaultConf;
          }
          // lib.optionalAttrs (cfg.terminal == "alacritty") {
            "alacritty/alacritty.toml".text = alacrittyDefaultConf;
          }
          // lib.optionalAttrs (cfg.terminal == "wezterm") {
            "xdg/wezterm/wezterm.lua".text = weztermDefaultConf;
          };

        # The faces the locked screen, the login and Virgil are set in.
        fonts.packages = [
          pkgs.inter
          pkgs.cormorant
          # The face for code, and the small pictures (folders, branches) that
          # tools in a terminal draw. Two small packages: the picture font
          # fills in for any face, so no patched copy of each is needed.
          pkgs.jetbrains-mono
          pkgs.nerd-fonts.symbols-only
        ];
        # What a program gets that asks only for "monospace": the terminal, the
        # editors. Before Plasma's own choice (Hack), and after a line of yours
        # with lib.mkBefore.
        fonts.fontconfig.defaultFonts.monospace = lib.mkOrder 900 [ "JetBrains Mono" ];

        # The login: Tlonix's own, in front of the sky. (900: stronger than
        # Plasma's default "breeze", weaker than your own line.)
        services.displayManager.sddm.theme = lib.mkOverride 900 "${desktop}/share/sddm/themes/${desktop.loginTheme}";
        # Its letters and its pointer, as on the desktop (NixOS says which
        # only for Plasma's own login).
        services.displayManager.sddm.settings.Theme = {
          Font = lib.mkDefault (uiFont 10);
          CursorTheme = lib.mkDefault "breeze_cursors";
          CursorSize = lib.mkDefault 24;
        };
        services.displayManager.sddm.wayland.compositorCommand = lib.mkIf (
          config.services.displayManager.sddm.wayland.compositor == "kwin"
        ) (lib.mkDefault "${loginScreen}");

        # A fingerprint reader unlocks the screen, once a finger is added in
        # System Settings (Users). The service runs only when it is asked, and
        # nothing else takes a finger for a password: not sudo, not the login.
        services.fprintd.enable = lib.mkDefault true;
        services.fprintd.enablePam = lib.mkDefault false;

        # Plasma's locked screen offers a fingerprint whenever it is not told
        # that there is none. Without the fingerprint service there is none,
        # and this says so, in the one way the lock screen understands.
        security.pam.services.kde-fingerprint = lib.mkIf (!config.services.fprintd.enable) {
          text = "auth required ${pkgs.linux-pam}/lib/security/pam_debug.so auth=authinfo_unavail\n";
        };

        # Day or night, by the sun, for whoever is logged in to Plasma.
        systemd.user.services.tlonix-look = {
          description = "Tlonix look: day or night colours, by the sun";
          serviceConfig = {
            Type = "oneshot";
            ExecStart = lib.getExe look;
          };
        };
        # The screens changed (KWin says so): the sky and a bar for a new one.
        # Its own service, because the one above stops with its timer when a
        # person has chosen to stay in day or night.
        systemd.user.services.tlonix-screens = {
          description = "Tlonix look: the sky and a bar on a new screen";
          serviceConfig = {
            Type = "oneshot";
            ExecStart = "${lib.getExe look} --screens";
          };
        };
        systemd.user.timers.tlonix-look = {
          description = "Look at the sun every ten minutes";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ];
          # Not part of timers.target, which is up before anybody's desktop:
          # with KDE's own timers that made a circle, and to get out of it
          # systemd left something running at every logout.
          unitConfig.DefaultDependencies = false;
          timerConfig = {
            OnActiveSec = "5s";
            OnCalendar = "*:0/10";
          };
        };

        # The terminals in the desktop's colours: at login, and whenever those
        # change, whoever changed them (the sun, Virgil, System Settings).
        # Nothing runs in between: systemd looks at the two files.
        systemd.user.services.tlonix-colours = {
          description = "The terminals in the desktop's colours";
          wantedBy = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ]; # the login does not wait for it
          # A slider in System Settings writes many times in a second.
          startLimitIntervalSec = 0;
          serviceConfig = {
            Type = "oneshot";
            ExecStart = lib.getExe' look "tlonix-colours";
          };
        };
        systemd.user.paths.tlonix-colours = {
          description = "Look for a change of the desktop's colours";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          pathConfig.PathChanged = [
            "%E/kdeglobals"
            "%E/tlonixrc"
          ];
        };
      })

      # ── a person's files, on a drive of theirs ──────────────────────────
      # Nothing of it starts before `tlonix backup setup` has written its file.
      # Then it looks for the drive every quarter of an hour, and backs up once
      # a day when it is there.
      {
        systemd.user.timers.tlonix-backup = {
          description = "Look for the drive with your backup";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ];
          # Not part of timers.target, like the look's: or logging out goes in a circle.
          unitConfig = {
            DefaultDependencies = false;
            ConditionPathExists = "%E/tlonix/backup.json";
          };
          timerConfig = {
            OnActiveSec = "3min";
            OnCalendar = "*:0/15";
          };
        };
        systemd.user.services.tlonix-backup = {
          description = "Your files, encrypted, onto your drive";
          unitConfig.ConditionPathExists = "%E/tlonix/backup.json";
          serviceConfig = {
            Type = "oneshot";
            ExecStart = "${cli}/bin/tlonix backup --by-itself";
            Nice = 10;
            IOSchedulingClass = "idle";
          };
        };
      }

      # ── a light machine ─────────────────────────────────────────────────
      (lib.mkIf cfg.light.enable {
        # Memory is compressed in memory first; an old disk is slow to swap to.
        zramSwap.enable = lib.mkDefault true;
        tlonix.desktop.settings = lib.mkIf cfg.look.enable {
          # No index of every file's contents, built in the background.
          baloofilerc."Basic Settings".Indexing-Enabled = lib.mkDefault false;
          # Windows appear and go at once; nothing is blurred behind a panel
          # or a menu (blur is drawn again with every frame behind it).
          kdeglobals.KDE.AnimationDurationFactor = lib.mkDefault 0;
          kwinrc.Plugins.blurEnabled = lib.mkDefault false;
          kwinrc.Plugins.contrastEnabled = lib.mkDefault false;
        };
      })

      # ── a local model service, off unless asked for ─────────────────────
      (lib.mkIf cfg.ai.local.enable {
        services.ollama.enable = true;
        # Downloaded once, when the system switches; then used offline.
        services.ollama.loadModels = [ cfg.ai.local.model ];
      })

      # ── Virgil, the guide ───────────────────────────────────────────────
      (lib.mkIf cfg.guide.enable {
        environment.systemPackages = [
          guide
          guideDesktopItem
          whyCrash
          inTerminal
          agents # "Ask Virgil about this" in the menu of a file
        ]
        ++ guideApps;

        # The flake file Keep writes: present, and writable by people on this
        # machine, so a desktop setting does not need a password.
        systemd.services.tlonix-kept-settings = lib.mkIf (cfg.guide.keptSettings != null) {
          description = "The flake file Virgil keeps desktop settings in";
          wantedBy = [ "multi-user.target" ];
          serviceConfig = {
            Type = "oneshot";
            RemainAfterExit = true;
          };
          script = ''
            dir="${cfg.guide.flake.dir}/home"
            file="$dir/settings.json"
            mkdir -p "$dir"
            if [ ! -f "$file" ]; then
              cat > "$file" <<'EOF'
{
  "about": "Settings kept with Virgil, the Tlonix guide, applied every time you log in. Edit by hand or by asking.",
  "settings": {},
  "packages": []
}
EOF
            fi
            chgrp users "$dir" "$file" || true
            chmod 0775 "$dir"
            chmod 0664 "$file"
          '';
        };

        environment.etc."tlonix/apps-missing.json" = lib.mkIf (missingApps != [ ]) {
          text = builtins.toJSON missingApps;
        };
        warnings = lib.optional (missingApps != [ ]) ''
          Tlonix: left out, because NixOS has no package of that name any more: ${lib.concatStringsSep ", " missingApps}.
          (${baseNameOf (toString cfg.guide.systemSettings)}, "packages")
        '';

        # A language chosen in Virgil, and approved, wins over the template's.
        i18n.defaultLocale = lib.mkIf (systemSettings ? language) (lib.mkOverride 90 systemSettings.language);

        # Each person's own service: their settings, their window, no root.
        systemd.user.services.tlonix-guide = {
          description = "Virgil, the Tlonix guide";
          # On a light machine he starts when he is called, not at login.
          wantedBy = lib.mkIf (!cfg.light.enable) [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [
            "graphical-session.target"
            "plasma-plasmashell.service"
          ];
          serviceConfig = {
            ExecStart = "${lib.getExe guide} serve";
            Restart = "on-failure";
            RestartSec = 3;
          };
          environment = {
            TLONIX_GUIDE_FLAKE = cfg.guide.flake.dir;
            TLONIX_GUIDE_HOST = cfg.guide.flake.host;
            TLONIX_GUIDE_SETTINGS =
              if cfg.guide.keptSettings != null then "${cfg.guide.flake.dir}/home/settings.json" else "user";
            TLONIX_WEATHER = if cfg.sky.weather.enable then "1" else "0";
            TLONIX_GUIDE_SHORTCUT = if cfg.keys.virgil == null then "" else cfg.keys.virgil;
            TLONIX_GUIDE_LISTEN_SHORTCUT = if cfg.keys.virgilSpeak == null then "" else cfg.keys.virgilSpeak;
            TLONIX_GUIDE_ALT_SHORTCUT = cfg.guide.altShortcut;
            TLONIX_GUIDE_SHORTCUTS = "declarative";
            TLONIX_KEYS_JSON = "${keysPackage}/share/tlonix/keys.json";
            TLONIX_GUIDE_PROVIDER = cfg.guide.provider.kind;
            TLONIX_GUIDE_LOCAL_MODEL = cfg.ai.local.model;
            TLONIX_GUIDE_WELCOME_ON_START = "1";
            TLONIX_GUIDE_VOICE_LANGUAGE = cfg.guide.voice.language;
            TLONIX_GUIDE_STANDARD_APPS = if cfg.guide.standardApps then "1" else "0";
            # How many versions the start menu holds; 0: all there are.
            TLONIX_GUIDE_VERSIONS =
              let
                menu = if config.boot.loader.grub.enable then config.boot.loader.grub else config.boot.loader.systemd-boot;
              in
              toString (if menu.configurationLimit == null then 0 else menu.configurationLimit);
          }
          // lib.optionalAttrs (cfg.guide.systemSettings != null) {
            TLONIX_GUIDE_SYSTEM_FILE = baseNameOf (toString cfg.guide.systemSettings);
          }
          // lib.optionalAttrs cfg.ai.local.enable {
            TLONIX_GUIDE_OLLAMA_URL = "http://127.0.0.1:${toString config.services.ollama.port}";
            TLONIX_GUIDE_OLLAMA_MODEL = cfg.ai.local.model;
          }
          // lib.optionalAttrs (cfg.guide.provider.model != null) {
            TLONIX_GUIDE_MODEL = cfg.guide.provider.model;
          }
          // lib.optionalAttrs (cfg.guide.provider.url != null) {
            TLONIX_GUIDE_OPENAI_URL = cfg.guide.provider.url;
          }
          // lib.optionalAttrs (cfg.guide.provider.command != null) {
            TLONIX_GUIDE_CLAUDE = cfg.guide.provider.command;
          }
          // lib.optionalAttrs cfg.guide.voice.enable {
            TLONIX_GUIDE_WHISPER_MODEL = "${
              if cfg.guide.voice.language == "en" then whisperModels.en else whisperModels.multilingual
            }";
          };
        };
      })

      # ── printing, after a yes ───────────────────────────────────────────
      (lib.mkIf cfg.printing.enable {
        services.printing.enable = lib.mkDefault true;
        # This one version finds a printer and cannot print on it. Their own fix,
        # until NixOS has the next version; then this is nothing.
        services.printing.package = lib.mkIf (pkgs.cups.version == "2.4.20") (
          lib.mkDefault (
            pkgs.cups.overrideAttrs (old: {
              patches = (old.patches or [ ]) ++ [ ../patches/cups-2.4.20-temporary-queues.patch ];
            })
          )
        );
        # CUPS finds driverless printers itself when a program asks. The old
        # helper that listens for them all day has had holes and stays off.
        services.printing.browsed.enable = lib.mkDefault false;
        services.avahi.enable = lib.mkDefault true;
        services.avahi.nssmdns4 = lib.mkDefault true;
        # Not services.ipp-usb, for current printers on a USB cable: with it
        # the computer announces its name and address to the network.
      })

      # ── the battery's charge limit, chosen in Virgil and approved ───────
      (lib.mkIf (cfg.guide.enable && systemSettings ? chargeLimit) {
        systemd.services.tlonix-charge-limit = {
          description = "Stop charging the battery at ${toString systemSettings.chargeLimit}%";
          wantedBy = [ "multi-user.target" ];
          serviceConfig = {
            Type = "oneshot";
            RemainAfterExit = true;
          };
          # Dell and others also keep a start threshold below the end one;
          # it is moved first when the limit goes down, after when it goes up.
          script = ''
            limit=${toString systemSettings.chargeLimit}
            for bat in /sys/class/power_supply/BAT*; do
              [ -w "$bat/charge_control_end_threshold" ] || continue
              if [ "$limit" -ge 100 ] && [ -w "$bat/charge_types" ]; then
                echo Standard > "$bat/charge_types" || true
              fi
              if [ -w "$bat/charge_control_start_threshold" ]; then
                echo $((limit - 5)) > "$bat/charge_control_start_threshold" 2>/dev/null || true
              fi
              echo "$limit" > "$bat/charge_control_end_threshold"
              if [ -w "$bat/charge_control_start_threshold" ]; then
                echo $((limit - 5)) > "$bat/charge_control_start_threshold" || true
              fi
            done
          '';
        };
      })
    ]
  );
}
