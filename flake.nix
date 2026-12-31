{
  description = "Tlonix: a NixOS whose desktop follows the real sky. The module, the sky wallpaper, and the tests that check them.";

  # The package set Tlonix is built and tested against. The Nix code lives in
  # distro/; the rest of this repository is the website.
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";
  # Loki Desktop, for the screen helper. The same commit as the agent
  # (distro/pkgs/loki/source.json). flake = false: only the source is used,
  # so evaluating the helper does not import-from-derivation a fetch.
  inputs.loki = {
    url = "github:bitbaum/loki/4ba6aaa678284713d8b884aee80886eba8bbaae3";
    flake = false;
  };

  outputs =
    { self, nixpkgs, loki }:
    let
      inherit (nixpkgs) lib;
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forEach = f: lib.genAttrs systems (system: f system nixpkgs.legacyPackages.${system});
    in
    {
      # imports = [ tlonix.nixosModules.tlonix ];  tlonix.enable = true;
      nixosModules.tlonix = {
        _module.args.tlonixLokiSrc = loki;
        imports = [ ./distro/modules/tlonix.nix ];
      };
      nixosModules.default = self.nixosModules.tlonix;

      # Virgil, the guide, for Home Manager:
      #   imports = [ tlonix.homeManagerModules.guide ];  tlonix.guide.enable = true;
      homeManagerModules.guide = ./guide/nix/hm-module.nix;

      packages = forEach (
        system: pkgs: rec {
          # The wallpaper, for NixOS or Home Manager: add it to your packages.
          sky = pkgs.callPackage ./distro/pkgs/sky { };
          # The wallpaper as one archive, for kpackagetool6 on any distribution.
          sky-plasmoid = pkgs.callPackage ./distro/pkgs/sky/plasmoid.nix { inherit sky; };
          # nix run github:bitbaum/tlonix#install-sky
          install-sky = pkgs.callPackage ./distro/pkgs/sky/install.nix { inherit sky-plasmoid; };
          # The colour schemes and the program that switches them by the sun.
          look = pkgs.callPackage ./distro/pkgs/look { inherit sky; };
          # The desktop a new person starts with: its panel, its login, its splash.
          desktop = pkgs.callPackage ./distro/pkgs/desktop { inherit sky look; };
          # Virgil, the guide: its service, window and command line.
          guide = pkgs.callPackage ./guide/nix/package.nix { };
          # Claude Code, Anthropic's newest release (unfree: Anthropic's licence).
          # A Tlonix machine's pkgs.claude-code is this one (tlonix.updates.claudeCode).
          claude-code =
            (import nixpkgs {
              inherit system;
              config.allowUnfreePredicate = p: lib.getName p == "claude-code";
            }).callPackage ./distro/pkgs/claude-code { };
          # Klangy: music in a window of its own.
          music = pkgs.callPackage ./music/nix/package.nix { };
          # tlonix: one command for a Tlonix machine.
          cli = pkgs.callPackage ./distro/pkgs/cli { };
          # What coding agents get: an MCP server, and the text that tells them of this computer.
          agents = pkgs.callPackage ./distro/pkgs/agents { };
          # Tlonix in the terminal: history search, folders by a few letters, a prompt.
          shell = pkgs.callPackage ./distro/pkgs/shell { };
          # Loki's agent without a window (tlonix.loki.enable).
          loki-agent = pkgs.callPackage ./distro/pkgs/loki { };
          default = sky;
        }
        # The image a computer is started from, and the installer on it.
        # nix build .#iso         as it is released
        # nix build .#iso-quick   the same, packed fast, for the checks
        // lib.optionalAttrs (system == "x86_64-linux") {
          inherit (import ./distro/iso { inherit self nixpkgs loki system; }) iso installer;
          iso-quick = (import ./distro/iso { inherit self nixpkgs loki system; }).isoQuick;
          # Claude and Grok Bot on the desktop, their makers' newest releases
          # (unfree: the makers' licences). A Tlonix machine's
          # pkgs.claude-desktop and pkgs.grok-bot are these
          # (tlonix.updates.desktopApps).
          inherit
            (import ./distro/pkgs/debs {
              pkgs = import nixpkgs {
                inherit system;
                config.allowUnfreePredicate =
                  p:
                  lib.elem (lib.getName p) [
                    "claude-desktop"
                    "grok-bot"
                  ];
              };
            })
            claude-desktop
            grok-bot
            ;
        }
      );

      apps = forEach (
        system: pkgs: {
          install-sky = {
            type = "app";
            program = lib.getExe self.packages.${system}.install-sky;
            meta.description = "Install the Tlonix Sky wallpaper for the current user of a Plasma 6 desktop";
          };
        }
      );

      # nix flake init -t github:bitbaum/tlonix
      templates.default = {
        path = ./distro/template;
        description = "A NixOS machine that is Tlonix: your existing configuration plus three lines";
        welcomeText = ''
          # Tlonix

          `flake.nix` is here. It builds your machine from the
          `configuration.nix` next to it (the one NixOS made when it was
          installed) and adds Tlonix. If this folder is not `/etc/nixos`,
          copy `configuration.nix` and `hardware-configuration.nix` here first.

          Build it and switch to it:

              sudo nixos-rebuild switch --flake .#tlonix

          Log out and in again to see the desktop. To go back:

              sudo nixos-rebuild switch --rollback --no-reexec

          What it changes, how to check it and how to undo it:
          https://github.com/bitbaum/tlonix/blob/main/docs/install.md
        '';
      };

      checks = forEach (
        system: pkgs:
        import ./distro/tests {
          inherit
            pkgs
            lib
            system
            self
            nixpkgs
            loki
            ;
          packages = self.packages.${system};
          module = self.nixosModules.tlonix;
        }
      );
    };
}
