# The machine under somebody who builds things: containers, the graphics card,
# and a local model that uses it. All of it is off until a line, or a yes to
# Virgil, says otherwise.
#
# Every setting in here is a default (lib.mkDefault): your own line for the
# same NixOS option wins.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix;
  # What Virgil wrote into the machine's flake after a yes.
  file = cfg.guide.systemSettings;
  asked = if file != null && builtins.pathExists file then lib.importJSON file else { };

  nvidia = cfg.graphics.nvidia;
  # The packages under NVIDIA's own licence, by the names NixOS asks for.
  # (For the older cards its part inside the kernel is closed as well.)
  closed = [
    "nvidia-x11"
    "nvidia-settings"
  ]
  ++ lib.optional (nvidia == "older") "nvidia-kernel-modules";
in
{
  options.tlonix = {
    containers.enable = lib.mkOption {
      type = lib.types.bool;
      default = asked.containers or false;
      defaultText = lib.literalExpression "false, until Docker or Podman was installed through Virgil (app-needs.nix)";
      description = ''
        Containers, without giving any program the whole computer. They are
        run by Podman, as the person who starts them; `docker` and `docker
        compose` are the same commands as everywhere, and programs that look
        for Docker's socket find that person's own. No service runs as root
        for it and nobody joins a group. A short image name (`postgres`) is
        looked up on docker.io. With NVIDIA's driver
        (`tlonix.graphics.nvidia`) a container can be given the card:
        `docker run --device nvidia.com/gpu=all …`.
      '';
    };

    boards.enable = lib.mkOption {
      type = lib.types.bool;
      default = asked.boards or false;
      defaultText = lib.literalExpression "false, until PlatformIO was installed through Virgil (app-needs.nix)";
      description = ''
        Tools for small boards (Arduino, ESP32, Raspberry Pi Pico, STM32):
        arduino-cli, PlatformIO, esptool, picotool, probe-rs, OpenOCD, stlink
        and tio, a terminal for serial ports. The probes work without being
        root. (The serial port of a board on a USB cable works without this.)
      '';
    };

    graphics.nvidia = lib.mkOption {
      type = lib.types.nullOr (
        lib.types.enum [
          "current"
          "older"
        ]
      );
      default = asked.graphics.nvidia or null;
      defaultText = lib.literalExpression "null";
      example = "current";
      description = ''
        NVIDIA's own driver, for a computer with an NVIDIA card:

        - `"current"`: GeForce GTX 16, RTX 20 and everything newer.
        - `"older"`: GeForce GTX 750, 900 and 10, and Titan V. NVIDIA's
          present driver leaves these out; they get its 580 series.
        - `null`: the free driver that comes with NixOS. Right for every card
          older than those, and for every computer without one.

        `tlonix doctor` says which of them a computer has. The driver is not
        free software, so its packages have to be allowed by name:
        `nixpkgs.config.allowUnfreePackages = [ "nvidia-x11" "nvidia-settings" ];`
        and, for `"older"`, `"nvidia-kernel-modules"` too. In the file Virgil
        writes: `"graphics": { "nvidia": "current" }` and the names under
        `"unfree"`. It is downloaded from download.nvidia.com. Laptops with two graphics
        chips need NixOS's `hardware.nvidia.prime` as well; Tlonix does not
        set that up yet.
      '';
    };

    firmware.enable = lib.mkOption {
      type = lib.types.bool;
      default = asked.firmware or false;
      defaultText = lib.literalExpression "false";
      description = ''
        Update the firmware of this computer and of what is plugged into it
        (fwupd), when you ask: `fwupdmgr refresh` gets the list of what there
        is, `fwupdmgr get-updates` shows what is offered, `fwupdmgr update`
        asks before each one. Nothing is fetched or offered by itself: NixOS's
        daily look for the list is taken out. It asks fwupd.org, the Linux
        Vendor Firmware Service, where the makers put their updates.
      '';
    };

    ai.local.gpu = lib.mkOption {
      type = lib.types.bool;
      default = asked.ai.gpu or (nvidia != null);
      defaultText = lib.literalExpression "true with tlonix.graphics.nvidia, else false";
      description = ''
        Let the local model service (`tlonix.ai.local.enable`) use the
        graphics card. One free engine (Ollama with Vulkan) does it for AMD,
        Intel and NVIDIA. Without a card it can use, it works on the
        processor as before. Off where the graphics chip is part of the
        processor, unless you say so: whether it is quicker there has not
        been measured.
      '';
    };
  };

  config = lib.mkIf cfg.enable (
    lib.mkMerge [
      (lib.mkIf cfg.containers.enable {
        virtualisation.podman.enable = lib.mkDefault true;
        virtualisation.podman.dockerCompat = lib.mkDefault (!config.virtualisation.docker.enable);
        # Services in one compose file find each other by name, also for root.
        virtualisation.podman.defaultNetwork.settings.dns_enabled = lib.mkDefault true;
        virtualisation.containers.registries.settings.unqualified-search-registries = lib.mkDefault [
          "docker.io"
        ];
        # `docker compose` is Docker's own program, and says nothing about that.
        virtualisation.containers.containersConf.settings.engine.compose_warning_logs = lib.mkDefault false;
        environment.etc."containers/nodocker".text = "";
        environment.systemPackages = [
          pkgs.docker-compose
          pkgs.distrobox
        ];
        # The socket of root's own Podman is not opened, unless you ask for it.
        systemd.sockets.podman.wantedBy = lib.mkIf (!config.virtualisation.podman.dockerSocket.enable) (
          lib.mkForce [ ]
        );
        # Podman's module starts each person's own socket when it is called.
        # (Beside Docker itself, programs go on finding Docker.)
        environment.extraInit = lib.mkIf config.virtualisation.podman.dockerCompat ''
          if [ -z "''${DOCKER_HOST:-}" ] && [ -n "''${XDG_RUNTIME_DIR:-}" ]; then
            export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/podman/podman.sock"
          fi
        '';
      })

      (lib.mkIf cfg.boards.enable {
        environment.systemPackages = [
          pkgs.arduino-cli
          pkgs.platformio-core
          pkgs.esptool
          pkgs.tio
          pkgs.picotool
          pkgs.probe-rs-tools
          pkgs.openocd
          pkgs.stlink
        ];
        # PlatformIO tells its maker how it is used unless it is told not to.
        environment.sessionVariables.PLATFORMIO_SETTING_ENABLE_TELEMETRY = lib.mkDefault "no";
        # Their probes belong to the person at the screen. (Not stlink's own
        # rules, which give them to everybody; these two name the same ones.)
        services.udev.packages = [
          pkgs.openocd
          pkgs.probe-rs-tools
          pkgs.picotool
        ];
        users.groups.plugdev = { }; # named in those rules; nobody is in it
      })

      (lib.mkIf (nvidia != null) {
        assertions = [
          {
            # Asked of the package itself, so that every way of allowing it counts.
            assertion = lib.all (p: (builtins.tryEval p.drvPath).success) (
              [ config.hardware.nvidia.package ]
              ++ lib.optional config.hardware.nvidia.nvidiaSettings config.hardware.nvidia.package.settings
              ++ config.boot.extraModulePackages
            );
            message = ''
              Tlonix: tlonix.graphics.nvidia uses NVIDIA's own driver, which is not free software.
              If you accept NVIDIA's licence (https://www.nvidia.com/content/DriverDownloads/licence.php), allow it by name:
                nixpkgs.config.allowUnfreePackages = [ ${lib.concatMapStringsSep " " (n: ''"${n}"'') closed} ];
            '';
          }
        ];
        services.xserver.videoDrivers = lib.mkDefault [ "nvidia" ]; # (this is what switches NixOS's module on)
        hardware.graphics.enable = lib.mkDefault true;
        hardware.nvidia.branch = lib.mkIf (nvidia == "older") (lib.mkDefault "legacy_580");
        # The open kernel modules know the cards from the GTX 16 and RTX 20 on, and no older one.
        hardware.nvidia.open = lib.mkDefault (nvidia == "current");
        hardware.nvidia-container-toolkit.enable = lib.mkIf cfg.containers.enable (lib.mkDefault true);
        # A Python package that brings its own CUDA finds the driver.
        programs.nix-ld.libraries = [
          config.hardware.graphics.package
        ]
        ++ config.hardware.graphics.extraPackages;
      })

      (lib.mkIf cfg.firmware.enable {
        # (890: before the look's "off", which is 900; after a line of yours.)
        services.fwupd.enable = lib.mkOverride 890 true;
        systemd.timers.fwupd-refresh.wantedBy = lib.mkForce [ ];
        # With fwupd, Plasma would bring its app store too, whose helper looks
        # for updates by itself after every login.
        environment.plasma6.excludePackages = lib.mkIf (!config.services.flatpak.enable) [
          pkgs.kdePackages.discover
        ];
      })

      (lib.mkIf cfg.look.enable {
        # Sound is moved on time also while the processor is busy: PipeWire may
        # ask for precedence. (NixOS's other desktops have this on, Plasma's not.)
        security.rtkit.enable = lib.mkDefault true;
        # Films are decoded by an Intel chip, where there is one, and not by
        # the processor. The free build; the full one (intel-media-driver, which
        # also encodes more) wins over it when you add it yourself.
        hardware.graphics.extraPackages = lib.mkIf pkgs.stdenv.hostPlatform.isx86_64 [
          (lib.lowPrio pkgs.intel-media-driver-free)
        ];
      })

      (lib.mkIf cfg.ai.local.gpu {
        # Not Ollama's CUDA build: NixOS's cache does not hold it, and every
        # update would be compiled here for an hour.
        services.ollama.package = lib.mkDefault pkgs.ollama-vulkan;
        # (The package means to switch this on by itself, and does not.)
        services.ollama.environmentVariables.OLLAMA_VULKAN = lib.mkDefault "1";
      })
    ]
  );
}
