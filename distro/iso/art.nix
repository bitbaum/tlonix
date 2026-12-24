# The pictures the image and its installer show, drawn when they are built
# from two things: the emblem (the project's own drawing) and the name as a
# logo, TLÖNIX, set in Cormorant SC as on the website. The ö is in the logo
# only; everywhere the name is written as text, it is Tlonix.
#
#   emblem.png       the emblem, pale, for dark ground
#   wordmark.png     TLÖNIX, pale
#   lockup.png       the emblem over the wordmark: the installer's first page,
#                    and the black screen while the system starts
#   start-menu/      the menu the stick starts with, as a theme for GRUB:
#                    the night's ground, the emblem over the wordmark, the
#                    choices in Cormorant, the chosen one in gold
#   start-menu.png   the same ground, for GRUB without its theme, and
#                    start-menu-bios.png for the menu older computers show
#                    (SYSLINUX writes that one in dark letters: the day's)
{
  runCommand,
  librsvg,
  imagemagick,
  cormorant,
  # For grub-mkfont, which turns a typeface into what GRUB can draw.
  grub2,
}:

runCommand "tlonix-image-art"
  {
    nativeBuildInputs = [
      librsvg
      imagemagick
      grub2
    ];
    text = "${cormorant}/share/fonts/opentype/Cormorant-Medium.otf";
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
      -gravity center -append -bordercolor none -border 24 +repage $out/lockup.png
    # GRUB and SYSLINUX read plain 24-bit pictures only.
    magick -size 1920x1080 xc:'#0b0d12' PNG24:$out/start-menu.png
    magick -size 800x600 xc:'#eef2f7' PNG24:$out/start-menu-bios.png

    # The menu: room for its eight lines from 768 pixels of height on, under
    # the logo. GRUB names a typeface by what is written inside the file, so
    # the names are read back from the files and put into the theme.
    menu=$out/start-menu
    mkdir -p $menu
    magick $out/lockup.png -background '#0b0d12' -flatten -resize 260x PNG24:$menu/logo.png
    grub-mkfont --size 26 --output $menu/choices.pf2 $text
    grub-mkfont --size 20 --output $menu/notes.pf2 $text
    # GRUB's own letters, of even width, for the lines it writes itself
    # (when a choice is edited by hand).
    cp ${grub2}/share/grub/unicode.pf2 $menu/unicode.pf2
    name() { grub-mkfont --verbose --size $1 --output /dev/null $text | sed -n 's/^Font name: //p'; }
    choices="$(name 26)"
    notes="$(name 20)"
    test -n "$choices" && test -n "$notes"
    cat > $menu/theme.txt <<THEME
    title-text: ""
    desktop-color: "#0b0d12"
    terminal-font: "Unifont Regular 16"
    message-font: "$notes"
    message-color: "#a4a4ae"

    + image {
      left = 50%-130
      top = 7%
      width = 260
      height = $(magick identify -format %h $menu/logo.png)
      file = "logo.png"
    }

    + boot_menu {
      left = 50%-400
      top = 51%
      width = 800
      height = 40%
      item_font = "$choices"
      item_color = "#a4a4ae"
      selected_item_color = "#e8c07a"
      item_height = 34
      item_padding = 0
      item_spacing = 4
      icon_width = 0
      icon_height = 0
      item_icon_space = 0
      scrollbar = false
    }

    + label {
      left = 0
      top = 92%
      width = 100%
      align = "center"
      id = "__timeout__"
      text = "Starts by itself in %d seconds. Any key stops the count."
      color = "#a4a4ae"
      font = "$notes"
    }
    THEME
    sed -i 's/^    //' $menu/theme.txt
    # The logo was drawn, with its dots: eight marks, not six (T L O ¨ ¨ N I X).
    test "$(magick $out/wordmark.png -alpha extract -threshold 50% -define connected-components:verbose=true -connected-components 8 null: | grep -c 'srgb(255,255,255)')" = 8
  ''
