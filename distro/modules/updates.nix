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

  programs = pkgs.callPackage ../pkgs/updates { };
  cli = pkgs.callPackage ../pkgs/cli { };

  loader = config.boot.loader.systemd-boot;
  # Whether a start "got as far as the login" can be told: see started.sh.
  counts = on && loader.enable && config.tlonix.look.enable && config.services.displayManager.sddm.enable;
  menu = if loader.xbootldrMountPoint != null then loader.xbootldrMountPoint else config.boot.loader.efi.efiSysMountPoint;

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
      programs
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

      if [ ! -f "$dir/flake.nix" ]; then
        tlonix-update-note failed flake
        echo "No flake.nix in $dir: nothing to update"; exit 0
      fi

      exec 9>/var/lib/tlonix/update/lock
      flock -n 9 || { echo "Already looking"; exit 0; }

      # How it went is written down on every way out of here (pkgs/updates/
      # note.sh): for `tlonix status`, `tlonix doctor` and the one notice.
      offline() { # no network at all, as far as NetworkManager knows
        local s
        s=$(busctl get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager \
          org.freedesktop.NetworkManager State 2>/dev/null | cut -d' ' -f2) || return 1
        [ -n "$s" ] && [ "$s" -lt 60 ]
      }
      step="" seen="" locked="" moved=""
      finish() {
        local code=$?
        trap - EXIT
        set +e
        # The newest inputs stay written down only when they were built: the
        # folder always describes a machine that can be made. (Not when
        # somebody has changed them meanwhile: then they are theirs.)
        if [ -n "$locked" ]; then
          if [ -z "$moved" ] || [ "$moved" = "$(sha256sum "$dir/flake.lock" 2>/dev/null)" ]; then
            as cp "$locked" "$dir/flake.lock"
          fi
          rm -f "$locked"
        fi
        case "$step" in
          "" | stopped) ;;
          compare) if [ "$seen" = failed ]; then tlonix-update-note failed build; else tlonix-update-note same; fi ;;
          *) if [ "$code" = 0 ]; then tlonix-update-note ok; else tlonix-update-note failed "$step"; fi ;;
        esac
        exit "$code"
      }
      trap finish EXIT
      trap 'step=stopped; exit 143' TERM INT

      # A metered connection (a phone's hotspot) waits for another, unless
      # the person asked. Since when it waits is kept, for Virgil to say.
      held=/var/lib/tlonix/update/held.json
      metered=$(busctl get-property org.freedesktop.NetworkManager /org/freedesktop/NetworkManager \
        org.freedesktop.NetworkManager Metered 2>/dev/null | cut -d' ' -f2 || echo 0)
      if [ -z "''${TLONIX_UPDATE_ASKED:-}" ]; then
        case "$metered" in
          1|3)
            [ -s "$held" ] || date -Is | jq -R '{since: ., why: "metered"}' > "$held"
            tlonix-update-note waiting metered
            echo "The connection is metered: not now"
            exit 0
            ;;
        esac
        if ! systemd-ac-power; then
          tlonix-update-note waiting battery
          echo "On battery: not now"
          exit 0
        fi
      else
        # Asked for: one that could not be built is tried again.
        rm -f /var/lib/tlonix/update/failed
      fi
      rm -f "$held"

      owner=$(stat -c %U "$dir")
      home=$(getent passwd "$owner" | cut -d: -f6)
      as() {
        if [ "$owner" = root ]; then "$@"
        else runuser -u "$owner" -- env HOME="$home" "$@"; fi
      }

      before=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
      if [ -n "$before" ]; then
        locked=$(mktemp)
        # (Read as the folder's owner: root would follow a link anywhere.)
        as cat "$dir/flake.lock" > "$locked"
        chmod 644 "$locked"
      fi
      if ! as nix flake update --flake "$dir"; then
        if offline; then tlonix-update-note waiting network; echo "No network: later"; exit 0; fi
        step=look; exit 1
      fi
      moved=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
      step=compare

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
      step=build
      if ! out=$(as nix build "$dir#nixosConfigurations.${cfg.configuration}.config.system.build.toplevel" \
        --no-link --print-out-paths); then
        # A full disk or a lost network says nothing about the description:
        # that one is tried again in an hour.
        if offline; then step=network
        elif [ "$(df --output=avail -k /nix/store | tail -1)" -lt 2097152 ]; then step=space
        else echo "$key" > "$state/failed"; fi
        echo "The build failed ($step): nothing changes"; exit 1
      fi
      # It can be built: now the new inputs are the machine's.
      rm -f "$locked"; locked=""
      after=$(sha256sum "$dir/flake.lock" 2>/dev/null || true)
      if [ "$before" != "$after" ] && as git -C "$dir" ls-files --error-unmatch flake.lock >/dev/null 2>&1; then
        as git -C "$dir" commit --only -m "chore(flake): update inputs (Tlonix updates)" -- flake.lock
      fi
      step=install
      profile=/nix/var/nix/profiles/system
      if [ "$out" = "$(readlink -f "$profile")" ]; then
        echo "$key" > "$state/built"
        if [ "$out" = "$current" ]; then echo "Up to date"; else echo "Already waiting for the next start: $out"; fi
        exit 0
      fi
      was=$(readlink "$profile" | sed -nE 's/^system-([0-9]+)-link$/\1/p')
      nix-env -p "$profile" --set "$out"
      ${lib.optionalString (cfg.operation == "boot") ''
        if ! "$out/bin/switch-to-configuration" boot; then
          # It is not in the start menu, so it is not the next start's either.
          # (Built it is; only this is tried again in an hour.)
          if [ -n "$was" ]; then
            new=$(readlink "$profile" | sed -nE 's/^system-([0-9]+)-link$/\1/p')
            nix-env -p "$profile" --switch-generation "$was"
            nix-env -p "$profile" --delete-generations "$new"
          fi
          echo "The new version could not be put in the start menu"; exit 1
        fi
        # One that waited until now and was never started makes room in the
        # menu for the ones that were: those are the way back.
        old=$(readlink -f "$profile-$was-link" 2>/dev/null || true)
        if [ -n "$was" ] && [ -s ${pending} ] && [ "$(jq -r .system ${pending})" = "$old" ] \
          && [ "$old" != "$current" ] && [ "$old" != "$(readlink -f /run/booted-system)" ]; then
          nix-env -p "$profile" --delete-generations "$was"
          "$out/bin/switch-to-configuration" boot
        fi
      ''}
      ${lib.optionalString (cfg.operation == "switch") ''"$out/bin/switch-to-configuration" switch''}
      echo "$key" > "$state/built"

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
        the packages), registry.npmjs.org (for the parts of Virgil, when he
        himself changed) and, for Claude Code, downloads.claude.ai. It waits
        on a metered connection and on battery. How it is going:
        `tlonix status`. Log: `journalctl -u tlonix-update`.

        With systemd-boot, a new version that three times does not get as far
        as the login is given up by the start menu, and the one before runs.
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

    desktopApps = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Make `pkgs.claude-desktop` and `pkgs.grok-bot` their makers' newest
        releases, which Tlonix carries: these apps cannot renew themselves on
        NixOS. Each is installed only if you install it. For x86_64 computers,
        and with the same exception as `claudeCode`.
      '';
    };
  };

  config = lib.mkMerge [
    (lib.mkIf (config.tlonix.enable && !options.nixpkgs.pkgs.isDefined) {
      nixpkgs.overlays =
        lib.optional cfg.claudeCode (
          final: prev: {
            claude-code = prev.callPackage ../pkgs/claude-code { inherit (prev) claude-code; };
          }
        )
        ++ lib.optional cfg.desktopApps (
          final: prev:
          lib.optionalAttrs (prev.stdenv.hostPlatform.system == "x86_64-linux") (
            import ../pkgs/debs { pkgs = prev; }
          )
        );
    })

    (lib.mkIf on {
      systemd.services.tlonix-update = looks // {
        description = "Keep Tlonix current";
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

      # Said once by a notice, and calmly: what went wrong when it has for a
      # day, what waits when it has for three (tlonix.sh, "the updates in words").
      systemd.user.services.tlonix-update-notice = {
        description = "Say once why the updates are not going on";
        path = [ pkgs.systemd ];
        serviceConfig = {
          Type = "oneshot";
          ExecStart = "${lib.getExe cli} _notice${lib.optionalString config.tlonix.guide.enable " --virgil"}";
        };
      };
      systemd.user.timers.tlonix-update-notice = {
        wantedBy = [ "graphical-session.target" ];
        partOf = [ "graphical-session.target" ];
        after = [ "graphical-session.target" ];
        unitConfig.DefaultDependencies = false; # (why: tlonix-look's timer)
        timerConfig = {
          OnActiveSec = "2min";
          OnUnitActiveSec = "1h";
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

    # A new version that does not start goes back by itself: systemd-boot
    # counts, and after three starts that did not get as far as the login it
    # takes the one before. (GRUB does not count; there the way back is the
    # menu, by hand.)
    (lib.mkIf counts {
      boot.loader.systemd-boot.bootCounting.enable = lib.mkDefault true;
    })
    (lib.mkIf (counts && loader.bootCounting.enable) {
      systemd.services.tlonix-started = {
        description = "The login or the desktop is there";
        requiredBy = [ "boot-complete.target" ];
        before = [ "boot-complete.target" ];
        after = [ "display-manager.service" ];
        restartIfChanged = false;
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          ExecStart = "${programs}/bin/tlonix-started";
        };
      };
      systemd.services.tlonix-fell-back = {
        description = "Write down that an update did not start";
        wantedBy = [ "multi-user.target" ];
        after = [ "local-fs.target" ];
        before = [ "tlonix-update.service" ];
        restartIfChanged = false;
        serviceConfig = {
          Type = "oneshot";
          RemainAfterExit = true;
          StateDirectory = "tlonix/update";
          StateDirectoryMode = "0755";
          ExecStart = "${programs}/bin/tlonix-fell-back ${menu}/loader/entries";
        };
      };
    })

    # The disk does not fill with earlier systems. NixOS's own weekly sweep,
    # after ours has said which systems stay (pkgs/updates/tidy.sh). What a
    # person built and still has a link to is never swept.
    # `nix.gc.automatic = false;` leaves it to you.
    (lib.mkIf config.tlonix.enable {
      nix.gc.automatic = lib.mkDefault true;
      nix.gc.dates = lib.mkDefault "weekly";
      nix.gc.randomizedDelaySec = lib.mkDefault "45min";
      nix.optimise.automatic = lib.mkDefault true;
      nix.optimise.dates = lib.mkDefault "weekly";
      # A build that would fill the disk makes room first.
      nix.settings.min-free = lib.mkDefault (2 * 1024 * 1024 * 1024);
      nix.settings.max-free = lib.mkDefault (8 * 1024 * 1024 * 1024);
      systemd.services.nix-gc = {
        preStart = "${programs}/bin/tlonix-tidy";
        serviceConfig = {
          Nice = 19;
          IOSchedulingClass = "idle";
        };
      };
    })
  ];
}
