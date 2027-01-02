# Home Manager module for Virgil, the Tlonix guide.
#
#   imports = [ tlonix.homeManagerModules.guide ];
#   tlonix.guide = {
#     enable = true;
#     settings = ./settings.json;               # the file Virgil keeps, in your flake
#     flake = { dir = "/home/you/nixos-config"; host = "yourhost"; };
#   };
#
# Meta+Space (or the "Virgil" launcher entry) opens the window. Settings you
# keep are written to `settings` and applied on every activation, so a machine
# built from the same flake looks the same. Apps installed through Virgil are
# listed in the same file and installed here.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  inherit (lib) mkEnableOption mkIf mkOption types;
  cfg = config.tlonix.guide;
  kept = if cfg.settings != null then lib.importJSON cfg.settings else { };
  packages = map (name: lib.getAttrFromPath (lib.splitString "." name) pkgs) (kept.packages or [ ]);
  whisperModels = pkgs.callPackage ./whisper-models.nix { };
in
{
  options.tlonix.guide = {
    enable = mkEnableOption "Virgil, the Tlonix guide: change the computer by saying or touching what you want";

    package = mkOption {
      type = types.package;
      default = pkgs.callPackage ./package.nix { };
      defaultText = lib.literalExpression "the tlonix-guide package from this flake";
      description = "The guide's package.";
    };

    hotkey = mkOption {
      type = types.str;
      default = "Meta+Space";
      description = "The global shortcut that opens and closes the window.";
    };

    listenHotkey = mkOption {
      type = types.str;
      default = "Meta+Alt+Space";
      description = "The global shortcut that opens the window already listening: held while speaking, or pressed before and after.";
    };

    provider = {
      kind = mkOption {
        type = types.enum [
          "claude-cli"
          "none"
        ];
        default = "claude-cli";
        description = ''
          Who answers requests the local matcher cannot: "claude-cli" (Claude
          Code on your subscription, then the engines enabled in Models) or
          "none" (settings by name until you set up a model in Virgil).
        '';
      };
      model = mkOption {
        type = types.nullOr types.str;
        default = null;
        description = "A model name or alias for the provider; null for its default.";
      };
      codex = mkOption {
        type = types.nullOr types.package;
        default = null;
        description = "An optional Codex CLI package. By default Virgil finds codex on the service PATH.";
      };
      claude = mkOption {
        type = types.package;
        default = pkgs.claude-code;
        defaultText = lib.literalExpression "pkgs.claude-code";
        description = "The Claude Code package whose `claude` the guide runs.";
      };
    };

    voice = {
      enable = mkOption {
        type = types.bool;
        default = false;
        description = "Put whisper.cpp's speech model into the system. Without it, the microphone in the window offers quicker models to download, or online speech.";
      };
      model = mkOption {
        type = types.path;
        default = if cfg.voice.language == "en" then whisperModels.en else whisperModels.multilingual;
        defaultText = "whisper.cpp's base.en model (148 MB) for English, else its multilingual base model (148 MB)";
        description = "The whisper.cpp model file.";
      };
      language = mkOption {
        type = types.str;
        default = "en";
        example = "auto";
        description = ''
          The spoken language: "en", a language code such as "de" or "fr",
          or "auto" to hear which one is spoken. Anything but "en" uses the
          multilingual model.
        '';
      };
    };

    settings = mkOption {
      type = types.nullOr types.path;
      default = null;
      example = lib.literalExpression "./settings.json";
      description = ''
        The settings file Virgil keeps, inside your flake (setting id to value,
        plus "packages"). Applied on every activation; the packages it lists
        are installed for you.
      '';
    };

    flake = {
      dir = mkOption {
        type = types.nullOr types.str;
        default = null;
        description = "Where your flake is checked out. Keeping a change writes and commits the settings file there.";
      };
      host = mkOption {
        type = types.nullOr types.str;
        default = null;
        description = "The nixosConfigurations name to build for system changes (installing an app, the time zone).";
      };
      settingsPath = mkOption {
        type = types.str;
        default = "home/settings.json";
        description = "The settings file, relative to flake.dir.";
      };
    };
  };

  config = mkIf cfg.enable {
    # Virgil's own icon comes with him: without it the launcher, the panel
    # and the window list showed a generic settings icon wherever Virgil came
    # from Home Manager and not from the NixOS module.
    home.packages = [
      cfg.package
      (pkgs.runCommand "tlonix-virgil-icon" { } ''
        install -Dm444 ${../../distro/pkgs/desktop/icons/apps/scalable/tlonix-virgil.svg} \
          $out/share/icons/hicolor/scalable/apps/tlonix-virgil.svg
      '')
    ]
    ++ packages;

    systemd.user.services.tlonix-guide = {
      Unit = {
        Description = "Virgil, the Tlonix guide";
        After = [
          "graphical-session.target"
          "plasma-plasmashell.service"
        ];
        PartOf = [ "graphical-session.target" ];
      };
      Service = {
        ExecStart = "${lib.getExe cfg.package} serve";
        Restart = "on-failure";
        RestartSec = 3;
        Environment =
          [
            "TLONIX_GUIDE_PROVIDER=${cfg.provider.kind}"
            "TLONIX_GUIDE_CLAUDE=${lib.getExe cfg.provider.claude}"
            "TLONIX_GUIDE_SHORTCUT=${cfg.hotkey}"
            "TLONIX_GUIDE_LISTEN_SHORTCUT=${cfg.listenHotkey}"
            "TLONIX_GUIDE_SETTINGS=${cfg.flake.settingsPath}"
            "TLONIX_GUIDE_VOICE_LANGUAGE=${cfg.voice.language}"
          ]
          ++ lib.optional (cfg.provider.codex != null) "TLONIX_GUIDE_CODEX=${lib.getExe cfg.provider.codex}"
          ++ lib.optional (cfg.provider.model != null) "TLONIX_GUIDE_MODEL=${cfg.provider.model}"
          ++ lib.optional (cfg.flake.dir != null) "TLONIX_GUIDE_FLAKE=${cfg.flake.dir}"
          ++ lib.optional (cfg.flake.host != null) "TLONIX_GUIDE_HOST=${cfg.flake.host}"
          ++ lib.optionals cfg.voice.enable [
            "TLONIX_GUIDE_WHISPER_MODEL=${cfg.voice.model}"
          ];
      };
      Install.WantedBy = [ "graphical-session.target" ];
    };

    xdg.desktopEntries.tlonix-guide = {
      name = "Virgil";
      genericName = "Say what you want";
      comment = "Change your computer by saying or touching what you want";
      exec = "${lib.getExe cfg.package} open";
      icon = "tlonix-virgil";
      categories = [
        "Settings"
        "System"
      ];
      settings.Keywords = "settings;preferences;guide;voice;";
    };

    # A running guide applies the file at once; otherwise it does when it starts.
    home.activation.tlonixGuide = mkIf (cfg.settings != null) (
      lib.hm.dag.entryAfter [ "writeBoundary" ] ''
        run ${lib.getExe cfg.package} apply ${cfg.settings} || true
      ''
    );
  };
}
