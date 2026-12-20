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
#   share/sddm/themes/com.tlonix.login
#       the login screen: Breeze's own login (the list of people, the
#       password, the session, the keyboard), copied when this is built, in
#       front of the sky instead of a picture.
{
  lib,
  runCommand,
  librsvg,
  imagemagick,
  cormorant,
  kdePackages,
  sky,
  # null: the place comes from the time zone, read when the login is shown.
  # Or { latitude; longitude; }.
  location ? null,
}:

runCommand "tlonix-desktop-${sky.version}"
  {
    nativeBuildInputs = [
      librsvg
      imagemagick
    ];
    emblem = ../sky/package/contents/art/emblem.svg;
    font = "${cormorant}/share/fonts/opentype/CormorantSC-Regular.otf";
    ink = "#ece8df";
    breeze = "${kdePackages.plasma-desktop}/share/sddm/themes/breeze";
    skyContents = "${sky}/share/plasma/wallpapers/${sky.pluginId}/contents";
    passthru = {
      lookAndFeelId = "com.tlonix.desktop";
      loginTheme = "com.tlonix.login";
    };
    meta = {
      description = "The desktop Tlonix starts with: its panel, its login, what is shown while it starts";
      homepage = sky.meta.homepage;
      platforms = lib.platforms.linux;
    };
  }
  ''
    laf=$out/share/plasma/look-and-feel/com.tlonix.desktop
    mkdir -p $laf
    cp -r ${./look-and-feel}/. $laf/
    chmod -R u+w $laf
    mkdir -p $laf/contents/splash/images
    rsvg-convert -w 512 -h 512 $emblem -o $laf/contents/splash/images/emblem.png
    # The name as a logo: TLÖNIX, widely spaced, as the website sets it.
    magick -background none -fill "$ink" -font $font -pointsize 96 -kerning 34 label:'TLÖNIX' -trim +repage \
      $laf/contents/splash/images/wordmark.png

    login=$out/share/sddm/themes/com.tlonix.login
    mkdir -p $login
    cp -rL $breeze/. $login/
    chmod -R u+w $login
    rm -f $login/Background.qml $login/metadata.desktop $login/preview.png
    cp ${./login/metadata.desktop} $login/metadata.desktop
    substitute ${./login/Background.qml} $login/Background.qml \
      --subst-var-by given ${if location == null then "false" else "true"} \
      --subst-var-by latitude ${if location == null then "0" else toString location.latitude} \
      --subst-var-by longitude ${if location == null then "0" else toString location.longitude}
    mkdir $login/sky
    ln -s $skyContents $login/sky/contents
    # Breeze's settings, minus the picture and the logo it does not show.
    grep -v -e '^background=' -e '^logo=' $breeze/theme.conf > $login/theme.conf
    test -s $login/Main.qml
    grep -q 'Background {' $login/Main.qml
  ''
