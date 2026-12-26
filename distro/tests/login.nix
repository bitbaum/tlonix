# The login, from a computer that has just been switched on: nobody is logged
# in for the test, so whoever cannot get through here could not get in at home.
# Twice, because the login is started in two ways: without a touch screen, and
# with one, where Plasma's keys to tap have to be there too. The second computer
# is a German one: nobody is logged in yet, so the system has to tell the login
# in which language to speak.
#
#   nix build .#checks.x86_64-linux.login -L     # result/*.png
{ module }:
{ lib, ... }:
let
  computer = touch: {
    imports = [ module ];
    tlonix.enable = true;
    tlonix.updates.enable = false;
    users.users.alice = {
      isNormalUser = true;
      uid = 1000;
      password = "alice";
    };
    time.timeZone = "Europe/Lisbon";
    boot.loader.grub.enable = false;
    virtualisation = {
      memorySize = 4096;
      cores = 2;
      diskSize = 4096;
      resolution = {
        x = 1280;
        y = 800;
      };
      qemu.options = lib.optional touch "-device virtio-multitouch-pci";
    };
  };
in
{
  name = "tlonix-login";
  nodes = {
    plain = {
      imports = [ (computer false) ];
      # On a Loki account, with one folder lent (the last test).
      tlonix.loki = {
        enable = true;
        url = "http://127.0.0.1:8799";
        folders = [ "projects" ];
      };
    };
    touch = {
      imports = [ (computer true) ];
      i18n.defaultLocale = "de_DE.UTF-8";
    };
  };
  testScript = ''
    def greeter(machine):
        machine.wait_for_unit("display-manager.service")
        machine.wait_until_succeeds("pgrep -f '[s]ddm-greeter'", timeout=180)
        # Drawn without a graphics card, the sky takes a while.
        machine.sleep(40)
        machine.screenshot(f"{machine.name}-login")
        print(machine.succeed("journalctl -b --no-pager | grep -i sddm | tail -30 | cut -c1-260"))

    def gets_in(machine):
        machine.send_chars("alice\n")
        machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=180)
        machine.wait_until_fails("pgrep -f '[s]ddm-greeter'", timeout=60)
        # A login that ends on the sky alone, without the bar, is not one.
        machine.wait_until_succeeds(
            "su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 busctl --user call org.kde.plasmashell /PlasmaShell"
            " org.kde.PlasmaShell evaluateScript s \"print(panels().length)\"' | grep '\"[1-9]'",
            timeout=180,
        )
        machine.sleep(20)
        machine.screenshot(f"{machine.name}-logged-in")

    def finger(machine, x, y):
        # On the made-up touch screen, which counts to 32767 each way.
        def axis(name, value, size):
            return {"type": "mtt", "data": {"type": "data", "slot": 0, "tracking-id": 7, "axis": name, "value": value * 32767 // size}}
        def step(kind, tracking):
            return {"type": "mtt", "data": {"type": kind, "slot": 0, "tracking-id": tracking, "axis": "x", "value": 0}}
        assert machine.qmp_client is not None
        touching = {"type": "btn", "data": {"button": "touch", "down": True}}
        machine.qmp_client.send("input-send-event", {"events": [touching, step("begin", 7), axis("x", x, 1280), axis("y", y, 800)]})
        machine.sleep(1)
        machine.qmp_client.send("input-send-event", {"events": [{"type": "btn", "data": {"button": "touch", "down": False}}, step("end", -1)]})

    # One after the other: both draw the sky with the processors alone.
    with subtest("without a touch screen the plain login lets the person in"):
        plain.start()
        greeter(plain)
        plain.fail("grep -qsx E:ID_INPUT_TOUCHSCREEN=1 /run/udev/data/c13:*")
        plain.fail("pgrep -f '[p]lasma-keyboard'")
        gets_in(plain)

    with subtest("work from Loki sees the folder it was lent, and nothing else of the person's"):
        plain.succeed(
            "su - alice -c 'mkdir -p ~/projects/shop ~/.ssh ~/Documents ~/.config/loki; echo k > ~/.ssh/id; echo d > ~/Documents/d;"
            " echo ck_test0123456789 > ~/.config/loki/fleet-runner-token'"
        )
        alice = "XDG_RUNTIME_DIR=/run/user/1000 systemctl --user"
        plain.succeed(f"su - alice -c '{alice} start loki-agent'")
        plain.sleep(5)
        pid = plain.succeed(f"su - alice -c '{alice} show -P MainPID loki-agent'").strip()
        print(plain.succeed(f"su - alice -c '{alice} status --no-pager loki-agent' | cut -c1-200"))
        assert pid != "0", "the agent runs"
        # As the agent finds it: its own view of the files and of what runs.
        inside = f"/proc/{pid}/root"
        seen = plain.succeed(f"ls -A {inside}/home/alice | xargs").split()
        print(seen)
        assert "projects" in seen and not {".ssh", "Documents"} & set(seen), seen
        plain.succeed(f"echo x > {inside}/home/alice/projects/shop/new; echo x > {inside}/home/alice/kept")
        plain.succeed("test -e /home/alice/projects/shop/new && test ! -e /home/alice/kept && test -e /home/alice/.local/state/tlonix/box/kept")
        plain.succeed(f"test ! -e {inside}/run/user/1000/bus && test -e /run/user/1000/bus")
        plain.fail(f"cat {inside}/proc/[0-9]*/comm | grep plasmashell")
        plain.succeed("cat /proc/[0-9]*/comm | grep plasmashell")
        assert "~/projects and no other folder" in plain.succeed("su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 tlonix-loki status || true'")
        plain.shutdown()

    with subtest("with a touch screen the login has keys to tap, and lets the person in"):
        touch.start()
        greeter(touch)
        touch.succeed("grep -qsx E:ID_INPUT_TOUCHSCREEN=1 /run/udev/data/c13:*")
        touch.wait_until_succeeds("pgrep -u sddm -f '[p]lasma-keyboard'", timeout=60)
        touch.succeed("tr '\\0' '\\n' < /proc/$(pgrep -u sddm -f '[s]ddm-greeter' | tail -1)/environ | grep -x LANG=de_DE.UTF-8")
        # A finger on the line for the password; the picture shows the keys.
        finger(touch, 270, 666)
        touch.sleep(8)
        touch.screenshot("touch-login-keys")
        gets_in(touch)
        # (Written once the sky and the bar are there, which takes a while here.)
        touch.wait_until_succeeds("su alice -c 'kreadconfig6 --file kwinrc --group Wayland --key InputMethod' | grep -qi plasma", timeout=180)
        touch.screenshot("touch-ready")

    # Whoever logs out leaves nothing behind: systemd finds an order in which to
    # stop everything, with no part of ours in a circle. (Plasma's crash reporter
    # has one of its own.) Asked for as the start menu does it: a session that is
    # ended by force looks like a crash to the login, which then does not return.
    with subtest("logging out stops the desktop in order"):
        touch.succeed("su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 busctl --user call org.kde.Shutdown /Shutdown org.kde.Shutdown logout'")
        touch.wait_until_fails("pgrep -u alice plasmashell", timeout=120)
        touch.wait_until_succeeds("pgrep -f '[s]ddm-greeter'", timeout=180)
        touch.fail("journalctl -b --no-pager | grep 'ordering cycle' | grep tlonix")
  '';
}
