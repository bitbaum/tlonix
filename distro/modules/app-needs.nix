# The apps that need more than their package: a kernel module, a service, a
# rule for a device, an open port. Everything else in guide/apps.json is a
# package and nothing more, and does not belong in here.
#
# What an entry is made of:
#   says     words of the shop's own sentence (`summary` in guide/apps.json)
#            that tell of it. Virgil shows that sentence before the yes, and
#            the check `apps` fails when the words are not in it.
#   brings   true when `config` installs the program itself, so that it is
#            not installed a second time without what it needs.
#   config   what is switched on once the app is among the installed ones.
#            Defaults (lib.mkDefault): a person's own line wins. Nobody joins
#            a group, and no more is opened than `says` tells.
{
  config,
  lib,
  pkgs,
  # What Virgil wrote into the machine's flake after a yes.
  asked,
}:

let
  on = lib.mkDefault true;

  # Radio sticks sold as television receivers: the kernel takes them for
  # television, and then no radio program gets them. (That a person may use
  # the stick is systemd's own rule.) The list is NixOS's, hardware/rtl-sdr.nix,
  # without the group that module makes.
  radio.boot.blacklistedKernelModules = [
    "dvb_usb_rtl28xxu"
    "e4000"
    "rtl2832"
  ];

  # Games for Windows are often 32-bit programs, and need drivers of their kind.
  games = lib.mkIf pkgs.stdenv.hostPlatform.isx86_64 {
    hardware.graphics.enable = on;
    hardware.graphics.enable32Bit = on;
    services.pipewire.alsa.support32Bit = on;
  };

  containers = {
    says = "without root";
    brings = true;
    config.tlonix.containers.enable = lib.mkDefault (asked.containers or true); # (machine.nix)
  };
in
{
  docker = containers;
  podman = containers;

  platformio-core = {
    says = "with their probes";
    brings = true;
    config.tlonix.boards.enable = lib.mkDefault (asked.boards or true); # (machine.nix)
  };

  obs-studio = {
    says = "a part of the kernel (v4l2loopback)";
    brings = true;
    config.programs.obs-studio = {
      enable = on;
      enableVirtualCamera = on;
    };
  };

  # PipeWire is a JACK server already; Ardour only has to be shown its
  # library, and only Ardour is. (NixOS's switch for it shows it to every
  # program of everybody, and is on its way out.) The short buffer is asked
  # for by Ardour while it runs, not set for the whole computer.
  ardour = {
    says = "qpwgraph";
    config = {
      security.rtkit.enable = on; # sound comes before other work, for whoever asks
      environment.systemPackages = [
        pkgs.qpwgraph
        pkgs.pipewire.jack # pw-jack, for other programs that want JACK
        (lib.hiPrio (
          pkgs.runCommand "ardour-with-jack" { } ''
            mkdir -p $out/share/applications
            for f in ${pkgs.ardour}/share/applications/*.desktop; do
              sed 's|^Exec=|&env PIPEWIRE_LATENCY=256/48000 ${pkgs.pipewire.jack}/bin/pw-jack |' "$f" > $out/share/applications/''${f##*/}
            done
          ''
        ))
      ];
    };
  };

  steam = {
    says = "32-bit graphics drivers and the rules for game controllers";
    brings = true;
    config = lib.mkMerge [
      { programs.steam.enable = on; }
      games
    ];
  };

  lutris = {
    says = "32-bit graphics drivers";
    config = games;
  };

  tailscale = {
    says = "a service that runs whenever the computer does";
    brings = true;
    config.services.tailscale = {
      enable = on;
      # It would send its log to its maker.
      disableUpstreamLogging = on;
    };
  };

  localsend = {
    says = "opens port 53317";
    brings = true;
    config.programs.localsend.enable = on;
  };

  # The program's own service for one person. (NixOS's module is for a
  # service of the system, under a user of its own.)
  syncthing = {
    says = "starts when you log in, and opens ports 22000 and 21027";
    config = lib.mkIf (!config.services.syncthing.enable) {
      systemd.packages = [ pkgs.syncthing ];
      systemd.user.services.syncthing = {
        wantedBy = [ "graphical-session.target" ];
        partOf = [ "graphical-session.target" ];
      };
      networking.firewall.allowedTCPPorts = [ 22000 ];
      networking.firewall.allowedUDPPorts = [
        22000
        21027
      ];
    };
  };

  # libvirt asks for the person's password where others put them into a group.
  virt-manager = {
    says = "a service that runs them as root";
    brings = true;
    config = {
      programs.virt-manager.enable = on;
      virtualisation.libvirtd.enable = on;
    };
  };

  pulseview = {
    says = "the rules that make the instrument yours to use";
    brings = true;
    config = {
      programs.pulseview.enable = on;
      users.groups.plugdev = { }; # named in those rules; nobody is in it
    };
  };

  gqrx = {
    says = "no longer be a television receiver";
    config = radio;
  };
  sdrpp = {
    says = "no longer be a television receiver";
    config = radio;
  };
}
