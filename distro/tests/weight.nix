# What Tlonix weighs when nobody touches it: memory in use and how busy the
# processors are, three minutes after logging in, on a machine like an old
# laptop (two processors, 4 GB, no graphics card: everything on the screen
# is drawn by the processors). Once as Tlonix is, once with tlonix.light.
#
# Nothing is judged here except that both desktops come up: the numbers are
# printed and kept (weights.txt), and the documents quote them.
{ module }:
{ lib, ... }:
let
  machine =
    light:
    { ... }:
    {
      imports = [ module ];
      tlonix.enable = true;
      tlonix.light.enable = light;
      users.users.alice = {
        isNormalUser = true;
        uid = 1000;
        password = "alice";
      };
      services.displayManager.autoLogin = {
        enable = true;
        user = "alice";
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
      };
    };
in
{
  name = "tlonix-weight";
  globalTimeout = 40 * 60;
  nodes.full = machine false;
  nodes.light = machine true;

  testScript = ''
    import os

    def weigh(machine, name):
        machine.start()
        machine.wait_for_unit("display-manager.service")
        machine.wait_until_succeeds("pgrep -u alice plasmashell", timeout=900)
        machine.wait_until_succeeds(
            "grep -q '^wallpaperplugin=com.tlonix.sky$' /home/alice/.config/plasma-org.kde.plasma.desktop-appletsrc",
            timeout=600,
        )
        # Let what starts once (the first login) finish.
        machine.sleep(180)
        machine.screenshot(f"weight-{name}")
        lines = [f"== {name} =="]
        lines.append(machine.succeed("awk '/^MemTotal|^MemAvailable|^SwapTotal|^SwapFree/ {printf \"%s %d MB\\n\", $1, $2/1024}' /proc/meminfo"))
        lines.append("in use (total less available): " + machine.succeed("awk '/^MemTotal/ {t=$2} /^MemAvailable/ {a=$2} END {printf \"%d MB\", (t-a)/1024}' /proc/meminfo"))
        before = machine.succeed("head -1 /proc/stat").split()
        machine.sleep(60)
        after = machine.succeed("head -1 /proc/stat").split()
        delta = [int(b) - int(a) for a, b in zip(before[1:9], after[1:9])]
        busy = 100 * (sum(delta) - delta[3] - delta[4]) / sum(delta)
        lines.append(f"processors busy over one minute at rest: {busy:.1f} % of both")
        lines.append("the eight largest programs (MB of memory of their own, name):")
        lines.append(machine.succeed("ps -eo rss,comm --sort=-rss | head -9 | tail -8 | awk '{printf \"  %d %s\\n\", $1/1024, $2}'"))
        lines.append("the eight busiest since start (seconds of processor, name):")
        lines.append(machine.succeed("ps -eo cputimes,comm --sort=-cputimes | head -9 | tail -8 | awk '{printf \"  %d %s\\n\", $1, $2}'"))
        lines.append("Virgil's service: " + machine.succeed("su - alice -c 'XDG_RUNTIME_DIR=/run/user/1000 systemctl --user is-active tlonix-guide.service' || true").strip())
        lines.append("file index: " + machine.succeed("pgrep -c baloo || true").strip() + " baloo processes")
        lines.append("zram: " + machine.succeed("swapon --show=NAME,SIZE --noheadings | tr '\\n' ' ' || true").strip())
        machine.shutdown()
        return "\n".join(lines) + "\n"

    text = weigh(full, "full") + "\n" + weigh(light, "light")
    print(text)
    with open(os.path.join(os.environ.get("out", "."), "weights.txt"), "w") as f:
        f.write(text)
  '';
}
