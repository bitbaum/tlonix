# Loki Desktop, from the same commit as the agent (source.json). The package
# is Loki's own nix/desktop.nix: PipeWire is on its library path, which
# Wayland capture needs. Tlonix does not keep a second copy of that file.
# The source is the flake input `loki`, so evaluating the module does not
# fetch a derivation (nix flake check --no-build).
{
  callPackage,
  fetchNpmDeps,
  pnpmConfigHook,
  fetchPnpmDeps,
  pnpm,
  npmHooks,
  lokiSrc,
}:

callPackage "${lokiSrc}/nix/desktop.nix" {
  npmConfigHook = npmHooks.npmConfigHook;
  inherit
    fetchNpmDeps
    pnpmConfigHook
    fetchPnpmDeps
    pnpm
    ;
}
