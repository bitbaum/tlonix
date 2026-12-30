# The flake.lock the installer writes beside flake.nix: the NixOS and the
# Tlonix this image was built from, by their hashes, and the Loki source
# that Tlonix's own lock names. The image carries all three, so the first
# build of the installed machine fetches none of them.
#
# Its "original" entries must say what distro/template/flake.nix and
# Tlonix's flake.nix say, or Nix would write the lock again (and need the
# network for it); the installer passes --no-update-lock-file, so a
# difference stops the install test. Tlonix's outputs take `loki`, so the
# lock must record that input: without it Nix calls those outputs without
# `loki` and the flake appears to have no `nixosConfigurations.tlonix`.
{
  # This flake, the nixpkgs it is locked to, and Loki's source.
  self,
  nixpkgs,
  loki,
}:

let
  locked =
    input: github:
    # A commit, when this was built from one: the same lock `nix flake lock`
    # would write for it. From a tree with changes not yet committed there is
    # no commit to name, and the lock names the copy in the store instead.
    # Neither can a whole clone: GitHub's archive of the same commit leaves the
    # website out (.gitattributes), so its hash is another one, and a machine
    # that fetched it would be told the hashes do not match. A released image
    # is therefore built from GitHub's address (release-iso.yml).
    if input ? rev && !builtins.pathExists (input.outPath + "/site/index.html") then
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
  # The same address as inputs.loki in this repository's flake.nix.
  lokiSource = {
    owner = "bitbaum";
    repo = "loki";
    inherit (loki) rev;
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
      inputs = {
        nixpkgs = [ "nixpkgs" ];
        loki = "loki";
      };
      locked = locked self tlonix;
      original = tlonix // {
        type = "github";
        ref = "stable";
      };
    };
    loki = {
      flake = false;
      locked = locked loki lokiSource;
      original = lokiSource // {
        type = "github";
      };
    };
  };
}
