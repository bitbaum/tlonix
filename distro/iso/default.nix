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
  system,
}:

let
  pkgs = nixpkgs.legacyPackages.${system};

  # The emblem and the logo, drawn at the sizes they are shown at.
  art = pkgs.callPackage ./art.nix { };

  installer = pkgs.callPackage ./installer {
    inherit art;
    template = ../template/flake.nix;
    keptSettings = ../template/home/settings.json;
    lock = import ./lock.nix { inherit self nixpkgs; };
    emblem = ../pkgs/sky/package/contents/art/emblem.svg;
  };

  # A machine as the installer leaves it (installed.nix). The stick carries
  # it, and what its parts are built from (live.nix).
  installed =
    (nixpkgs.lib.nixosSystem {
      inherit system;
      modules = [
        self.nixosModules.tlonix
        ./installed.nix
      ];
    }).config;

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
          installer
          installed
          art
          ;
      };
      modules = [
        self.nixosModules.tlonix
        ./live.nix
        extra
      ];
    };
in
{
  inherit installer live;
  iso = (live { }).config.system.build.isoImage;
}
