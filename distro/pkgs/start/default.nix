# The screen while a computer starts (and stops), the same from the stick and
# on an installed machine: the night's ground, the emblem over the name, and
# under them a small turning ring, or the question for the disk's passphrase.
#
#   share/plymouth/themes/tlonix    a theme for Plymouth's "two-step": its own
#                                   spinner's pictures, the ring in gold
#   share/tlonix/lockup.png         the emblem over the name; the image and its
#   share/tlonix/emblem.png         installer show these too (iso/art.nix)
#   share/tlonix/wordmark.png
{
  runCommand,
  librsvg,
  imagemagick,
  cormorant,
  plymouth,
}:

runCommand "tlonix-start"
  {
    nativeBuildInputs = [
      librsvg
      imagemagick
    ];
    emblem = ../sky/package/contents/art/emblem.svg;
    font = "${cormorant}/share/fonts/opentype/CormorantSC-Regular.otf";
    ink = "#ece8df";
    spinner = "${plymouth}/share/plymouth/themes/spinner";
  }
  ''
    art=$out/share/tlonix
    theme=$out/share/plymouth/themes/tlonix
    mkdir -p $art $theme
    rsvg-convert -w 256 -h 256 $emblem -o $art/emblem.png
    # Wide letterspacing, as the website sets it.
    magick -background none -fill "$ink" -font $font -pointsize 96 -kerning 34 label:'TLÖNIX' -trim +repage $art/wordmark.png
    magick -background none \( $art/emblem.png -resize 220x220 \) \( -size 1x44 xc:none \) \( $art/wordmark.png -resize 300x \) \
      -gravity center -append -bordercolor none -border 24 +repage $art/lockup.png
    # The logo was drawn, with its dots: eight marks, not six (T L O ¨ ¨ N I X).
    test "$(magick $art/wordmark.png -alpha extract -threshold 50% -define connected-components:verbose=true -connected-components 8 null: | grep -c 'srgb(255,255,255)')" = 8

    # (Pictures by their own name here: NixOS moves the folder into what
    # starts the computer and corrects ImageDir, and follows no links.)
    cp $art/lockup.png $theme/watermark.png
    cp $spinner/{bullet,keymap-render}.png $theme/
    magick $spinner/keyboard.png -fill '#7c7c88' -colorize 100 PNG32:$theme/keyboard.png
    magick $spinner/capslock.png -fill '#e8c07a' -colorize 100 PNG32:$theme/capslock.png
    # The place for the passphrase, in two pieces that touch: a small lock,
    # and the line. (The spinner's own is edged in blue.)
    glass="-fill #12151e -stroke #8a744e -strokewidth 1"
    magick -size 35x34 xc:none $glass -draw 'roundrectangle 0.5,0.5 50,33.5 6,6' \
      -stroke '#e8c07a' -strokewidth 1.6 -fill none -draw 'path "M 14.5,16 V 13 A 3.5,3.5 0 0 1 21.5,13 V 16"' \
      -stroke none -fill '#e8c07a' -draw 'roundrectangle 12,16 24,24 1.5,1.5' PNG32:$theme/lock.png
    magick -size 305x34 xc:none $glass -draw 'roundrectangle -20,0.5 304.5,33.5 6,6' PNG32:$theme/entry.png
    for frame in $spinner/throbber-*.png $spinner/animation-*.png; do
      magick $frame -fill '#e8c07a' -colorize 100 PNG32:$theme/$(basename $frame)
    done
    # The two never meet, from 600 lines up: the emblem and the name stand at
    # two fifths of the height that is left over, the ring or the passphrase
    # at four fifths.
    cat > $theme/tlonix.plymouth <<THEME
    [Plymouth Theme]
    Name=Tlonix
    Description=The emblem and the name on the night's ground
    ModuleName=two-step

    [two-step]
    Font=Inter 12
    TitleFont=Inter 24
    ImageDir=$theme
    WatermarkHorizontalAlignment=.5
    WatermarkVerticalAlignment=.4
    HorizontalAlignment=.5
    VerticalAlignment=.8
    DialogHorizontalAlignment=.5
    DialogVerticalAlignment=.8
    TitleHorizontalAlignment=.5
    TitleVerticalAlignment=.8
    Transition=none
    TransitionDuration=0.0
    BackgroundStartColor=0x0b0d12
    BackgroundEndColor=0x0b0d12
    ProgressBarBackgroundColor=0x2a3140
    ProgressBarForegroundColor=0xe8c07a
    MessageBelowAnimation=true

    [boot-up]
    UseEndAnimation=false

    [shutdown]
    UseEndAnimation=false

    [reboot]
    UseEndAnimation=false
    THEME
    sed -i 's/^    //' $theme/tlonix.plymouth
    grep -qx "ImageDir=$theme" $theme/tlonix.plymouth
  ''
