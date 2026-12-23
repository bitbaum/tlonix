# Printing: a computer that was told yes finds a printer on the network with no
# driver and no address typed, and a page comes out. It says nothing about
# itself, and one that was not told yes has none of it.
{ module }:
{ lib, ... }:
let
  computer = yes: {
    imports = [ module ];
    tlonix.enable = true;
    tlonix.look.enable = false; # no desktop: this is about the paper
    tlonix.updates.enable = false;
    tlonix.printing.enable = lib.mkIf yes true;
    boot.loader.grub.enable = false;
  };
in
{
  name = "tlonix-printing";
  nodes = {
    computer = computer true;
    untouched = computer false;
    # A printer as they are sold today: IPP Everywhere, announced on the network.
    printer =
      { config, pkgs, ... }:
      {
        # ippeveprinter looks its own name up, and wants both kinds of address.
        networking.extraHosts = ''
          ${config.networking.primaryIPAddress} printer.local
          ${config.networking.primaryIPv6Address} printer.local
        '';
        services.avahi = {
          enable = true;
          settings.server.allow-interfaces = [ "eth1" ]; # the network the machines share
          settings.publish.disable-publishing = false;
          settings.publish.disable-user-service-publishing = false;
          settings.publish.publish-addresses = true;
        };
        environment.systemPackages = [ pkgs.avahi ];
        networking.firewall.allowedTCPPorts = [ 8631 ];
        systemd.services.press = {
          wantedBy = [ "multi-user.target" ];
          after = [ "avahi-daemon.service" "network-online.target" ];
          wants = [ "network-online.target" ];
          requires = [ "avahi-daemon.service" ];
          serviceConfig.Restart = "on-failure";
          script = ''
            mkdir -p /var/press /var/press-keys
            exec ${pkgs.cups}/bin/ippeveprinter -k -K /var/press-keys -d /var/press -n printer.local -p 8631 -M Tlonix -m Press "Moon Press"
          '';
        };
      };
  };
  testScript = ''
    start_all()
    printer.wait_for_open_port(8631, addr="printer.local", timeout=120)
    computer.wait_for_unit("multi-user.target")
    untouched.wait_for_unit("multi-user.target")

    with subtest("the printer is found, by itself, and prints"):
        computer.wait_until_succeeds("lpstat -e | grep -x Moon_Press", timeout=120)
        computer.succeed("echo 'The first page.' > /tmp/page.txt && lp -d Moon_Press /tmp/page.txt")
        printer.wait_until_succeeds("test -n \"$(find /var/press -type f -size +0)\"", timeout=120)

    with subtest("the computer says nothing about itself"):
        said = printer.succeed("avahi-browse --all --terminate --parsable --resolve")
        print(said)
        assert "Moon" in said, "the printer does not see even itself"
        assert "computer" not in said, said
        computer.fail("systemctl is-active cups-browsed.service")

    with subtest("a computer that was not told yes has no printing"):
        untouched.fail("systemctl cat cups.service")
        untouched.fail("systemctl cat avahi-daemon.service")
  '';
}
