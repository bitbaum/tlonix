# Loki Desktop, from the same commit as the agent (source.json). The package
# is Loki's own nix/desktop.nix: PipeWire is on its library path, which
# Wayland capture needs. Tlonix does not keep a second copy of that file.
#
#   nix eval --raw .#...  (the screen helper uses this package)
{
  lib,
  pkgs,
  callPackage,
  fetchFromGitHub,
  npmHooks,
  fetchNpmDeps,
  pnpmConfigHook,
  fetchPnpmDeps,
  pnpm,
}:

let
  source = lib.importJSON ./source.json;
  loki = fetchFromGitHub {
    owner = "bitbaum";
    repo = "loki";
    inherit (source) rev;
    hash = source.desktopHash;
  };
in
callPackage "${loki}/nix/desktop.nix" {
  npmConfigHook = npmHooks.npmConfigHook;
  inherit
    fetchNpmDeps
    pnpmConfigHook
    fetchPnpmDeps
    pnpm
    ;
}
