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
#
# Remote view and control need a second process: Loki Desktop started with
# --screen-helper, in the graphical session, outside safety-start. That helper
# never starts a second agent. It is off until tlonix.loki.screenHelper.
{
  config,
  lib,
  pkgs,
  tlonixLokiSrc,
  ...
}:

let
  cfg = config.tlonix.loki;
  agent = pkgs.callPackage ../pkgs/loki { };
  helpers = pkgs.callPackage ../pkgs/agents { };
  cli = pkgs.callPackage ../pkgs/loki/cli.nix { inherit (cfg) url; };
  desktop = pkgs.callPackage ../pkgs/loki/desktop.nix { lokiSrc = tlonixLokiSrc; };
  helperOn = cfg.enable && cfg.screenHelper;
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
        files, their AI tools and their git, as far as they allow it
        (`tlonix safety`). Until somebody signs in, nothing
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

    screenHelper = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = ''
        Start Loki Desktop with `--screen-helper` in the graphical session, so
        that `loki-agent` can forward a remote view or control session to it.
        Off by default. The helper is Loki's own desktop package
        (`nix/desktop.nix` at the same commit as the agent), with PipeWire on
        its library path. It is not a second agent: `--screen-helper` never
        starts the poller. Needs `tlonix.loki.enable` and a 64-bit Intel or
        AMD computer (Loki Desktop's Nix package is built for that).
      '';
    };
  };

  config = lib.mkIf (config.tlonix.enable && cfg.enable) (lib.mkMerge [
    {
      assertions = [
        {
          assertion = !cfg.screenHelper || pkgs.stdenv.hostPlatform.isx86_64;
          message = "tlonix.loki.screenHelper needs a 64-bit Intel or AMD computer: Loki Desktop's Nix package is built for x86_64-linux.";
        }
      ];

      environment.systemPackages = [ cli ];

      # The name Loki's install command uses too: where somebody ran that before,
      # their own unit wins and there are never two agents.
      systemd.user.services.loki-agent = {
        description = "Loki agent (this computer, on your Loki account)";
        wantedBy = [ "default.target" ];
        # A new version waits for the next login: a restart ends the sessions
        # that work in it. `tlonix update` restarts it after a switch when it
        # reports no running task.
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
          LOKI_RUNNER_AS = "server";
          LOKI_WEB_URL = cfg.url;
        };
        serviceConfig = {
          # In the level the person chose (tlonix safety); Open is the agent itself.
          ExecStart = "${lib.getExe helpers} safety-start -- loki ${lib.getExe agent}";
          Restart = "on-failure";
          RestartSec = 15;
          Slice = "background.slice";
          # One session closed for want of memory does not end the others.
          OOMPolicy = "continue";
        };
      };

      # Outside the agent's box: keeps a project before work starts in it
      # (`tlonix code --undo`), and moves the agent to the level the person chose.
      systemd.user.services.tlonix-loki-beside = {
        description = "The way back from work Loki sends, and its level";
        wantedBy = [ "loki-agent.service" ];
        partOf = [ "loki-agent.service" ];
        after = [ "loki-agent.service" ];
        restartIfChanged = false;
        unitConfig.ConditionPathExists = "%h/.config/loki/fleet-runner-token";
        enableDefaultPath = false;
        environment.PATH = "/run/current-system/sw/bin";
        serviceConfig = {
          ExecStart = "${lib.getExe helpers} loki-beside";
          # Whatever happens to it, the agent does not stay standing still.
          ExecStopPost = "-${pkgs.systemd}/bin/systemctl --user thaw loki-agent.service";
          Restart = "always";
          RestartSec = 5;
          Slice = "background.slice";
        };
      };
    }

    (lib.mkIf helperOn {
      systemd.user.services.loki-screen-helper = {
        description = "Loki screen helper (view and control this computer from Loki)";
        wantedBy = [ "graphical-session.target" ];
        partOf = [ "graphical-session.target" ];
        after = [ "graphical-session.target" ];
        # Outside safety-start: consent is asked of the person at the computer,
        # and a helper inside the agent's box could not show that dialog.
        restartIfChanged = false;
        unitConfig.ConditionPathExists = "%h/.config/loki/fleet-runner-token";
        environment.LOKI_WEB_URL = cfg.url;
        serviceConfig = {
          ExecStart = "${desktop}/bin/loki-desktop --screen-helper";
          Restart = "on-failure";
          RestartSec = 5;
        };
      };
    })
  ]);
}
