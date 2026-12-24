# The updater on a machine with a real start menu: an update is built and
# waits for the next start; one whose login never comes is given up after
# three starts, by itself; the version before runs again and says so; and the
# next good one goes through.
#
#   nix build .#checks.x86_64-linux.updates -L     # result/updates.txt
#
# (Everything the updater can meet without restarting is in updates.sh.)
#
# The machine has no network. The flake in its folder has no inputs, and in
# place of a configuration it names a system that is in the store already, so
# "building" it is looking it up. Everything after that is what happens at
# home: the profile, systemd-boot and its counting, the restarts.
{ module }:
{ lib, ... }:
let
  common = {
    imports = [ module ];
    tlonix.enable = true;
    tlonix.updates.flake = "/etc/nixos";
    tlonix.updates.configuration = "machine";
    # By hand in here, so that nothing happens between two lines.
    systemd.timers.tlonix-update.wantedBy = lib.mkForce [ ];
    boot.loader.grub.enable = false;
    boot.loader.systemd-boot.enable = true;
    boot.loader.efi.canTouchEfiVariables = true;
    boot.loader.timeout = 0;
    networking.hostName = lib.mkForce "machine";
    users.users.alice = {
      isNormalUser = true;
      uid = 1000;
      password = "alice";
    };
    virtualisation = {
      useBootLoader = true;
      useEFIBoot = true;
      memorySize = 3072;
      cores = 2;
      diskSize = 8192;
    };
  };
in
{
  name = "tlonix-updates";
  globalTimeout = 40 * 60;

  # The two newer versions are the same machine with a line more, and in its
  # store from the start. (Not machines of their own: each would have its own
  # disk image built, and none of them is ever started.)
  nodes.machine =
    { config, extendModules, ... }:
    let
      version =
        extra:
        (extendModules {
          modules = [
            extra
            { system.extraDependencies = lib.mkForce [ ]; }
          ];
        }).config.system.build.toplevel;
    in
    {
      imports = [ common ];
      system.build.broken = version {
        environment.etc."version".text = "broken\n";
        systemd.services.display-manager.enable = lib.mkForce false;
      };
      system.build.better = version { environment.etc."version".text = "better\n"; };
      system.extraDependencies = [
        config.system.build.broken
        config.system.build.better
      ];
    };

  testScript =
    { nodes, ... }:
    ''
      import json
      import os

      first = "${nodes.machine.system.build.toplevel}"
      broken = "${nodes.machine.system.build.broken}"
      better = "${nodes.machine.system.build.better}"
      state = "/var/lib/tlonix/update"
      entries = "/boot/loader/entries"
      kept: list[str] = []

      def running():
          return machine.succeed("readlink -f /run/current-system").strip()

      def next_start():
          return machine.succeed("readlink -f /nix/var/nix/profiles/system").strip()

      def entry(system):
          return machine.succeed(f"basename $(grep -lF init={system}/init {entries}/nixos-*.conf)").strip()

      def how():
          s = json.loads(machine.succeed(f"cat {state}/state.json"))
          return (s["result"], s["why"])

      def newest(system):
          flake = '{ outputs = _: { nixosConfigurations.machine.config.system.build.toplevel = builtins.appendContext "SYSTEM" { "SYSTEM" = { path = true; }; }; }; }'
          machine.succeed(f"mkdir -p /etc/nixos && cat > /etc/nixos/flake.nix <<'END'\n{flake.replace('SYSTEM', system)}\nEND")
          machine.succeed("systemctl start tlonix-update.service")

      def note(title):
          kept.append(f"== {title} ==\n" + machine.succeed("tlonix status; tlonix doctor || true"))

      machine.start()
      machine.wait_for_unit("multi-user.target")

      with subtest("a version whose login is there is called good"):
          assert running() == first
          machine.wait_for_unit("tlonix-started.service", timeout=600)
          machine.wait_for_unit("boot-complete.target")
          machine.wait_until_succeeds(f"! ls {entries} | grep -F +", timeout=60)

      with subtest("an update waits for the next start"):
          newest(broken)
          assert how() == ("ok", ""), how()
          assert running() == first and next_start() == broken
          assert entry(broken).endswith("+3.conf"), entry(broken)
          machine.succeed("tlonix status | grep -F 'Update ready: built'")
          note("an update waits")

      with subtest("its login never comes, three times"):
          for left in (2, 1, 0):
              machine.shutdown()
              machine.start()
              machine.wait_for_unit("multi-user.target")
              assert running() == broken, running()
              assert entry(broken).endswith(f"+{left}-{3 - left}.conf"), entry(broken)
              machine.fail("systemctl is-active boot-complete.target")

      with subtest("then the version before runs again, by itself, and says so"):
          machine.shutdown()
          machine.start()
          machine.wait_for_unit("multi-user.target")
          assert running() == first, running()
          machine.wait_for_unit("tlonix-fell-back.service")
          assert how() == ("failed", "boot"), how()
          assert next_start() == first
          machine.fail(f"test -e {state}/pending.json")
          machine.succeed("tlonix status | grep -F 'did not start three times'")
          note("it went back")

      with subtest("the same one is not tried again"):
          machine.succeed("systemctl start tlonix-update.service")
          assert how() == ("failed", "boot"), how()
          assert next_start() == first

      with subtest("a newer one is, and goes through"):
          newest(better)
          assert next_start() == better
          machine.shutdown()
          machine.start()
          machine.wait_for_unit("tlonix-started.service", timeout=600)
          machine.wait_for_unit("boot-complete.target")
          assert running() == better, running()
          machine.wait_until_succeeds(f"! grep -lF init={better}/init {entries}/*+*.conf", timeout=60)
          assert how()[0] == "ok", how()
          note("a newer one runs")

      with subtest("the weekly sweep keeps what there is to go back to"):
          machine.succeed("systemctl start nix-gc.service")
          machine.succeed(f"test -e {first}/init && test -e {better}/init")
          machine.succeed(f"grep -qF init={first}/init {entries}/*.conf")

      with open(os.path.join(os.environ.get("out", "."), "updates.txt"), "w") as f:
          f.write("\n".join(kept))
    '';
}
