# Loki: this computer on its person's Loki account, so that work can be sent
# to it from anywhere. Off by default.
#
# It runs Loki's own agent (distro/pkgs/loki) in the way Loki's install command
# does on a server without a screen, and nothing else: the agent reports what
# this computer is (its graphics cards and AI tools among it) and takes only
# work that names this computer. It differs from that command in this:
#
# - LOKI_BOX_PREPARE is not set. With it, a run puts aside what is not yet
#   committed in a project's folder and changes its branch: right for a server
#   that has only copies, wrong in the folder a person works in.
# - It runs while the person is logged in; nobody is made to "linger".
# - It counts as background: the desktop and the person's programs go first.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix.loki;
  agent = pkgs.callPackage ../pkgs/loki { };
  boxed = cfg.folders != null;
  cli = pkgs.callPackage ../pkgs/loki/cli.nix {
    inherit (cfg) url;
    folders = lib.optionals boxed cfg.folders;
  };
in
{
  options.tlonix.loki = {
    enable = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = ''
        Let a person put this computer on their Loki account, once, with
        `tlonix-loki sign-in`. It is then on Loki's Compute page while they
        are logged in, and work they send to it runs here, as them: with their
        files, their AI tools and their git (`tlonix.loki.folders` lends it
        only some folders). Until somebody signs in, nothing
        runs and nothing is sent. `false` removes the agent; the projects and
        the sign-in in a person's home folder stay (`tlonix-loki sign-out`
        removes the sign-in).
      '';
    };

    url = lib.mkOption {
      type = lib.types.strMatching "https?://[A-Za-z0-9.-]+(:[0-9]+)?";
      default = "https://loki.orangecat.ch";
      description = "The Loki this computer joins: an address, with no path and no slash at the end.";
    };

    folders = lib.mkOption {
      type = lib.types.nullOr (
        lib.types.nonEmptyListOf (
          lib.types.addCheck (lib.types.strMatching "[A-Za-z0-9_][A-Za-z0-9_./-]*") (
            f: !(lib.elem ".." (lib.splitString "/" f))
          )
        )
      );
      default = null;
      example = [
        "Projects"
        "dev"
      ];
      description = ''
        The folders of a person's home that work sent from Loki may see and
        change. With a list, the agent and everything it starts are in a box:
        these folders, the programs of the system (and the person's own, to
        run and not to change), git's settings, the agent's list of projects, and nothing else of
        theirs: not the other folders, the keys, the browser, the keyring, the
        desktop or their other programs. It has a home of its own there, the
        one of `tlonix code --box`, so the AI tools and git are signed in to
        once more, in a terminal opened from Loki. Loki then no longer shows
        what the person runs outside the box. The network stays open.

        Without a list (`null`), it reaches everything the person does. Counts
        from the next login.
      '';
    };
  };

  config = lib.mkIf (config.tlonix.enable && cfg.enable) {
    environment.systemPackages = [ cli ];

    # The name Loki's install command uses too: where somebody ran that before,
    # their own unit wins and there are never two agents.
    systemd.user.services.loki-agent = {
      description = "Loki agent (this computer, on your Loki account)";
      wantedBy = [ "default.target" ];
      # A new version waits for the next login: a restart ends the sessions
      # that work in it.
      restartIfChanged = false;
      # Not signed in: not started. (The one place the agent reads its key.)
      unitConfig.ConditionPathExists = "%h/.config/loki/fleet-runner-token";
      # What the person has in a terminal, so that their AI tools are found.
      enableDefaultPath = false;
      environment = {
        PATH = lib.concatStringsSep ":" [
          "%h/.local/bin"
          "/run/wrappers/bin"
          "%h/.nix-profile/bin"
          "%h/.local/state/nix/profile/bin"
          "/etc/profiles/per-user/%u/bin"
          "/nix/var/nix/profiles/default/bin"
          "/run/current-system/sw/bin"
        ];
        TLONIX_BOX = lib.mkIf boxed "1"; # (`tlonix agents running` says so)
        LOKI_RUNNER_AS = "server";
        LOKI_WEB_URL = cfg.url;
      };
      serviceConfig = {
        ExecStart = lib.getExe agent;
        Restart = "on-failure";
        RestartSec = 15;
        Slice = "background.slice";
        # One session closed for want of memory does not end the others.
        OOMPolicy = "continue";
      }
      // lib.optionalAttrs boxed {
        # The home folder, and what the desktop talks through (/run/user), are
        # empty in here; then comes what is lent. The box's own home is under
        # it all, and stays from one time to the next.
        ProtectHome = "tmpfs";
        StateDirectory = "tlonix/box";
        StateDirectoryMode = "0700";
        BindPaths = [
          "%S/tlonix/box:%h"
          "%h/.config/loki"
          "-%h/.loki"
        ]
        ++ map (f: "-%h/${f}") cfg.folders;
        BindReadOnlyPaths = [
          "-%h/.local/bin"
          "-%h/.nix-profile"
          "-%h/.local/state/nix"
          "-%h/.config/git"
          "-%h/.gitconfig"
          "-%h/.config/agent-projects.conf" # (the agent's list of projects)
        ];
        # Its own view of who and what runs: without it, a program outside is a
        # door to the person's files (/proc/…/root).
        PrivateUsers = true;
        PrivatePIDs = true;
        PrivateTmp = true;
        NoNewPrivileges = true;
      };
    };
  };
}
