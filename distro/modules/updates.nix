# Updates: a Tlonix machine keeps itself current without anyone asking.
#
# Every hour it moves the machine's flake inputs (NixOS, Tlonix) to their
# newest commits. If that changed anything, it builds the machine and
# switches to it. A failed build changes nothing, and every earlier version
# stays in the boot menu and in `nixos-rebuild switch --rollback`.
#
# Why not NixOS's own system.autoUpgrade: it runs everything as root, and
# git refuses a repository owned by someone else, so a machine described in
# a person's own folder (~/nixos-config) could never update. Here the update
# and the build run as whoever owns the folder; only the switch runs as root.
#
# Claude Code moves faster than NixOS: Anthropic releases it several times a
# week, and a new model is only offered by a new release. So Tlonix carries
# Anthropic's newest release itself (distro/pkgs/claude-code, moved by
# .github/workflows/claude-code.yml), and `pkgs.claude-code` on a Tlonix
# machine is that one. Running sessions keep their old version until they
# are restarted.
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.tlonix.updates;
  on = config.tlonix.enable && cfg.enable;
in
{
  options.tlonix.updates = {
    enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Keep the machine current by itself: every hour, update the flake's
        inputs and, if anything changed, build the machine and switch to it.
        It reaches github.com (for the inputs), cache.nixos.org (for the
        packages) and, for Claude Code, downloads.claude.ai. It skips a
        metered connection and a laptop on battery. Log:
        `journalctl -u tlonix-update`.
      '';
    };

    flake = lib.mkOption {
      type = lib.types.str;
      default = "/etc/nixos";
      example = "/home/alice/nixos-config";
      description = ''
        The folder holding the machine's flake.nix. Updated and built as the
        folder's owner; if it is a git repository, the new flake.lock is
        committed there.
      '';
    };

    configuration = lib.mkOption {
      type = lib.types.str;
      default = "tlonix";
      description = "The name in `nixosConfigurations.<name>` of the flake: the one after # in `nixos-rebuild switch --flake .#<name>`.";
    };

    operation = lib.mkOption {
      type = lib.types.enum [
        "switch"
        "boot"
      ];
      default = "switch";
      description = ''
        `switch`: use the new version at once. `boot`: from the next start.
      '';
    };

    interval = lib.mkOption {
      type = lib.types.str;
      default = "hourly";
      description = "How often to look for updates, as a systemd calendar time.";
    };

    claudeCode = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Make `pkgs.claude-code` Anthropic's newest release, which Tlonix
        carries, instead of the one in NixOS. It is installed only if you
        install it.
      '';
    };
  };

  config = lib.mkMerge [
    (lib.mkIf (config.tlonix.enable && cfg.claudeCode) {
      nixpkgs.overlays = [
        (final: prev: {
          claude-code = prev.callPackage ../pkgs/claude-code { inherit (prev) claude-code; };
        })
      ];
    })

    (lib.mkIf on {
      systemd.services.tlonix-update = {
        description = "Keep Tlonix current";
        after = [ "network-online.target" ];
        wants = [ "network-online.target" ];
        restartIfChanged = false;
        unitConfig = {
          X-StopOnRemoval = false;
          # A laptop on battery waits for the charger.
          ConditionACPower = true;
        };
        path = [
          config.nix.package
          pkgs.coreutils
          pkgs.gitMinimal
          pkgs.util-linux
          pkgs.systemd
          pkgs.getent
        ];
        serviceConfig = {
          Type = "oneshot";
          Nice = 19;
          IOSchedulingClass = "idle";
        };
        script = ''
          set -euo pipefail
          dir=${lib.escapeShellArg cfg.flake}
          [ -f "$dir/flake.nix" ] || { echo "No flake.nix in $dir: nothing to update"; exit 0; }

          # A metered connection (a phone's hotspot) waits for another.
          metered=$(busctl get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager \
            org.freedesktop.NetworkManager Metered 2>/dev/null | cut -d' ' -f2 || echo 0)
          case "$metered" in 1|3) echo "The connection is metered: not now"; exit 0 ;; esac

          owner=$(stat -c %U "$dir")
          home=$(getent passwd "$owner" | cut -d: -f6)
          as() {
            if [ "$owner" = root ]; then "$@"
            else runuser -u "$owner" -- env HOME="$home" "$@"; fi
          }

          before=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
          as nix flake update --flake "$dir"
          after=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
          if [ "$before" = "$after" ]; then echo "Up to date"; exit 0; fi

          if as git -C "$dir" ls-files --error-unmatch flake.lock >/dev/null 2>&1; then
            as git -C "$dir" commit --only -m "chore(flake): update inputs (Tlonix updates)" -- flake.lock
          fi

          out=$(as nix build "$dir#nixosConfigurations.${cfg.configuration}.config.system.build.toplevel" \
            --no-link --print-out-paths)
          if [ "$out" = "$(readlink -f /run/current-system)" ]; then echo "Nothing new to switch to"; exit 0; fi
          nix-env -p /nix/var/nix/profiles/system --set "$out"
          "$out/bin/switch-to-configuration" ${cfg.operation}
          echo "Updated to $out"
        '';
      };

      systemd.timers.tlonix-update = {
        wantedBy = [ "timers.target" ];
        timerConfig = {
          OnCalendar = cfg.interval;
          OnBootSec = "10min";
          RandomizedDelaySec = "10min";
          Persistent = true;
        };
      };
    })
  ];
}
