# The Tlonix installer: Calamares, as NixOS sets it up, adapted.
#
#   settings      what is asked, in which order, in which colours: the files
#                 in this folder, over NixOS's own (calamares-nixos-extensions)
#   the job       NixOS's own job that writes configuration.nix and installs,
#                 with the-machine-is-a-flake.patch applied
#   flake.nix     the project's template, as `nix flake init -t` gives it
#   flake.lock    the NixOS and the Tlonix the image was built from
#
# Built by: nix build .#installer   (x86_64-linux)
{
  lib,
  stdenv,
  calamares,
  calamares-nixos-extensions,
  glibcLocales,
  writeText,
  runtimeShell,
  python3,
  # For its lrelease, which packs the translations of our own page; and lsblk.
  qt6,
  util-linux,
  # distro/template/flake.nix
  template,
  # distro/template/home/settings.json
  keptSettings,
  # The lock written beside it, as an attribute set (lock.nix).
  lock,
  # The emblem, the project's own drawing, and the pictures drawn from it
  # and from the logo (../art.nix).
  emblem,
  art,
}:

let
  words = (import ../../pkgs/desktop/shared/words.nix { inherit lib; }).tool;

  settings = stdenv.mkDerivation {
    pname = "tlonix-installer-settings";
    version = "0.3.0";

    src = ./.;
    upstream = calamares-nixos-extensions.src;
    lockFile = writeText "flake.lock" (builtins.toJSON lock);
    inherit template keptSettings emblem;

    nativeBuildInputs = [ qt6.qttools ];
    dontWrapQtApps = true;
    dontConfigure = true;
    dontBuild = true;

    installPhase = ''
      runHook preInstall
      mkdir -p $out/etc/calamares $out/lib/calamares $out/share/calamares/branding $out/share/tlonix-installer

      # The flake the installed machine starts from.
      install -m644 $template $out/share/tlonix-installer/flake.nix
      install -m644 $lockFile $out/share/tlonix-installer/flake.lock
      install -Dm644 $keptSettings $out/share/tlonix-installer/home/settings.json

      # NixOS's job, with our one change.
      cp -r $upstream/modules $out/lib/calamares/
      chmod -R u+w $out/lib/calamares
      patch -d $out/lib/calamares/modules/nixos -p1 < the-machine-is-a-flake.patch
      substituteInPlace $out/lib/calamares/modules/nixos/main.py \
        --replace-fail "@tlonix@" "$out/share/tlonix-installer" \
        --replace-fail '_("Installing NixOS.")' '_("Installing Tlonix.")' \
        --replace-fail '_("Installing NixOS")' '_("Installing Tlonix")'

      # NixOS's page settings, without the two pages Tlonix does not show,
      # then ours over them.
      cp -r $upstream/config/modules $out/etc/calamares/
      chmod -R u+w $out/etc/calamares
      rm $out/etc/calamares/modules/packagechooser.conf $out/etc/calamares/modules/unfree.conf
      cp modules/*.conf $out/etc/calamares/modules/
      cp settings.conf $out/etc/calamares/settings.conf
      substituteInPlace $out/etc/calamares/settings.conf --replace-fail @out@ $out
      substituteInPlace $out/etc/calamares/modules/locale.conf --replace-fail @glibcLocales@ ${glibcLocales}

      # The same, for a computer with a disk locked by BitLocker: the page
      # before the disk page says so.
      mkdir -p $out/share/tlonix-installer/locked/calamares/modules
      sed 's/^qmlFilename: BeforeTheDisk$/qmlFilename: BeforeTheDiskLocked/' modules/disk.conf \
        > $out/share/tlonix-installer/locked/calamares/modules/disk.conf
      grep -q BeforeTheDiskLocked $out/share/tlonix-installer/locked/calamares/modules/disk.conf

      # The look: the emblem beside the list of steps and turning while the
      # disk is written; the emblem over the logo on the first page.
      cp -r branding/tlonix $out/share/calamares/branding/
      ( cd $out/share/calamares/branding/tlonix/lang && lrelease *.ts && rm *.ts )
      install -m644 $emblem $out/share/calamares/branding/tlonix/emblem.svg
      install -m644 ${art}/emblem.png ${art}/wordmark.png $out/share/calamares/branding/tlonix/
      install -m644 ${art}/lockup.png $out/share/calamares/branding/tlonix/welcome.png

      # The icon on the desktop: the emblem on a disc of the night's ground,
      # so that it reads over a bright sky as well as a dark one.
      {
        echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        echo '<circle cx="50" cy="50" r="50" fill="#0b0d12"/>'
        echo '<g transform="translate(10 10) scale(0.8)" fill="#ece8df">'
        grep -o '<path[^>]*>' $emblem
        echo '</g></svg>'
      } > $out/share/tlonix-installer/icon.svg
      grep -q '<path' $out/share/tlonix-installer/icon.svg
      runHook postInstall
    '';

    meta = {
      description = "What the Tlonix installer asks and writes: Calamares settings over NixOS's own";
      platforms = lib.platforms.linux;
    };
  };

  # Calamares itself is the one NixOS builds, as it is; this is the program
  # that starts it with the settings above. It is started as the
  # administrator, through polkit, which is told below that it may show a
  # window (the same arrangement Calamares makes for itself).
  action = "io.github.bitbaum.tlonix.installer.run";
in
stdenv.mkDerivation {
  pname = "tlonix-installer";
  inherit (settings) version;
  nativeBuildInputs = [ python3 ];

  dontUnpack = true;
  dontConfigure = true;
  dontBuild = true;

  installPhase = ''
    runHook preInstall
    mkdir -p $out/bin $out/share/applications $out/share/polkit-1/actions $out/share/icons/hicolor/scalable/apps

    cat > $out/bin/tlonix-installer <<EOF
    #!${runtimeShell}
    export XDG_DATA_DIRS="${settings}/share\''${XDG_DATA_DIRS:+:\$XDG_DATA_DIRS}"
    export XDG_CONFIG_DIRS="${settings}/etc\''${XDG_CONFIG_DIRS:+:\$XDG_CONFIG_DIRS}"
    # A Windows locked with BitLocker cannot be made smaller: say so in time.
    if [[ "\$(${lib.getBin util-linux}/bin/lsblk --noheadings --output FSTYPE 2>/dev/null)" == *BitLocker* ]]; then
      export XDG_CONFIG_DIRS="${settings}/share/tlonix-installer/locked:\$XDG_CONFIG_DIRS"
    fi
    exec ${calamares}/bin/calamares --xdg-config "\$@"
    EOF
    chmod +x $out/bin/tlonix-installer

    install -m644 ${settings}/share/tlonix-installer/icon.svg $out/share/icons/hicolor/scalable/apps/tlonix-installer.svg

    cat > $out/share/applications/tlonix-installer.desktop <<EOF
    [Desktop Entry]
    Type=Application
    Version=1.0
    Name=Install Tlonix
    GenericName=Installer
    Comment=Put Tlonix on this computer's disk
    Exec=pkexec $out/bin/tlonix-installer
    Icon=$out/share/icons/hicolor/scalable/apps/tlonix-installer.svg
    Terminal=false
    StartupNotify=true
    Categories=Qt;System;
    Keywords=install;installer;disk;
    EOF
    python3 ${words}/words.py entries $out/share/applications/tlonix-installer.desktop

    cat > $out/share/polkit-1/actions/${action}.policy <<EOF
    <?xml version="1.0" encoding="UTF-8"?>
    <!DOCTYPE policyconfig PUBLIC
    "-//freedesktop//DTD PolicyKit Policy Configuration 1.0//EN"
    "http://www.freedesktop.org/standards/PolicyKit/1/policyconfig.dtd">
    <policyconfig>
     <vendor>Tlonix</vendor>
     <vendor_url>https://github.com/bitbaum/tlonix</vendor_url>
     <action id="${action}">
        <description>Install Tlonix</description>
        <message>The installer changes this computer's disks, so it runs as the administrator</message>
        <icon_name>drive-harddisk</icon_name>
        <defaults>
         <allow_any>no</allow_any>
         <allow_inactive>no</allow_inactive>
         <allow_active>auth_admin</allow_active>
        </defaults>
        <annotate key="org.freedesktop.policykit.exec.path">$out/bin/tlonix-installer</annotate>
        <annotate key="org.freedesktop.policykit.exec.allow_gui">true</annotate>
     </action>
    </policyconfig>
    EOF
    runHook postInstall
  '';

  passthru = {
    inherit settings calamares;
  };

  meta = {
    description = "The Tlonix installer: Calamares with Tlonix's pages, colours and flake";
    mainProgram = "tlonix-installer";
    platforms = lib.platforms.linux;
  };
}
