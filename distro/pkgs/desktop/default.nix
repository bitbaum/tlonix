# The desktop Tlonix starts with, as two packages of Plasma's own kinds, each
# in a folder with our name on it (never inside a folder of KDE's: see the
# check `own-folders`):
#
#   share/plasma/look-and-feel/com.tlonix.desktop
#       what Plasma calls a Global Theme: the panel a new person gets, the
#       sky as their wallpaper, and what is shown while the desktop starts.
#       It is made the default in /etc/xdg/kdeglobals by the module; a person
#       who chooses another Global Theme in System Settings has chosen.
#
#   share/plasma/shells/com.tlonix.shell
#       what Plasma calls a shell: Plasma's own desktop shell, copied when
#       this is built, with Tlonix's locked screen in it. Plasma 6 takes the
#       locked screen from the shell and from nowhere else, and nothing of
#       ours may be put into Plasma's folder (see `own-folders`), so the
#       shell has to be ours. The module names it in plasmashellrc.
#
#       With it goes a script Plasma runs once per person (./updates): it puts
#       the two widgets below where Plasma's own were.
#
#   share/plasma/plasmoids/com.tlonix.launcher
#   share/plasma/plasmoids/com.tlonix.notices
#   share/plasma/plasmoids/com.tlonix.playing
#   share/plasma/plasmoids/com.tlonix.clock
#       the programs behind the emblem, and what programs tell the person.
#
#   share/plasma/desktoptheme/com.tlonix.glass
#       what Plasma calls a style: the surface of the panel and of everything
#       that opens from it.
#
#   lib/tlonix-osd
#       what is shown when a key changed the volume or the light. Plasma looks
#       its own up by a module's name; the module puts this folder first, for
#       plasmashell alone.
#
#   share/sddm/themes/com.tlonix.login
#       the login screen, drawn here: the sky, the hour, who is logging in
#       and their password; the desktop, the keyboard, restart and shut down
#       at the lower right. It shares its pieces (./shared) with the locked
#       screen, so the two are one shape.
#
# All of it speaks the person's language: ./shared/words.json has every sentence
# in German, Spanish, French and Brazilian Portuguese, and words.py puts into
# each folder the ones it says. A sentence that is missing there stops the build.
{
  lib,
  runCommand,
  librsvg,
  imagemagick,
  cormorant,
  kdePackages,
  python3,
  sky,
  look,
  # null: the place comes from the time zone, read when the login is shown.
  # Or { latitude; longitude; }.
  location ? null,
  # Whether the clock asks for the weather before anyone chose.
  defaultWeather ? true,
}:

runCommand "tlonix-desktop-${sky.version}"
  {
    nativeBuildInputs = [
      librsvg
      imagemagick
      python3
    ];
    emblem = ../sky/package/contents/art/emblem.svg;
    font = "${cormorant}/share/fonts/opentype/CormorantSC-Regular.otf";
    ink = "#ededf0";
    stockShell = "${kdePackages.plasma-desktop}/share/plasma/shells/org.kde.plasma.desktop";
    skyContents = "${sky}/share/plasma/wallpapers/${sky.pluginId}/contents";
    passthru = {
      lookAndFeelId = "com.tlonix.desktop";
      shellId = "com.tlonix.shell";
      rescueId = "com.tlonix.rescue";
      loginTheme = "com.tlonix.login";
      iconTheme = "tlonix";
      style = "com.tlonix.glass";
      osd = "lib/tlonix-osd";
    };
    meta = {
      description = "The desktop Tlonix starts with: its panel, its icons, its login, what is shown while it starts";
      homepage = sky.meta.homepage;
      platforms = lib.platforms.linux;
    };
  }
  ''
    words() { python3 ${(import ./shared/words.nix { inherit lib; }).tool}/words.py "$@"; }

    laf=$out/share/plasma/look-and-feel/com.tlonix.desktop
    mkdir -p $laf
    cp -r ${./look-and-feel}/. $laf/
    chmod -R u+w $laf
    # The first desktop is laid out the same whichever shell asks for it.
    cp $laf/contents/layouts/com.tlonix.shell-layout.js $laf/contents/layouts/org.kde.plasma.desktop-layout.js
    words entries $laf/metadata.json
    mkdir -p $laf/contents/splash/images
    rsvg-convert -w 512 -h 512 $emblem -o $laf/contents/splash/images/emblem.png

    # The shell: Plasma's, file for file (links followed: Plasma refuses a
    # shell whose files lead out of its folder), under our name, with our
    # locked screen in place of its own.
    shell=$out/share/plasma/shells/com.tlonix.shell
    mkdir -p $shell
    cp -rL $stockShell/. $shell/
    chmod -R u+w $shell
    sed -i 's/"Id": "org.kde.plasma.desktop"/"Id": "com.tlonix.shell"/' $shell/metadata.json
    grep -q '"Id": "com.tlonix.shell"' $shell/metadata.json
    grep -q '"X-Plasma-APIVersion": "2"' $shell/metadata.json
    test -s $shell/contents/lockscreen/LockScreen.qml
    test -s $shell/contents/lockscreen/config.xml
    cp ${./lockscreen}/*.qml $shell/contents/lockscreen/
    cp ${./lockscreen/config.xml} $shell/contents/lockscreen/config.xml
    cp ${./shared}/*.qml $shell/contents/lockscreen/
    words qml $shell/contents/lockscreen
    cp ${./updates}/*.js $shell/contents/updates/
    grep -q 'Face {' $shell/contents/lockscreen/LockScreen.qml
    test -z "$(find $shell -type l)"

    # A plain shell for the day ours does not start (the module starts it
    # then): Plasma's, untouched, under a name of its own, so that it never
    # reads the panels of ours, which may be what fell.
    rescue=$out/share/plasma/shells/com.tlonix.rescue
    mkdir -p $rescue
    cp -rL $stockShell/. $rescue/
    chmod -R u+w $rescue
    sed -i 's/"Id": "org.kde.plasma.desktop"/"Id": "com.tlonix.rescue"/' $rescue/metadata.json
    grep -q '"Id": "com.tlonix.rescue"' $rescue/metadata.json
    test -z "$(find $rescue -type l)"
    ! grep -q 'addWidget("com\.tlonix' $laf/contents/layouts/com.tlonix.rescue-layout.js

    # The launcher, the notices and what plays, each with the pieces they share with the
    # locked screen beside them (Plasma lets a widget read only its own folder).
    mkdir -p $out/share/plasma/plasmoids
    cp -r ${./plasmoids}/. $out/share/plasma/plasmoids/
    chmod -R u+w $out/share/plasma/plasmoids
    for widget in launcher notices playing; do
      for piece in Brand Moon Quiet; do
        cp ${./shared}/$piece.qml $out/share/plasma/plasmoids/com.tlonix.$widget/contents/ui/$piece.qml
      done
    done
    for piece in Helpers Unread; do cp ${./shared}/$piece.qml $out/share/plasma/plasmoids/com.tlonix.notices/contents/ui/$piece.qml; done
    # What Virgil can get by name, for the launcher (shop.js).
    python3 ${./plasmoids/make-shop.py} ${../../../guide/apps.json} $out/share/plasma/plasmoids/com.tlonix.launcher/contents/ui/shop.js
    rm $out/share/plasma/plasmoids/make-shop.py
    for widget in launcher notices playing; do
      words qml $out/share/plasma/plasmoids/com.tlonix.$widget/contents/ui
      words entries $out/share/plasma/plasmoids/com.tlonix.$widget/metadata.json
    done

    clock=$out/share/plasma/plasmoids/com.tlonix.clock/contents
    for piece in Brand Helpers Unread; do cp ${./shared}/$piece.qml $clock/ui/$piece.qml; done
    words qml $clock/ui
    words qml $clock/ui/shared
    words entries $clock/../metadata.json
    cp $skyContents/ui/zones.js $clock/ui/zones.js
    substituteInPlace $clock/config/main.xml --subst-var-by weather ${lib.boolToString defaultWeather}
    substituteInPlace $clock/ui/shared/Shared.qml \
      --subst-var-by given ${lib.boolToString (location != null)} \
      --subst-var-by latitude ${if location == null then "0" else toString location.latitude} \
      --subst-var-by longitude ${if location == null then "0" else toString location.longitude}

    # The on-screen displays.
    osd=$out/lib/tlonix-osd/org/kde/plasma/workspace/osd
    mkdir -p $osd
    cp ${./osd}/* $osd/
    for piece in Brand Moon Level; do cp ${./shared}/$piece.qml $osd/$piece.qml; done
    words qml $osd

    # The style: its surfaces are made from Brand.qml, its colours are Tlonix Night's.
    style=$out/share/plasma/desktoptheme/com.tlonix.glass
    mkdir -p $style
    cp ${./theme/metadata.json} $style/metadata.json
    chmod u+w $style/metadata.json
    words entries $style/metadata.json
    cp ${./theme/plasmarc} $style/plasmarc
    cp ${look}/share/color-schemes/TlonixNight.colors $style/colors
    python3 ${./theme/make-theme.py} ${./shared/Brand.qml} $style
    test -s $style/dialogs/background.svg
    grep -qx 'name=com.tlonix.glass' $laf/contents/defaults # what a new person's Plasma takes the style from

    # The name as a logo: TLÖNIX, widely spaced, as the website sets it.
    magick -background none -fill "$ink" -font $font -pointsize 96 -kerning 34 label:'TLÖNIX' -trim +repage \
      $laf/contents/splash/images/wordmark.png

    # Tlonix icon theme (own folder, inheriting breeze-dark and breeze):
    # slate/moon-gold folders, the Tlonix emblem for the launcher, and Virgil's orb.
    icons=$out/share/icons/tlonix
    mkdir -p $icons/places/scalable $icons/apps/scalable $out/share/icons/hicolor/scalable/apps
    cp ${./icons/index.theme} $icons/index.theme
    cp ${./icons/places/scalable/folder.svg} $icons/places/scalable/folder.svg
    cp ${./icons/places/scalable/user-desktop.svg} $icons/places/scalable/user-desktop.svg
    for alias in inode-directory folder-home folder-documents folder-downloads folder-music folder-pictures folder-videos folder-desktop system-file-manager org.kde.dolphin; do
      ln -s folder.svg $icons/places/scalable/$alias.svg
    done
    python3 ${./icons/make-icons.py} $icons/apps/scalable
    cp $icons/apps/scalable/tlonix-get.svg $out/share/icons/hicolor/scalable/apps/tlonix-get.svg
    cp ${./icons/apps/scalable/tlonix-virgil.svg} $icons/apps/scalable/tlonix-virgil.svg
    cp ${./icons/apps/scalable/tlonix-virgil.svg} $out/share/icons/hicolor/scalable/apps/tlonix-virgil.svg
    cp ${./icons/apps/scalable/tlonix-music.svg} $icons/apps/scalable/tlonix-music.svg
    cp ${./icons/apps/scalable/tlonix-music.svg} $out/share/icons/hicolor/scalable/apps/tlonix-music.svg
    {
      echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
      echo '<circle cx="50" cy="50" r="48" fill="#0b0b0e" stroke="#e8c07a" stroke-opacity="0.45" stroke-width="2.2"/>'
      echo '<g transform="translate(12 12) scale(0.76)" fill="#ededf0">'
      grep -o '<path[^>]*>' $emblem
      echo '</g></svg>'
    } > $icons/apps/scalable/tlonix-emblem.svg
    grep -q '<path' $icons/apps/scalable/tlonix-emblem.svg
    cp $icons/apps/scalable/tlonix-emblem.svg $out/share/icons/hicolor/scalable/apps/tlonix-emblem.svg

    login=$out/share/sddm/themes/com.tlonix.login
    mkdir -p $login
    # (A single file from here arrives under a name with a hash before it.)
    cp ${./login/metadata.desktop} $login/metadata.desktop
    chmod u+w $login/metadata.desktop
    words entries $login/metadata.desktop
    cp ${./login/Main.qml} $login/Main.qml
    cp ${./shared}/*.qml $login/
    words qml $login
    substitute ${./login/Background.qml} $login/Background.qml \
      --subst-var-by given ${if location == null then "false" else "true"} \
      --subst-var-by latitude ${if location == null then "0" else toString location.latitude} \
      --subst-var-by longitude ${if location == null then "0" else toString location.longitude}
    mkdir $login/sky
    ln -s $skyContents $login/sky/contents
    test -s $login/Main.qml
    grep -q 'Background {' $login/Main.qml
    for piece in Brand Face Field; do
      test -s $login/$piece.qml
      test -s $shell/contents/lockscreen/$piece.qml
    done
    # None kept that name with the hash: QML would not find it, and the whole widget stays away.
    astray=$(find $out -mindepth 1 -regextype posix-extended -regex '.*/[0-9a-z]{32}-[^/]*')
    test -z "$astray" || { echo "under a wrong name: $astray"; exit 1; }
  ''
