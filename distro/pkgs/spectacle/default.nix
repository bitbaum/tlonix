# Plasma's own screenshot program, with two things put right:
#
#   - "Extract Text" reads the text in a picture. The program is built with
#     the reader (tesseract) and without a single language to read, so the
#     button is not even shown.
#   - its second key, Meta+Shift+S, is Tlonix's key for the settings. Taken
#     out here, where the key comes from: a line in /etc/xdg is never read.
#
# Nothing is compiled: a copy, in which the path of the reader is that of one
# with languages. (A path of the same length, which nixpkgs does the same way
# in tesseract's own wrapper. Not a variable set around the program: KWin
# lets a program take pictures by the path its menu entry starts, so the
# program itself has to live here.)
{
  lib,
  runCommandLocal,
  fetchurl,
  tesseract5,
  kdePackages,
}:

let
  inherit (kdePackages) spectacle;
  mute = tesseract5.override { enableLanguages = [ ]; };
  # The same six languages on every computer, and not only the one it speaks:
  # the program is then the same everywhere, and an installation without the
  # internet finds it finished on the stick. These are tesseract's quick
  # models, which Debian ships too: all six weigh half of what nixpkgs' one
  # file for English does.
  reads = tesseract5.override {
    tessdata =
      lib.mapAttrsToList
        (
          language: hash:
          fetchurl {
            name = "${language}.traineddata";
            # Two places for the same file: with one, an hour of trouble there
            # stops a whole update.
            urls = [
              "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/${language}.traineddata"
              "https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_fast@4.1.0/${language}.traineddata"
            ];
            inherit hash;
          }
        )
        {
          eng = "sha256-fUMivSp3SXJIeWg/w5EstULxmQbIO8waUhMlVkJxcLI=";
          deu = "sha256-GdIZu7ZnLIadIKljbGgWqB65pxeWy5Pr4MsVMOLNsi0=";
          fra = "sha256-ztA3Vi6MgMExIt7OKN1HfTma+AkRooeRpmpjrB40Rco=";
          ita = "sha256-uPieHnhRGNrE1RrgQsAppk7bXD7kLvcwJ6bUEnSNiCc=";
          por = "sha256-xJMrk3IHqVFLdRTVGLkxqZk4wCoopaWlU/hZntWLfes=";
          spa = "sha256-by4E0Cd0oY8BvtRLERHyzX87p6ydxDc80/iYpA6mtGQ=";
        };
  };
in
runCommandLocal spectacle.name
  {
    # Before Plasma's own, after Tlonix's plain names.
    meta = spectacle.meta // {
      priority = 4;
    };
  }
  ''
    cp -r ${spectacle} $out
    chmod -R u+w $out
    [ ''${#out} = $(printf %s ${spectacle} | wc -c) ] && [ $(printf %s ${mute} | wc -c) = $(printf %s ${reads} | wc -c) ]
    find $out -type f -exec sed -i 's|${baseNameOf spectacle}|'"$(basename $out)"'|g; s|${baseNameOf mute}|${baseNameOf reads}|g' {} +
    if grep -rqF -e ${spectacle} -e ${mute} $out; then echo "still points at the old one"; exit 1; fi
    grep -qF ${reads} $out/bin/.spectacle-wrapped
    sed -i 's|^X-KDE-Shortcuts=Print,Meta+Shift+S$|X-KDE-Shortcuts=Print|' $out/share/applications/org.kde.spectacle.desktop
    grep -qx 'X-KDE-Shortcuts=Print' $out/share/applications/org.kde.spectacle.desktop
  ''
