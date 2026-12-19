# The /etc/nixos/configuration.nix of the machine in the "becomes" test: a
# plain NixOS with one person and no desktop, as a new installation is. The
# first two imports and the lines marked "test" are what a virtual machine in
# the test harness needs; a real machine has a disk and a boot loader there.
{ lib, modulesPath, ... }:
{
  imports = [
    (modulesPath + "/virtualisation/qemu-vm.nix") # test
    (modulesPath + "/testing/test-instrumentation.nix") # test
  ];

  networking.hostName = "fresh";
  time.timeZone = "Europe/Lisbon";
  users.users.alice = {
    isNormalUser = true;
    uid = 1000;
    password = "alice";
  };
  services.displayManager.autoLogin = {
    enable = true;
    user = "alice";
  };

  boot.loader.grub.enable = false; # test: started from a kernel, not a disk
  system.switch.enable = true; # test: the harness leaves the switching program out
  nix.settings.substituters = lib.mkForce [ ]; # test: there is no network to ask
  virtualisation.memorySize = 6144; # test
  virtualisation.cores = 4; # test
  virtualisation.diskSize = 4096; # test
  virtualisation.resolution = {
    x = 1280;
    y = 800;
  }; # test
  # test: the same name for the system whichever way its source was fetched
  system.nixos.versionSuffix = lib.mkOverride 40 "-test";
  system.nixos.revision = lib.mkOverride 40 null;

  system.stateVersion = "26.11";
}
