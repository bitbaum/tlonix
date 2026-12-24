# What an app installed through Virgil needs besides its package
# (app-needs.nix), switched on with it and gone with it.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix;
  file = cfg.guide.systemSettings;
  asked = if file != null && builtins.pathExists file then lib.importJSON file else { };
  # (Read here and not through the option: which settings there are may not
  # depend on a setting.)
  needs = import ./app-needs.nix {
    inherit
      config
      lib
      pkgs
      asked
      ;
  };
in
{
  options.tlonix.apps.needs = lib.mkOption {
    type = lib.types.raw;
    internal = true;
    readOnly = true;
    default = needs;
    description = "The apps that need more than their package, and what.";
  };

  config = lib.mkIf (cfg.enable && cfg.guide.enable) (
    lib.mkMerge (
      lib.mapAttrsToList (
        name: need: lib.mkIf (lib.elem name (asked.packages or [ ])) need.config
      ) needs
    )
  );
}
