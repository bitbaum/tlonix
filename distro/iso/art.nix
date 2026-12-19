# The pictures the image and its installer show, drawn when they are built
# from two things: the emblem (the project's own drawing) and the name as a
# logo, TLÖNIX, set in Cormorant SC as on the website. The ö is in the logo
# only; everywhere the name is written as text, it is Tlonix.
#
#   emblem.png       the emblem, pale, for dark ground
#   wordmark.png     TLÖNIX, pale
#   lockup.png       the emblem over the wordmark: the installer's first page,
#                    and the black screen while the system starts
#   start-menu.png   the day's ground, behind the menu the stick starts with
#                    (GRUB writes that menu in dark letters), and the same
#                    for the menu older computers show (start-menu-bios.png)
{
  runCommand,
  librsvg,
  imagemagick,
  cormorant,
}:

runCommand "tlonix-image-art"
  {
    nativeBuildInputs = [
      librsvg
      imagemagick
    ];
    emblem = ../pkgs/sky/package/contents/art/emblem.svg;
    font = "${cormorant}/share/fonts/opentype/CormorantSC-Regular.otf";
    ink = "#ece8df";
  }
  ''
    mkdir -p $out
    rsvg-convert -w 256 -h 256 $emblem -o $out/emblem.png
    # Wide letterspacing, as the website sets it.
    magick -background none -fill "$ink" -font $font -pointsize 96 -kerning 34 label:'TLÖNIX' -trim +repage $out/wordmark.png
    magick -background none \( $out/emblem.png -resize 220x220 \) \( -size 1x44 xc:none \) \( $out/wordmark.png -resize 300x \) \
      -gravity center -append -bordercolor none -border 24 $out/lockup.png
    magick -size 1920x1080 xc:'#eef2f7' $out/start-menu.png
    magick -size 800x600 xc:'#eef2f7' $out/start-menu-bios.png
    # The logo was drawn, with its dots: eight marks, not six (T L O ¨ ¨ N I X).
    test "$(magick $out/wordmark.png -alpha extract -threshold 50% -define connected-components:verbose=true -connected-components 8 null: | grep -c 'srgb(255,255,255)')" = 8
  ''
