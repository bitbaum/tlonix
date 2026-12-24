# Steady: the desktop answers however busy the computer is, and what went
# wrong is written down.
#
# Without this, a pointer, a window and the "Shut down?" question wait in the
# same queue as a program's twentieth helper. On 24 December 2026 that made a
# Tlonix laptop unusable for ten minutes, until its button was pressed.
#
# Not here on purpose: systemd's RuntimeWatchdogSec, which has the hardware
# restart a computer that stopped. Some of those clocks keep counting while the
# computer sleeps (intel_oc_wdt until Linux 6.19), so a closed lid would end in
# a restart, with everything open lost.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix.steady;
  recorder = pkgs.callPackage ../pkgs/steady { };
  # Memory kept for the desktop, an eighth of what there is. It counts only if
  # everything around the desktop's own slice is promised it too.
  kept = "12%";
  dropin = settings: {
    overrideStrategy = "asDropin";
  } // settings;
  # For a program that is part of the desktop: Plasma counts it as background.
  ofTheDesktop = more: dropin {
    enableDefaultPath = false;
    serviceConfig = {
      Slice = "session.slice";
    }
    // more;
  };
  builds = {
    Slice = "builds.slice";
    # If the kernel has to choose, it is the build.
    OOMScoreAdjust = 500;
  };
  # A slice whose programs are closed when they only wait for memory any more.
  # Measured: one that needs far more than it can have waits 60 to 70 % of the
  # time (memory packed into memory is quick), so a limit of 80 % never came.
  closedWhenStuck = limit: {
    ManagedOOMMemoryPressure = "kill";
    ManagedOOMMemoryPressureLimit = limit;
  };
in
{
  options.tlonix.steady.enable = lib.mkOption {
    type = lib.types.bool;
    default = true;
    description = ''
      The desktop (windows, pointer, panel, sound, the question before shutting
      down) comes before programs, and programs before building updates. If
      memory runs out, a build is closed first, then the program that is stuck,
      not the desktop. What happened before a freeze is kept on this computer
      and read with `tlonix-steady report`.
    '';
  };

  config = lib.mkIf (config.tlonix.enable && cfg.enable) (
    lib.mkMerge [
      {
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
          }
          // closedWhenStuck "40%";
        };
        systemd.user.slices.app = dropin { sliceConfig = closedWhenStuck "50%"; };
        systemd.slices.user = dropin { sliceConfig.MemoryLow = kept; };
        systemd.slices."user-" = dropin { sliceConfig.MemoryLow = kept; };
        systemd.services."user@" = dropin { serviceConfig.MemoryLow = kept; };

        # Updates and other builds use what nobody else wants. A slice beside
        # the person's own: shares are counted between neighbours only.
        systemd.slices.builds = {
          description = "Updates and other builds";
          sliceConfig = {
            CPUWeight = 10;
            IOWeight = 10;
          }
          // closedWhenStuck "40%";
        };
        nix.daemonCPUSchedPolicy = lib.mkDefault "batch";
        systemd.services.nix-daemon.serviceConfig = builds;

        # Out of memory: systemd-oomd closes what is stuck. It needs swap to be
        # in time, and memory packed into memory is swap every computer has.
        systemd.oomd.enable = lib.mkDefault true;
        zramSwap.enable = lib.mkDefault true;
        boot.kernel.sysctl = {
          # Packing memory is quicker than reading a program from the disk again.
          "vm.swappiness" = lib.mkIf config.zramSwap.enable (lib.mkDefault 150);
          # If the kernel itself fails, there is nothing left to wait for.
          "kernel.panic" = lib.mkDefault 20;
        };

        # The shares above are kept by the disk's queue, and only this one knows
        # them. NVMe disks are quicker without a queue.
        hardware.block.scheduler."sd[a-z]*|mmcblk[0-9]*" = lib.mkDefault "bfq";

        environment.systemPackages = [ recorder ];
        # For the recorder and systemd-oomd, which have to work just then.
        systemd.slices.system = dropin { sliceConfig.MemoryMin = "96M"; };
        systemd.services.tlonix-steady = {
          description = "Tlonix: notes about when this computer struggled";
          wantedBy = [ "multi-user.target" ];
          # A full disk is no reason to stop for good.
          startLimitIntervalSec = 0;
          serviceConfig = {
            ExecStart = "${lib.getExe recorder} record";
            Restart = "on-failure";
            RestartSec = 30;
            # Which programs ran is for this computer's administrators, as the
            # system's log is.
            Group = "wheel";
            UMask = "0027";
            StateDirectory = "tlonix/steady";
            StateDirectoryMode = "0750";
            CPUWeight = 1000;
            MemoryMin = "32M";
            OOMScoreAdjust = -900;
            PrivateNetwork = true;
            ProtectSystem = "strict";
            ProtectHome = true;
            NoNewPrivileges = true;
          };
        };
      }

      (lib.mkIf config.tlonix.updates.enable {
        systemd.services.tlonix-update.serviceConfig = builds;
        systemd.services.tlonix-update-now.serviceConfig = builds;
      })

      (lib.mkIf config.tlonix.look.enable {
        # What hears the power button, asks for a password and helps with the
        # keyboard.
        systemd.user.services.plasma-powerdevil = ofTheDesktop { };
        systemd.user.services.plasma-polkit-agent = ofTheDesktop { };
        systemd.user.services.plasma-kaccess = ofTheDesktop { };
        systemd.user.services.plasma-kwin_wayland = ofTheDesktop {
          MemoryLow = "256M";
          OOMScoreAdjust = 100;
        };
        # Where the kernel itself has to choose, the panel is worth more than
        # a program of its size (those have 200; lower than 100 is refused).
        systemd.user.services.plasma-plasmashell = dropin {
          enableDefaultPath = false;
          serviceConfig.OOMScoreAdjust = 100;
        };

        # "Shut down?" is a program of its own, started by its name on the bus,
        # and would be one among all the others. The first file with the name wins.
        systemd.user.services.tlonix-logout-prompt = {
          description = "The question before shutting down";
          enableDefaultPath = false;
          serviceConfig = {
            Type = "dbus";
            BusName = "org.kde.LogoutPrompt";
            ExecStart = "${pkgs.kdePackages.plasma-workspace}/libexec/ksmserver-logout-greeter";
            Slice = "session.slice";
          };
        };
        services.dbus.packages = lib.mkBefore [
          (pkgs.writeTextDir "share/dbus-1/services/org.kde.LogoutPrompt.service" ''
            [D-BUS Service]
            Name=org.kde.LogoutPrompt
            Exec=${pkgs.kdePackages.plasma-workspace}/libexec/ksmserver-logout-greeter
            SystemdService=tlonix-logout-prompt.service
          '')
        ];
      })
    ]
  );
}
