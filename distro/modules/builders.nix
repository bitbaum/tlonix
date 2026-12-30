# What a person who builds things meets in the first hour, and what a plain
# NixOS answers with an error: a program from the web, a closed app they chose,
# a key with a passphrase, a board on a cable, a command that is not there.
#
# Every line is a default (lib.mkDefault): your own line for the same option
# wins, and `false` takes a thing out.
{
  config,
  options,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix;

  # The names of the closed programs a person said yes to, one by one, in
  # Virgil's window (guide/server/system.mjs writes them beside `packages`).
  file = cfg.guide.systemSettings;
  agreed =
    if file != null && builtins.pathExists file then (lib.importJSON file).unfree or [ ] else [ ];
in
{
  options.tlonix.shell.tools = lib.mkOption {
    type = lib.types.listOf lib.types.package;
    default = [
      pkgs.ripgrep
      pkgs.fd
      pkgs.jq
      pkgs.unzip
    ];
    defaultText = lib.literalExpression "[ pkgs.ripgrep pkgs.fd pkgs.jq pkgs.unzip ]";
    example = lib.literalExpression "[ ]";
    description = ''
      The small tools projects and coding helpers expect to find, beside git
      (`programs.git.enable`). They take no name that was there before: `grep`,
      `find` and `ls` stay what they are. An empty list leaves them out.
    '';
  };

  config = lib.mkMerge [
    # Closed programs: only the ones agreed to, never all of them. (Where the
    # package set is given from outside, NixOS refuses settings beside it.)
    (lib.mkIf (cfg.enable && agreed != [ ] && !options.nixpkgs.pkgs.isDefined) {
      nixpkgs.config.allowUnfreePackages = agreed;
    })

    (lib.mkIf cfg.enable {
      programs.git.enable = lib.mkDefault true;
      environment.systemPackages = cfg.shell.tools;

      # A key with a passphrase asks once per login, not at every push.
      # (Not where another program already keeps the keys.)
      programs.ssh.startAgent = lib.mkDefault (
        !config.programs.gnupg.agent.enableSSHSupport && !config.services.gnome.gcr-ssh-agent.enable
      );
      # Last in the file, so that a person's own block for a host comes first.
      programs.ssh.hosts."*" = {
        order = lib.mkDefault 10000;
        AddKeysToAgent = lib.mkDefault true;
      };

      # What npm, pip, uv, cargo and the like put into ~/.local/bin is found.
      environment.localBinInPath = lib.mkDefault true;
    })

    (lib.mkIf (cfg.enable && cfg.look.enable) {
      # Programs built for any Linux start here too: a download, an editor's
      # own server, a coding helper from npm. nix-ld is the loader they ask
      # for by name; the libraries are the ones AppImages may count on.
      programs.nix-ld.enable = lib.mkDefault true;
      programs.nix-ld.libraries = pkgs.appimageTools.defaultFhsEnvArgs.multiPkgs pkgs ++ [ pkgs.gtk3 ];
      programs.appimage.enable = lib.mkDefault true;
      programs.appimage.binfmt = lib.mkDefault true;
      # Scripts that begin with #!/bin/bash.
      systemd.tmpfiles.rules = [ "L+ /bin/bash - - - - ${pkgs.bashInteractive}/bin/bash" ];

      # Headphones, a mouse, a keyboard. Without this Plasma shows no
      # Bluetooth at all, and the computer looks as if it had none.
      hardware.bluetooth.enable = lib.mkDefault true;

      # A board on a USB cable (Arduino, ESP32, a printer's serial port)
      # belongs to the person at the screen, by the rule systemd has for
      # cameras: no group, and nobody who is only logged in from afar. The
      # number has to be below 73, where systemd hands the devices out.
      services.udev.packages = [
        (pkgs.writeTextFile {
          name = "tlonix-serial-rules";
          destination = "/lib/udev/rules.d/70-tlonix-serial.rules";
          text = ''
            SUBSYSTEM=="tty", KERNEL=="ttyUSB[0-9]*|ttyACM[0-9]*", TAG+="uaccess"
          '';
        })
      ];

      # The same widths as Calibri and Cambria, so that a Word or PowerPoint
      # file from elsewhere keeps its lines and pages.
      fonts.packages = [
        pkgs.carlito
        pkgs.caladea
      ];
    })
  ];
}
