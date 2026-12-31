# A maker's Electron .deb as a NixOS package: unpacked, its programs pointed at
# nixpkgs' libraries, and started with those Electron looks for by itself.
{
  lib,
  stdenv,
  fetchurl,
  dpkg,
  autoPatchelfHook,
  makeWrapper,
  wrapGAppsHook3,
  alsa-lib,
  at-spi2-atk,
  at-spi2-core,
  cairo,
  cups,
  dbus,
  expat,
  glib,
  gtk3,
  libcap_ng,
  libdrm,
  libgbm,
  libGL,
  libnotify,
  libseccomp,
  libsecret,
  libuuid,
  libva,
  libx11,
  libxcb,
  libxcomposite,
  libxcursor,
  libxdamage,
  libxext,
  libxfixes,
  libxi,
  libxkbcommon,
  libxkbfile,
  libxrandr,
  libxrender,
  libxscrnsaver,
  libxshmfence,
  libxtst,
  mesa,
  nspr,
  nss,
  pango,
  pipewire,
  systemdLibs,
  xdg-utils,
}:

{
  pname, # and the name of its program
  version,
  url,
  sha256, # from the maker's signed list (newest.sh)
  appDir, # the app's folder in the .deb
  desktopFile, # its menu entry, in usr/share/applications
  tools ? [ ], # programs it starts by their name
  meta,
}:

stdenv.mkDerivation {
  inherit pname version;
  src = fetchurl { inherit url sha256; };

  nativeBuildInputs = [
    dpkg
    autoPatchelfHook
    makeWrapper
    wrapGAppsHook3
  ];
  dontWrapGApps = true; # once, below

  buildInputs = [
    alsa-lib
    at-spi2-atk
    at-spi2-core
    cairo
    cups
    dbus
    expat
    glib
    gtk3
    libcap_ng
    libdrm
    libgbm
    libnotify
    libseccomp
    libsecret
    libuuid
    libx11
    libxcb
    libxcomposite
    libxcursor
    libxdamage
    libxext
    libxfixes
    libxi
    libxkbcommon
    libxkbfile
    libxrandr
    libxrender
    libxscrnsaver
    libxshmfence
    libxtst
    mesa
    nspr
    nss
    pango
    pipewire
    stdenv.cc.cc.lib
    systemdLibs
  ];

  unpackPhase = "dpkg-deb --fsys-tarfile $src | tar -x --no-same-owner --no-same-permissions";

  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib $out/bin $out/share/applications
    cp -r ${lib.escapeShellArg appDir} $out/lib/${pname}
    cp -r usr/share/icons $out/share/
    cp usr/share/applications/${desktopFile} $out/share/applications/
    # The kinds of files and addresses it opens (claude://).
    if [ -d $out/lib/${pname}/resources/linux-mime ]; then
      mkdir -p $out/share/mime/packages
      cp $out/lib/${pname}/resources/linux-mime/*.xml $out/share/mime/packages/
    fi
    runHook postInstall
  '';

  # Its sandbox is the one Chromium makes from user namespaces: the other kind
  # needs a program that is root's, and there is none in the store.
  #
  # makeShellWrapper by its full name: wrapGAppsHook3 brings the kind that is
  # no shell, and that one handed the app "NIXOS_OZONE_WL" as a text.
  postFixup = ''
    makeShellWrapper $out/lib/${pname}/${pname} $out/bin/${pname} \
      "''${gappsWrapperArgs[@]}" \
      --prefix LD_LIBRARY_PATH : ${
        lib.makeLibraryPath [
          libGL
          libnotify
          libsecret
          libva
          pipewire
          systemdLibs
        ]
      } \
      --prefix PATH : ${lib.makeBinPath (tools ++ [ xdg-utils ])} \
      --add-flags "\''${NIXOS_OZONE_WL:+\''${WAYLAND_DISPLAY:+--ozone-platform-hint=auto --enable-features=WaylandWindowDecorations --enable-wayland-ime=true}}"
  '';

  # The menu entry starts the program that is here, and that one is a script.
  doInstallCheck = true;
  installCheckPhase = ''
    grep -qE '^Exec="?${pname}"?( |$)' $out/share/applications/${desktopFile}
    bash -n $out/bin/${pname}
  '';

  meta = {
    license = lib.licenses.unfree;
    sourceProvenance = [ lib.sourceTypes.binaryNativeCode ];
    platforms = [ "x86_64-linux" ];
    mainProgram = pname;
  }
  // meta;
}
