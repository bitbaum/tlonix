# Tlonix as a NixOS module.
#
#   imports = [ tlonix.nixosModules.tlonix ];
#   tlonix.enable = true;
#
# Version 0.1 is the look and the base on top of an existing NixOS. It names
# no user, no machine and no place: everything per-person is a default that
# person can change, and nothing proprietary is switched on.
{
  config,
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
  };
  look = pkgs.callPackage ../pkgs/look {
    inherit sky;
    defaultLocation = location;
  };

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
        Let the sky show the real weather. This is the one network call
        Tlonix adds to a machine: every 15 minutes the wallpaper asks
        api.open-meteo.com for the weather at the place above, rounded to 0.1
        degree, and sends nothing else. `false` makes no call; the sun, the
        moon and the stars are computed on the machine either way.
      '';
    };

    ai.local.enable = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = ''
        Run Ollama, a service for language models that work on this machine
        without the network. It only starts the service: no model is
        downloaded and nothing uses it yet.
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
        tlonix.packages = { inherit sky look; };

        # The system is one description in text, built with flakes.
        nix.settings.experimental-features = [
          "nix-command"
          "flakes"
        ];

        # It is NixOS, and says which one: `grep VARIANT /etc/os-release`.
        system.nixos.variant_id = lib.mkDefault "tlonix";
        system.nixos.variantName = lib.mkDefault "Tlonix";

        # Every rebuild keeps the system before it, and the boot menu offers
        # them. Fifteen is enough to go back weeks and keeps a small boot
        # partition from filling up. Only the boot loader in use reads these.
        boot.loader.systemd-boot.configurationLimit = lib.mkDefault 15;
        boot.loader.grub.configurationLimit = lib.mkDefault 15;
      }

      # ── the look ────────────────────────────────────────────────────────
      (lib.mkIf cfg.look.enable {
        services.desktopManager.plasma6.enable = true;
        services.displayManager.sddm.enable = lib.mkDefault true;
        services.displayManager.sddm.wayland.enable = lib.mkDefault true;
        services.displayManager.defaultSession = lib.mkDefault "plasma"; # Plasma on Wayland

        # NixOS's Plasma module starts two services that use the network
        # without being asked each time: the location service (it sends the
        # Wi-Fi networks in range to a server to learn where the machine is)
        # and the firmware updater (it fetches the list of firmware from the
        # Linux Vendor Firmware Service once a day). Tlonix leaves both off
        # until the configuration says otherwise, in one line each:
        #   services.fwupd.enable = true;      services.geoclue2.enable = true;
        # (900: stronger than Plasma's default, weaker than your own line.)
        services.geoclue2.enable = lib.mkOverride 900 false;
        services.fwupd.enable = lib.mkOverride 900 false;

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

        # The wallpaper, the colour schemes, and the script Plasma runs once
        # per user to choose the sky; all found through /run/current-system/sw.
        environment.systemPackages = [
          sky
          look
        ];

        # Day or night, by the sun, for whoever is logged in to Plasma.
        systemd.user.services.tlonix-look = {
          description = "Tlonix look: day or night colours, by the sun";
          unitConfig.ConditionEnvironment = "XDG_CURRENT_DESKTOP=KDE";
          serviceConfig = {
            Type = "oneshot";
            ExecStart = lib.getExe look;
          };
        };
        systemd.user.timers.tlonix-look = {
          description = "Look at the sun every ten minutes";
          wantedBy = [ "graphical-session.target" ];
          partOf = [ "graphical-session.target" ];
          after = [ "graphical-session.target" ];
          timerConfig = {
            OnActiveSec = "5s";
            OnCalendar = "*:0/10";
          };
        };
      })

      # ── a local model service, off unless asked for ─────────────────────
      (lib.mkIf cfg.ai.local.enable {
        services.ollama.enable = true;
      })
    ]
  );
}
