# The desktop's place in the queue, and the notes that survive the button.
# No desktop is drawn here: what is tried is the queue itself.
{ module }:
{ lib, pkgs, ... }:
let
  # Needs far more memory than it may have, all of it, all the time.
  thrash = pkgs.writers.writePython3Bin "thrash" { } ''
    import os

    held = [bytearray(os.urandom(2**20)) for _ in range(300)]
    while True:
        for part in held:
            for at in range(0, len(part), 4096):
                part[at] = part[at] ^ 1
  '';
in
{
  name = "tlonix-steady";
  globalTimeout = 15 * 60;
  nodes.machine = {
    imports = [ module ];
    tlonix.enable = true;
    tlonix.look.enable = false;
    tlonix.guide.enable = false;
    users.users.alice = {
      isNormalUser = true;
      uid = 1000;
      linger = true;
      extraGroups = [ "wheel" ];
    };
    # NixOS's test machines stop on purpose when memory runs out; a computer
    # does not, and what a computer does is what is tried here.
    boot.kernel.sysctl."vm.panic_on_oom" = lib.mkForce 0;
    systemd.services.tlonix-steady.environment.TLONIX_STEADY_EVERY = "2";
    virtualisation = {
      cores = 2;
      memorySize = 2048;
    };
  };

  testScript = ''
    import json

    def alice(command):
        return machine.succeed(f"su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 {command}'")

    machine.wait_for_unit("tlonix-steady.service")
    machine.wait_for_unit("user@1000.service")

    with subtest("nothing noticed on a quiet computer"):
        assert "Nothing noticed" in alice("tlonix-steady report")

    # A group exists only while something runs in it, so something does.
    with subtest("systemd-oomd watches programs, background work and builds, never the desktop"):
        for name in ("session", "app", "background"):
            alice(f"systemd-run --user --slice={name}.slice --unit=quiet-{name} sleep infinity")
        machine.succeed("systemd-run --slice=builds.slice --unit=quiet-build sleep infinity")
        for name in ("/app.slice", "/background.slice", "/builds.slice"):
            machine.wait_until_succeeds(f"oomctl | grep -F {name}", timeout=30)
        assert "session.slice" not in machine.succeed("oomctl")

    with subtest("an update is built where it gets what is left over, and goes first"):
        for name in ("nix-daemon", "tlonix-update"):
            said = machine.succeed(f"systemctl show -p Slice,OOMScoreAdjust {name}")
            assert "Slice=builds.slice" in said and "OOMScoreAdjust=500" in said, said
        assert "zram" in machine.succeed("swapon --show --noheadings")

    # Alone, before the processor is taken: a program with no processor time
    # would never come to fill the memory.
    with subtest("a program that only waits for memory is closed before the computer stands still"):
        alice("systemd-run --user --slice=session.slice --unit=desk sleep infinity")
        alice("systemd-run --user --slice=app.slice --unit=calm sleep infinity")
        alice("systemd-run --user --slice=app.slice --unit=stuck -p MemoryHigh=40M ${lib.getExe thrash}")
        machine.wait_until_succeeds("su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 systemctl --user show -P Result stuck' | grep -qx oom-kill", timeout=240)
        said = machine.succeed("journalctl -b -u systemd-oomd | grep 'due to memory pressure'")
        assert "app.slice/stuck.service" in said, said
        for name in ("desk", "calm"):
            alice(f"systemctl --user is-active {name}")
        machine.wait_until_succeeds("grep -q stuck.service /var/lib/tlonix/steady/reports/*-closed.json", timeout=30)
        assert "a program was closed: stuck.service" in alice("tlonix-steady report")

    with subtest("out of memory at once: the program that takes it is closed, the desktop is not"):
        alice("systemd-run --user --slice=session.slice --unit=window sleep infinity")
        alice("systemd-run --user --slice=app.slice --unit=small sleep infinity")
        alice("systemd-run --user --slice=app.slice --unit=eater tail /dev/zero")
        for _ in range(60):
            state = machine.execute("su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 systemctl --user is-active eater'")[1].strip()
            print("eater", state, machine.succeed("awk '/MemAvailable|SwapFree/ {print $2}' /proc/meminfo").split())
            if state != "active":
                break
            machine.sleep(1)
        assert state != "active", state
        alice("systemctl --user is-active window")
        alice("systemctl --user is-active small")

    with subtest("the desktop goes first, however many programs want the processor"):
        spin = "sh -c \"while :; do :; done\""
        for i in range(12):
            alice(f"systemd-run --user --slice=app.slice --unit=hog{i} {spin}")
        for i in range(2):
            alice(f"systemd-run --user --slice=session.slice --unit=desk{i} {spin}")
        slices = "/sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service"

        def used(name):
            return int(machine.succeed(f"awk '/^usage_usec/ {{print $2}}' {slices}/{name}.slice/cpu.stat"))

        def build():
            return int(machine.succeed("awk '/^usage_usec/ {print $2}' /sys/fs/cgroup/builds.slice/cpu.stat"))

        for i in range(4):
            machine.succeed(f"systemd-run --slice=builds.slice --unit=build{i} {spin}")
        before = used("session"), used("app"), build()
        machine.sleep(10)
        desk, apps, builds = used("session") - before[0], used("app") - before[1], build() - before[2]
        print(f"desktop {desk}, programs {apps}, builds {builds}")
        assert desk > 5 * apps, (desk, apps)
        assert desk + apps > 5 * builds, (desk, apps, builds)
        machine.succeed("systemctl stop 'build[0-9].service'")

    with subtest("memory is kept for the desktop"):
        total = int(machine.succeed("awk '/^MemTotal/ {print $2}' /proc/meminfo")) * 1024
        for path in (f"{slices}/session.slice", slices, "/sys/fs/cgroup/user.slice"):
            low = int(machine.succeed(f"cat {path}/memory.low"))
            assert 0.10 * total < low < 0.14 * total, (path, low, total)
        assert int(machine.succeed("cat /sys/fs/cgroup/system.slice/memory.min")) >= 96 * 2**20

    with subtest("no hardware clock restarts a computer that only sleeps"):
        assert "RuntimeWatchdogUSec=0" in machine.succeed("systemctl show -p RuntimeWatchdogUSec")

    with subtest("others cannot read which programs ran"):
        machine.fail("su nobody -s /bin/sh -c 'ls /var/lib/tlonix/steady'")

    with subtest("switched off by the button: the next start says so, and what was busy"):
        # Now the desktop itself has more to do than there are processors.
        for i in range(2, 8):
            alice(f"systemd-run --user --slice=session.slice --unit=desk{i} {spin}")
        machine.wait_until_succeeds("grep -q '\"slow\": true' /var/lib/tlonix/steady/notes", timeout=90)
        machine.sleep(6)
        machine.crash()
        machine.wait_for_unit("tlonix-steady.service")
        machine.wait_until_succeeds("ls /var/lib/tlonix/steady/reports/*-stopped.json", timeout=60)
        report = next(r for r in json.loads(alice("tlonix-steady report --json")) if r["kind"] == "stopped")
        print(alice("tlonix-steady report"))
        assert report["kind"] == "stopped" and report["cause"] == "processor", report
        assert any(name.startswith(("hog", "desk")) for name in report["busiest"]), report

    with subtest("an ordinary restart is not a report"):
        machine.shutdown()
        machine.start()
        machine.wait_for_unit("tlonix-steady.service")
        machine.sleep(4)
        assert sum(r["kind"] == "stopped" for r in json.loads(alice("tlonix-steady report --json"))) == 1
  '';
}
