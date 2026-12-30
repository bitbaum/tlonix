# The Tlonix image: one file that starts a computer from a USB stick, shows
# the desktop without touching the disk, and can install it.
#
#   nix build .#iso          the image (x86_64-linux), in result/iso/
#   nix build .#installer    the installer alone
#
# live.nix       the system on the stick
# installer/     the installer: what it asks, how it looks, what it writes
# art.nix        the emblem and the logo, drawn for the installer and the start
# lock.nix       the flake.lock an installed machine starts with
# installed.nix  a machine as the installer leaves it, used to put on the
#                stick everything such a machine is built from
{
  self,
  nixpkgs,
  # Loki's source, which this flake's lock pins: the stick carries it so an
  # install with no network can evaluate Tlonix.
  loki,
  system,
}:

let
  pkgs = nixpkgs.legacyPackages.${system};

  # The emblem and the logo, drawn at the sizes they are shown at.
  art = pkgs.callPackage ./art.nix { };

  installer = pkgs.callPackage ./installer {
    inherit art;
    template = ../template/flake.nix;
    lock = import ./lock.nix { inherit self nixpkgs loki; };
    emblem = ../pkgs/sky/package/contents/art/emblem.svg;
  };

  # A machine as the installer leaves it (installed.nix). The stick carries
  # it, and what its parts are built from (live.nix).
  machine =
    extra:
    (nixpkgs.lib.nixosSystem {
      inherit system;
      modules = [
        self.nixosModules.tlonix
        ./installed.nix
        extra
      ];
    }).config;
  installed = machine { };
  # Installed from the menu's line with the newest Linux: this line is what
  # NixOS's job adds to configuration.nix then.
  installedNewest = machine { boot.kernelPackages = pkgs.linuxPackages_latest; };

  # The image as a NixOS system; `extra` is for the tests, which add the
  # test driver's back door and pack the stick faster.
  live =
    extra:
    nixpkgs.lib.nixosSystem {
      inherit system;
      specialArgs = {
        inherit
          self
          nixpkgs
          loki
          installer
          installed
          installedNewest
          art
          ;
      };
      modules = [
        self.nixosModules.tlonix
        ./live.nix
        extra
      ];
    };

  # The same image packed in one minute instead of eighteen, and a tenth
  # larger: for the checks of a change. What is released is never this one.
  quick.isoImage.squashfsCompression = "zstd -Xcompression-level 3";
in
{
  inherit installer live quick;
  iso = (live { }).config.system.build.isoImage;
  isoQuick = (live quick).config.system.build.isoImage;
}
