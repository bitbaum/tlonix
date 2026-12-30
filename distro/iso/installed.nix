# A machine as the installer leaves it: what its job writes into
# configuration.nix and hardware-configuration.nix for a computer that starts
# with UEFI and has its disk encrypted, joined with the template's flake.nix.
#
# Nobody runs this machine. It is built so that the stick holds everything a
# real one is made of: live.nix puts it, and what its varying parts are built
# from, into the image. A machine installed from the stick differs from it in
# names, numbers and hardware, and those parts are built on the spot, with no
# network. The install test (tests/install.nix) installs one that differs in
# every answer, with the network cut.
{ modulesPath, lib, ... }:

{
  imports = [ (modulesPath + "/installer/scan/not-detected.nix") ];

  # ── flake.nix (the template) ────────────────────────────────────────────
  tlonix.enable = true;
  tlonix.guide.systemSettings = ./tlonix.json;
  tlonix.guide.keptSettings = ../template/home/settings.json;
  tlonix.loki.enable = true;

  # ── configuration.nix (the installer's job) ─────────────────────────────
  boot.loader.systemd-boot.enable = true;
  boot.loader.efi.canTouchEfiVariables = true;

  networking.hostName = "tlonix";
  networking.networkmanager.enable = true;

  time.timeZone = "Europe/London";
  i18n.defaultLocale = "en_US.UTF-8";

  services.xserver.xkb = {
    layout = "us";
    variant = "";
  };

  users.users."you" = {
    isNormalUser = true;
    description = "You";
    extraGroups = [
      "networkmanager"
      "wheel"
    ];
  };

  programs.firefox.enable = true;

  system.stateVersion = "26.11";

  # ── hardware-configuration.nix (nixos-generate-config) ──────────────────
  boot.initrd.availableKernelModules = [
    "xhci_pci"
    "ahci"
    "nvme"
    "usb_storage"
    "sd_mod"
  ];
  boot.kernelModules = [ "kvm-intel" ];

  fileSystems."/" = {
    device = "/dev/mapper/luks-00000000-0000-4000-8000-000000000000";
    fsType = "ext4";
  };
  boot.initrd.luks.devices."luks-00000000-0000-4000-8000-000000000000".device =
    "/dev/disk/by-uuid/00000000-0000-4000-8000-000000000000";
  fileSystems."/boot" = {
    device = "/dev/disk/by-uuid/0000-0000";
    fsType = "vfat";
    options = [
      "fmask=0077"
      "dmask=0077"
    ];
  };
  swapDevices = [ ];

  nixpkgs.hostPlatform = lib.mkDefault "x86_64-linux";
  hardware.cpu.intel.updateMicrocode = lib.mkDefault true;
  hardware.cpu.amd.updateMicrocode = lib.mkDefault true;
}
