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
  tesseract5,
  kdePackages,
  # As tesseract names them; English is always among them.
  languages ? [ "eng" ],
}:

let
  inherit (kdePackages) spectacle;
  mute = tesseract5.override { enableLanguages = [ ]; };
  reads = tesseract5.override { enableLanguages = languages; };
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
