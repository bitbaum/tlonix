# Stands in for the /etc/nixos/configuration.nix a real machine has, when CI
# checks that the template (distro/template/flake.nix) evaluates. It is the
# least a NixOS system needs: a boot loader, a disk, a release.
{
  boot.loader.systemd-boot.enable = true;
  boot.loader.efi.canTouchEfiVariables = true;
  fileSystems."/" = {
    device = "/dev/disk/by-label/nixos";
    fsType = "ext4";
  };
  fileSystems."/boot" = {
    device = "/dev/disk/by-label/boot";
    fsType = "vfat";
  };
  time.timeZone = "Europe/Lisbon";
  system.stateVersion = "26.11";
}
