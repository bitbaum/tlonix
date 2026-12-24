# Steady: the desktop answers however busy the computer is, and what went
# wrong is written down.
#
# Without this, a pointer, a window and the "Shut down?" question wait in the
# same queue as a program's twentieth helper. On 24 December 2026 that made a
# Tlonix laptop unusable for ten minutes, until its button was pressed.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix.steady;
  recorder = pkgs.callPackage ../pkgs/steady { };
  # Memory kept for the desktop. It counts only if everything around the
  # desktop's own slice is promised it too.
  kept = "512M";
  dropin = settings: {
    overrideStrategy = "asDropin";
  } // settings;
in
{
  options.tlonix.steady.enable = lib.mkOption {
    type = lib.types.bool;
    default = true;
    description = ''
      The desktop (windows, pointer, panel, sound) comes before programs, and
      programs before building updates. If memory runs out, the program that
      takes most is closed, not the desktop. A computer that has stopped
      completely restarts by itself. What happened before a freeze is kept on
      this computer and read with `tlonix-steady report`; nothing is sent.
    '';
  };

  config = lib.mkIf (config.tlonix.enable && cfg.enable) {
    systemd.user.slices.session = dropin {
      sliceConfig = {
        CPUWeight = 1000;
        IOWeight = 1000;
        MemoryLow = kept;
      };
    };
    systemd.user.slices.background = dropin {
      sliceConfig = {
        CPUWeight = 20;
        IOWeight = 20;
      };
    };
    systemd.slices.user = dropin { sliceConfig.MemoryLow = kept; };
    systemd.slices."user-" = dropin { sliceConfig.MemoryLow = kept; };
    systemd.services."user@" = dropin { serviceConfig.MemoryLow = kept; };

    # Out of memory: systemd-oomd closes a program, never the desktop.
    systemd.oomd.enable = lib.mkDefault true;
    systemd.user.slices.app = dropin {
      sliceConfig = {
        ManagedOOMSwap = "kill";
        ManagedOOMMemoryPressure = "kill";
        ManagedOOMMemoryPressureLimit = "80%";
      };
    };

    # Updates and other builds use what nobody else wants.
    nix.daemonCPUSchedPolicy = lib.mkDefault "batch";
    systemd.services.nix-daemon.serviceConfig = {
      CPUWeight = 20;
      IOWeight = 20;
    };

    # Stopped completely, not just busy: the hardware's own clock restarts it.
    systemd.settings.Manager.RuntimeWatchdogSec = lib.mkDefault "2min";
    boot.kernel.sysctl."kernel.panic" = lib.mkDefault 20;

    environment.systemPackages = [ recorder ];
    systemd.services.tlonix-steady = {
      description = "Tlonix: notes about when this computer struggled";
      wantedBy = [ "multi-user.target" ];
      serviceConfig = {
        ExecStart = "${lib.getExe recorder} record";
        Restart = "on-failure";
        # Which programs ran is for this computer's administrators, as the
        # system's log is.
        Group = "wheel";
        UMask = "0027";
        StateDirectory = "tlonix/steady";
        StateDirectoryMode = "0750";
        # It has to be able to write while everything else waits.
        CPUWeight = 1000;
        MemoryMin = "32M";
        OOMScoreAdjust = -900;
        PrivateNetwork = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        NoNewPrivileges = true;
      };
    };
  };
}
