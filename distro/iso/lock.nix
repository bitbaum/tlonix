# The flake.lock the installer writes beside flake.nix: the NixOS and the
# Tlonix this image was built from, by their hashes. The image carries both,
# so the first build of the installed machine fetches neither.
#
# Its "original" entries must say what distro/template/flake.nix says, or Nix
# would write the lock again (and need the network for it); the installer
# passes --no-update-lock-file, so a difference stops the install test.
{
  # This flake, and the nixpkgs it is locked to.
  self,
  nixpkgs,
}:

let
  locked =
    input: github:
    # A commit, when this was built from one: the same lock `nix flake lock`
    # would write for it. From a tree with changes not yet committed there is
    # no commit to name, and the lock names the copy in the store instead.
    if input ? rev then
      github
      // {
        type = "github";
        inherit (input) rev narHash lastModified;
      }
    else
      {
        type = "path";
        path = input.outPath;
        inherit (input) narHash lastModified;
      };

  nixos = {
    owner = "NixOS";
    repo = "nixpkgs";
  };
  tlonix = {
    owner = "bitbaum";
    repo = "tlonix";
  };
in
{
  version = 7;
  root = "root";
  nodes = {
    root.inputs = {
      nixpkgs = "nixpkgs";
      tlonix = "tlonix";
    };
    nixpkgs = {
      locked = locked nixpkgs nixos;
      original = nixos // {
        type = "github";
        ref = "nixos-26.11";
      };
    };
    tlonix = {
      inputs.nixpkgs = [ "nixpkgs" ];
      locked = locked self tlonix;
      original = tlonix // {
        type = "github";
        ref = "stable";
      };
    };
  };
}
