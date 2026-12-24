# The desktop's place in the queue, and the notes that survive the button.
# No desktop is drawn here: what is tried is the queue itself.
{ module }:
{ lib, ... }:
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

    # Alone, before the processor is taken: a program with no processor time
    # would never come to fill the memory.
    with subtest("out of memory: the program that takes it is closed, the desktop is not"):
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
        print(machine.succeed("journalctl -b --no-pager | grep -iE 'oom' | tail -8"))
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

        before = used("session"), used("app")
        machine.sleep(10)
        desk, apps = used("session") - before[0], used("app") - before[1]
        print(f"desktop {desk}, programs {apps}")
        assert desk > 5 * apps, (desk, apps)

    with subtest("memory is kept for the desktop"):
        for path in (f"{slices}/session.slice", slices, "/sys/fs/cgroup/user.slice"):
            assert machine.succeed(f"cat {path}/memory.low").strip() == str(512 * 2**20), path

    with subtest("a computer that stopped completely restarts by itself"):
        assert "2min" in machine.succeed("systemctl show -p RuntimeWatchdogUSec")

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
        report = json.loads(alice("tlonix-steady report --json"))[0]
        print(alice("tlonix-steady report"))
        assert report["kind"] == "stopped" and report["cause"] == "processor", report
        assert any(name.startswith(("hog", "desk")) for name in report["busiest"]), report

    with subtest("an ordinary restart is not a report"):
        machine.shutdown()
        machine.start()
        machine.wait_for_unit("tlonix-steady.service")
        machine.sleep(4)
        assert len(json.loads(alice("tlonix-steady report --json"))) == 1
  '';
}
