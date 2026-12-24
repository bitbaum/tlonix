# Updates: a Tlonix machine keeps itself current without anyone asking, and
# never changes under the person using it.
#
# Every hour it moves the machine's flake inputs (NixOS, and Tlonix's stable
# channel) to their newest commits. If that changed anything, it builds the
# machine in the background and makes the result the version the next start
# uses, as Fedora Atomic, ChromeOS and macOS do. Virgil then says once that an
# update is ready, with "Use it now" (tlonix-update-apply.service, which any
# person at the machine may start) and "At next restart". A failed build
# changes nothing, and every earlier version stays in the boot menu.
#
# Tlonix's stable channel (the branch `stable`) only moves to a commit after
# the distro checks, the desktop in a virtual machine among them, passed on
# it (.github/workflows/checks.yml). NixOS's release branch is tested by
# NixOS before it moves.
#
# Why not NixOS's own system.autoUpgrade: it runs everything as root, and git
# refuses a repository owned by someone else, so a machine described in a
# person's own folder (~/nixos-config) could never update; and it switches at
# once. Here the update and the build run as whoever owns the folder; only
# installing the result runs as root.
#
# Claude Code moves faster than NixOS: Anthropic releases it several times a
# week, and a new model is only offered by a new release. So Tlonix carries
# Anthropic's newest release itself (distro/pkgs/claude-code, moved by
# .github/workflows/claude-code.yml), and `pkgs.claude-code` on a Tlonix
# machine is that one.
{
  config,
  lib,
  options,
  pkgs,
  ...
}:

let
  cfg = config.tlonix.updates;
  on = config.tlonix.enable && cfg.enable;
  # What the person is told is waiting: read by Virgil, by everyone.
  pending = "/var/lib/tlonix/update/pending.json";

  # What looking for updates is, whoever starts it.
  looks = {
    after = [ "network-online.target" ];
    wants = [ "network-online.target" ];
    restartIfChanged = false;
    # Whether or not the machine itself has switched them on.
    environment.NIX_CONFIG = "extra-experimental-features = nix-command flakes";
    unitConfig = {
      X-StopOnRemoval = false;
    };
    path = [
      config.nix.package
      pkgs.coreutils
      pkgs.gitMinimal
      pkgs.util-linux
      pkgs.systemd
      pkgs.getent
      pkgs.gnused
      pkgs.jq
      pkgs.findutils
    ];
    serviceConfig = {
      Type = "oneshot";
      StateDirectory = "tlonix/update";
      StateDirectoryMode = "0755";
      Nice = 19;
      IOSchedulingClass = "idle";
    };
    script = ''
      set -euo pipefail
      dir=${lib.escapeShellArg cfg.flake}
      current=$(readlink -f /run/current-system)

      # Started on what was waiting: nothing is waiting any more.
      if [ -f ${pending} ] && [ "$(jq -r .system ${pending})" = "$current" ]; then rm -f ${pending}; fi

      [ -f "$dir/flake.nix" ] || { echo "No flake.nix in $dir: nothing to update"; exit 0; }

      exec 9>/var/lib/tlonix/update/lock
      flock -n 9 || { echo "Already looking"; exit 0; }

      # A metered connection (a phone's hotspot) waits for another, unless
      # the person asked. Since when it waits is kept, for Virgil to say.
      held=/var/lib/tlonix/update/held.json
      metered=$(busctl get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager \
        org.freedesktop.NetworkManager Metered 2>/dev/null | cut -d' ' -f2 || echo 0)
      if [ -z "''${TLONIX_UPDATE_ASKED:-}" ]; then
        case "$metered" in
          1|3)
            [ -s "$held" ] || date -Is | jq -R '{since: ., why: "metered"}' > "$held"
            echo "The connection is metered: not now"
            exit 0
            ;;
        esac
      fi
      rm -f "$held"

      owner=$(stat -c %U "$dir")
      home=$(getent passwd "$owner" | cut -d: -f6)
      as() {
        if [ "$owner" = root ]; then "$@"
        else runuser -u "$owner" -- env HOME="$home" "$@"; fi
      }

      before=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
      as nix flake update --flake "$dir"
      after=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
      if [ "$before" != "$after" ] && as git -C "$dir" ls-files --error-unmatch flake.lock >/dev/null 2>&1; then
        as git -C "$dir" commit --only -m "chore(flake): update inputs (Tlonix updates)" -- flake.lock
      fi

      # Built when anything in the folder changed since the last build:
      # the inputs above, or the machine's own description (changed by
      # its person, or by Virgil), so nobody has to remember to rebuild.
      # An hour with no change costs reading a few small files; a
      # description that failed to build is tried again when it changes,
      # or a day later: it may have been the connection, or a full disk.
      key=$(find "$dir" -path "$dir/.git" -prune -o -path "$dir/result" -prune -o -type f -print0 \
        | sort -z | xargs -0 -r sha256sum | sha256sum | cut -d' ' -f1)
      state=/var/lib/tlonix/update
      find "$state/failed" -mmin +1440 -delete 2>/dev/null || true
      for seen in built failed; do
        if [ "$(cat "$state/$seen" 2>/dev/null)" = "$key" ]; then echo "Nothing changed since the last build ($seen)"; exit 0; fi
      done
      if ! out=$(as nix build "$dir#nixosConfigurations.${cfg.configuration}.config.system.build.toplevel" \
        --no-link --print-out-paths); then
        echo "$key" > "$state/failed"; echo "The build failed: nothing changes"; exit 1
      fi
      echo "$key" > "$state/built"
      if [ "$out" = "$current" ]; then echo "Up to date"; exit 0; fi
      if [ "$out" = "$(readlink -f /nix/var/nix/profiles/system)" ]; then echo "Already waiting for the next start: $out"; exit 0; fi
      nix-env -p /nix/var/nix/profiles/system --set "$out"
      "$out/bin/switch-to-configuration" ${cfg.operation}

      ${lib.optionalString (cfg.operation == "boot") ''
        # What changed, for Virgil's one line: "name: old → new" per package.
        # (Every step reads to the end and none fails on no match.)
        { nix store diff-closures "$current" "$out" 2>/dev/null || true; } \
          | sed -E 's/\x1b\[[0-9;]*m//g; s/, [+-][0-9.]+ [KMG]iB$//' \
          | jq -R . | jq -s --arg system "$out" --arg at "$(date -Is)" \
              '{system: $system, built: $at,
                changes: [.[] | select(contains(" → ") and (contains("∅") | not))][:200]}' \
          > ${pending}.new
        mv ${pending}.new ${pending}
        echo "Ready for the next start: $out"
      ''}
      ${lib.optionalString (cfg.operation == "switch") ''echo "Updated to $out"''}
    '';
  };
in
{
  options.tlonix.updates = {
    enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Keep the machine current by itself: every hour, update the flake's
        inputs and, if anything changed, build the machine in the background
        and install it for the next start (or at once, with "Use it now" in
        Virgil). It reaches github.com (for the inputs), cache.nixos.org (for
        the packages) and, for Claude Code, downloads.claude.ai. It skips a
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
        committed there. Whoever can write to this folder decides what the
        machine becomes, as with `nixos-rebuild`: keep it root's (the
        default) unless its owner is the machine's administrator.
      '';
    };

    configuration = lib.mkOption {
      type = lib.types.str;
      default = "tlonix";
      description = "The name in `nixosConfigurations.<name>` of the flake: the one after # in `nixos-rebuild switch --flake .#<name>`.";
    };

    operation = lib.mkOption {
      type = lib.types.enum [
        "boot"
        "switch"
      ];
      default = "boot";
      description = ''
        `boot`: the update is used from the next start, or at once when the
        person says "Use it now". `switch`: used at once, as soon as it is
        built (services restart under whoever is working).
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
        install it. Has no effect where the package set is given from outside
        (`nixpkgs.pkgs`), as in NixOS's own tests.
      '';
    };
  };

  config = lib.mkMerge [
    (lib.mkIf (config.tlonix.enable && cfg.claudeCode && !options.nixpkgs.pkgs.isDefined) {
      nixpkgs.overlays = [
        (final: prev: {
          claude-code = prev.callPackage ../pkgs/claude-code { inherit (prev) claude-code; };
        })
      ];
    })

    (lib.mkIf on {
      systemd.services.tlonix-update = looks // {
        description = "Keep Tlonix current";
        # A laptop on battery waits for the charger.
        unitConfig = looks.unitConfig // {
          ConditionACPower = true;
        };
      };

      # "Get them now": the same, asked for by the person at the machine, so
      # it waits for neither another connection nor the charger.
      systemd.services.tlonix-update-now = looks // {
        description = "Get the Tlonix updates now, as asked";
        environment = looks.environment // {
          TLONIX_UPDATE_ASKED = "1";
        };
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

      # "Use it now": switch to the version already built and installed for
      # the next start. It builds nothing and takes nothing new from anyone.
      systemd.services.tlonix-update-apply = {
        description = "Use the Tlonix update that is ready now";
        restartIfChanged = false;
        unitConfig.X-StopOnRemoval = false;
        path = [
          pkgs.coreutils
          pkgs.jq
        ];
        serviceConfig.Type = "oneshot";
        script = ''
          set -euo pipefail
          next=$(readlink -f /nix/var/nix/profiles/system)
          [ "$next" != "$(readlink -f /run/current-system)" ] || { rm -f ${pending}; exit 0; }
          "$next/bin/switch-to-configuration" switch
          rm -f ${pending}
        '';
      };

      # Anyone sitting at the machine may say "Use it now" (it switches to
      # what the next start would use anyway) or "look for updates now" (it
      # builds the machine's own description; it installs nothing but that).
      security.polkit.extraConfig = ''
        polkit.addRule(function (action, subject) {
          if (action.id == "org.freedesktop.systemd1.manage-units" &&
              (action.lookup("unit") == "tlonix-update-apply.service" ||
               action.lookup("unit") == "tlonix-update-now.service" ||
               action.lookup("unit") == "tlonix-update.service") &&
              action.lookup("verb") == "start" &&
              subject.local && subject.active) {
            return polkit.Result.YES;
          }
        });
      '';
    })
  ];
}
