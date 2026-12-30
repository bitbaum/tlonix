# The system on the stick: NixOS's graphical installation image, with Tlonix
# switched on and the Tlonix installer in place of NixOS's.
#
# It starts straight into the desktop, as the user "nixos", who has no
# password and may do anything (it is a stick, and nothing on it is kept).
# One icon on the desktop installs it.
{
  lib,
  pkgs,
  config,
  modulesPath,
  # This flake, the NixOS it is locked to, and Loki's source that Tlonix's
  # lock names; the installer (installer/).
  self,
  nixpkgs,
  loki,
  installer,
  # A machine as the installer leaves it (installed.nix), evaluated; and the
  # same with the newest Linux, as it is left from the menu's second line.
  installed,
  installedNewest,
  # The emblem and the logo, drawn (art.nix).
  art,
  ...
}:

let
  version = "0.3.0-preview";

  # Everything such a machine is built from.
  builtFrom =
    machine:
    [
      # The machine, whole: every program on it is on the stick already.
      machine.system.build.toplevel
      # And what is put together anew for each computer, because it holds that
      # computer's names and hardware: the system itself, its /etc, the first
      # thing the kernel starts (which unlocks the disk), the kernel modules
      # that go with it, and the languages you chose.
      machine.system.build.toplevel.inputDerivation
      machine.system.build.etc.inputDerivation
      machine.system.build.initialRamdisk.inputDerivation
      machine.system.build.modulesClosure.inputDerivation
      machine.i18n.glibcLocales.inputDerivation
      # The programs it offers, gathered in one place (the languages are among
      # them, so this differs too).
      machine.system.path.inputDerivation
      # Two tools those steps use one level further down: the message bus's
      # settings are put together with the first, folders of units with the
      # second.
      pkgs.libxslt.bin
      pkgs.lndir
    ]
    # And every one of those programs by itself. One whose files all give way
    # to another's leaves no trace in the finished machine, and yet the place
    # is not put together without it: Plasma's own screenshot program, which
    # ours stands in front of.
    ++ lib.concatMap (
      program:
      map (part: program.${part}) (
        lib.intersectLists (program.outputs or [ ]) (
          (program.meta.outputsToInstall or [ "out" ]) ++ machine.environment.extraOutputsToInstall
        )
      )
    ) machine.environment.systemPackages;
in
{
  imports = [ (modulesPath + "/installer/cd-dvd/installation-cd-graphical-base.nix") ];

  tlonix.enable = true;
  # NixOS's image calls itself "installer"; this one is Tlonix, tried.
  system.nixos.variant_id = "tlonix";

  # The stick is not a machine to keep current: it has no description of its own.
  tlonix.updates.enable = false;

  # Nothing is swept off the stick: its store is in memory, never two
  # gigabytes free, and what the installer builds from has to stay.
  nix.gc.automatic = false;
  nix.optimise.automatic = false;
  nix.settings.min-free = 0;

  # ── The file ────────────────────────────────────────────────────────────
  image.baseName = lib.mkForce "tlonix-${version}-x86_64";
  isoImage.volumeID = "tlonix-${version}";
  # The menu reads: Tlonix <the NixOS it is built from> (0.3.0-preview: …).
  isoImage.appendToMenuLabel = " (${version}: try it, or install it)";
  # The menu the stick starts with is ours: the night's ground, the emblem
  # and the logo, the choices in gold and grey (art.nix). The same ground
  # stands behind GRUB if it cannot draw the theme. While the system starts
  # the screen is the one an installed machine has (pkgs/start).
  isoImage.grubTheme = "${art}/start-menu";
  isoImage.efiSplashImage = "${art}/start-menu.png";

  # Two more lines in that menu, for a computer the first one does not suit.
  # NixOS's own "Options" stay below them.
  specialisation = {
    # (About 300 MB of the image: its kernel, modules and two first starts.)
    # A computer younger than the Linux NixOS stays with for a year. The
    # installer started from here writes the newest Linux into the machine it
    # installs (NixOS's job reads the file below for that).
    newest-linux.configuration = {
      boot.kernelPackages = pkgs.linuxPackages_latest;
      boot.supportedFilesystems.zfs = lib.mkForce false; # it follows later
      environment.etc."nixos-generate-config.conf".text = ''
        [Defaults]
        Kernel=latest
      '';
      isoImage.appendToMenuLabel = lib.mkForce " (newest Linux, for a computer from this year)";
    };
    # The screen stays as the firmware left it and the processor draws: slow,
    # and there is a picture. Only for trying and installing.
    plain-graphics.configuration = {
      boot.kernelParams = [ "nomodeset" ];
      isoImage.appendToMenuLabel = lib.mkForce " (plain graphics, if the screen stayed black)";
    };
  };

  # The image is laid out as NixOS lays its own out, which is what makes it
  # start from a USB stick: without the part for older computers (BIOS) it
  # would carry no partition table, and firmware looks for one on a stick.
  # So it starts on those computers too, with this menu, which says what
  # is known: installing has only been tried on computers that start with
  # UEFI.
  isoImage.splashImage = "${art}/start-menu-bios.png";
  isoImage.syslinuxTheme = ''
    MENU TITLE Tlonix. This computer starts the old way (BIOS): installing is untried here.
    MENU RESOLUTION 800 600
    MENU CLEAR
    MENU ROWS 6
    MENU CMDLINEROW -4
    MENU TIMEOUTROW -3
    MENU TABMSGROW  -2
    MENU HELPMSGROW -1
    MENU HELPMSGENDROW -1
    MENU MARGIN 0

    #                                FG:AARRGGBB  BG:AARRGGBB   shadow
    MENU COLOR BORDER       30;44      #00000000    #00000000   none
    MENU COLOR SCREEN       37;40      #FF0C1422    #00EEF2F7   none
    MENU COLOR TABMSG       31;40      #800C1422    #00000000   none
    MENU COLOR TIMEOUT      1;37;40    #FF0C1422    #00000000   none
    MENU COLOR TIMEOUT_MSG  37;40      #FF0C1422    #00000000   none
    MENU COLOR CMDMARK      1;36;40    #FF0C1422    #00000000   none
    MENU COLOR CMDLINE      37;40      #FF0C1422    #00000000   none
    MENU COLOR TITLE        1;36;44    #FF0C1422    #00000000   none
    MENU COLOR UNSEL        37;44      #FF0C1422    #00000000   none
    MENU COLOR SEL          7;37;40    #FF0C1422    #FFE8C07A   none
  '';

  # ── The desktop you try ─────────────────────────────────────────────────
  services.displayManager.autoLogin = {
    enable = true;
    user = "nixos";
  };
  users.users.nixos.description = "Tlonix, from the stick";

  # A stick cannot know where it is, and Tlonix asks nobody. The clock shows
  # universal time (no zone is set), and because that names no place, the sky
  # is given one: Greenwich, where universal time is counted from. To see your
  # own sky from the stick, right-click the desktop and give your place in
  # the wallpaper's settings. What the installer writes for the installed
  # machine is your own time zone, and the sky follows that.
  tlonix.sky.location = lib.mkDefault {
    latitude = 51.5;
    longitude = 0.0;
  };

  # Nobody has a password here, so a locked screen would only be in the way.
  # The installer is dark by day too, and so is its title bar, as Virgil's is
  # (distro/modules/tlonix.nix).
  tlonix.desktop.settings.kwinrulesrc = {
    General = {
      count = 2;
      rules = "tlonix-virgil,tlonix-installer";
    };
    tlonix-installer = {
      Description = "The installer: a dark title bar";
      wmclass = "calamares";
      wmclassmatch = 2; # a part of it
      decocolor = "TlonixNight";
      decocolorrule = 2;
    };
  };
  tlonix.desktop.settings.kscreenlockerrc.Daemon = {
    Autolock = false;
    LockOnResume = false;
  };

  # The one icon on the desktop.
  environment.systemPackages = [
    installer
    # The list of languages the installer offers.
    pkgs.glibcLocales
  ];
  systemd.tmpfiles.settings."10-tlonix-desktop" = {
    "/home/nixos/Desktop".d = {
      user = "nixos";
      group = "users";
      mode = "0755";
    };
    "/home/nixos/Desktop/install-tlonix.desktop"."L+".argument =
      "${installer}/share/applications/tlonix-installer.desktop";
  };

  # What the installer needs from the system around it: to be started as the
  # administrator from the desktop, the service through which it changes
  # disks, and every language to choose from.
  security.polkit.enablePkexecWrapper = true;
  programs.partition-manager.enable = true;
  i18n.supportedLocales = [ "all" ];

  # ── Less than NixOS's image does ────────────────────────────────────────
  # NixOS's image waits for logins over the network; nobody needs to reach a
  # desktop that is being tried.
  services.openssh.enable = false;
  # No configuration.nix is written for the stick itself, and no second copy
  # of NixOS's sources is kept as a "channel": the one copy below is used.
  installer.cloneConfig = false;
  system.installer.channel.enable = false;

  # ── What an installed machine is built from ─────────────────────────────
  # The installer writes a flake that names this NixOS and this Tlonix by
  # their hashes (lock.nix). Both are on the stick, and so is Loki's source:
  # Tlonix's own lock names it, and an install with no network cannot fetch it.
  system.extraDependencies = [
    nixpkgs.outPath
    self.outPath
    loki.outPath
  ]
  ++ lib.concatMap builtFrom [
    installed
    installedNewest
  ];
}
