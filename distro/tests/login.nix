# The login, from a computer that has just been switched on: nobody is logged
# in for the test, so whoever cannot get through here could not get in at home.
# Twice, because the login is started in two ways: without a touch screen, and
# with one, where Plasma's keys to tap have to be there too. The second computer
# is a German one: nobody is logged in yet, so the system has to tell the login
# in which language to speak.
#
#   nix build .#checks.x86_64-linux.login -L     # result/*.png
{ module }:
{ lib, pkgs, ... }:
let
  agentsPackage = pkgs.callPackage ../pkgs/agents { };
  agents = lib.getExe agentsPackage;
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
      # For the levels of the coding helpers: the two ways round a box that a
      # builder's computer often has, and an account on Loki.
      nix.settings.trusted-users = [ "alice" ];
      virtualisation.docker.enable = true;
      # In Claude Code's place: no account, no model.
      environment.systemPackages = [
        pkgs.git
        (pkgs.writeShellScriptBin "claude" (builtins.readFile ./claude-stand-in.sh))
      ];
      security.sudo.wheelNeedsPassword = false;
      users.users.alice.extraGroups = [
        "docker"
        "wheel"
      ];
      tlonix.loki = {
        enable = true;
        url = "http://127.0.0.1:8799";
      };
    };
    touch = {
      imports = [ (computer true) ];
      i18n.defaultLocale = "de_DE.UTF-8";
    };
  };
  testScript = ''
    import shlex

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

    # What each level of `tlonix safety` promises, on a computer in use.
    def alice(command):
        return f"su - alice -c {shlex.quote('export XDG_RUNTIME_DIR=/run/user/1000; ' + command)}"

    with subtest("Protected: no Docker, no desktop, no administrator, no way round through Nix; the files are there"):
        plain.succeed(alice("mkdir -p ~/projects/shop ~/.ssh ~/.config/loki; echo k > ~/.ssh/id; echo d > ~/letter; echo ck_test0123456789 > ~/.config/loki/fleet-runner-token"))
        looks = "; ".join([
            "docker version >/dev/null 2>&1 && echo DOCKER",
            "test -S /run/docker.sock && echo DOCKER-SOCKET",
            "nix store info 2>&1 | grep -q 'Trusted: 1' && echo NIX-TRUSTED",
            "nix store info 2>&1 | grep -q 'Trusted: 0' && echo nix-works",
            "systemctl --user show >/dev/null 2>&1 && echo DESKTOP",
            "sudo -n true 2>/dev/null && echo ADMINISTRATOR",
            "cat ~/.ssh/id 2>/dev/null",
            "cat ~/letter",
            "echo new > ~/projects/shop/new",
            "true",
        ])
        opened = plain.succeed(alice(f"${agents} safety-start -- code bash -c {shlex.quote(looks)}"))
        print("Open:", opened)
        # Open has them all: so the test would see them.
        for word in ("DOCKER", "DOCKER-SOCKET", "NIX-TRUSTED", "DESKTOP", "ADMINISTRATOR"):
            assert word in opened.split(), word
        assert "k" in opened.split(), "the SSH key"
        notes = plain.succeed(alice("tlonix safety"))
        assert "through Docker any program" in notes and "Nix trusts your account" in notes, notes
        plain.succeed(alice("tlonix safety set protected"))
        said = plain.succeed(alice(f"${agents} safety-start -- code bash -c {shlex.quote(looks)}"))
        assert said.split() == ["nix-works", "d"], said
        plain.succeed("test -e /home/alice/projects/shop/new && rm /home/alice/projects/shop/new")
        plain.succeed(alice("tlonix safety set locked projects"))
        said = plain.succeed(alice(f"cd ~/projects/shop && ${agents} safety-start -- code bash -c {shlex.quote(looks)}"))
        assert said.split() == ["nix-works"], said
        plain.succeed("test -e /home/alice/projects/shop/new")
        plain.succeed(alice("tlonix safety set protected"))

    # A build has no room for a box within its own, and skips these there.
    # Here a box has to work, and a test that is left out is a failure.
    with subtest("Every sentence of the levels, and the box of one project"):
        plain.copy_from_host("${./agents.py}", "/tmp/agents.py")
        said = plain.succeed(alice(
            "BOX_MUST_WORK=1 CLI=/run/current-system/sw AGENTS=${agentsPackage} GUIDE=/none ABOUT=/none"
            " PATH=${lib.makeBinPath [ pkgs.git ]}:$PATH ${lib.getExe pkgs.python3} -B /tmp/agents.py Box Safety GitHub 2>&1"
        ))
        print(said)
        assert said.rstrip().endswith("OK"), "a test was left out"

    with subtest("A whole piece of work from Loki at each level, and the way back from it"):
        shop = "/home/alice/projects/shop"
        plain.succeed(alice("tlonix safety set open"))
        plain.succeed(alice(f"cd {shop} && rm -f new && git init -q && git config user.name Alice && git config user.email alice@example.org && echo first > main.c && git add -A && git commit -qm first"))
        plain.succeed(alice("systemctl --user restart loki-agent"))
        wanted = {
            "open": ["d", "k", "DOCKER-SOCKET", "DESKTOP", "ADMINISTRATOR", "NIX-TRUSTED", "end"],
            "protected": ["d", "nix-works", "end"],
            "locked projects": ["nix-works", "end"],
        }
        for level, sees in wanted.items():
            # Nothing but the choice: the agent follows by itself.
            print(plain.succeed(alice(f"tlonix safety set {level}")))
            plain.wait_until_fails(alice("tlonix safety") + " | grep 'still works at'", timeout=150)
            for unit in ("loki-agent", "tlonix-loki-beside"):
                plain.wait_until_succeeds(alice(f"systemctl --user is-active {unit}"), timeout=60)
            print(plain.succeed(alice("${lib.getExe pkgs.nodejs} ${./loki-job.mjs} " + shop)))
            plain.wait_until_succeeds(f"grep -qx end {shop}/seen", timeout=30)
            saw = plain.succeed(f"cat {shop}/seen").split()
            assert saw == sees, f"{level}: {saw}"
            plain.succeed(f"grep -qx second {shop}/main.c")
            print(plain.succeed(alice(f"cd {shop} && tlonix code --undo --yes")))
            plain.succeed(f"test ! -e {shop}/seen && grep -qx first {shop}/main.c")
        print(plain.succeed(alice("journalctl --user -u tlonix-loki-beside --no-pager | tail -20")))
        plain.succeed(alice("systemctl --user show loki-agent -p FreezerState | grep -x FreezerState=running"))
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
