#!@shell@
# tlonix-sky: say a wish to the Tlonix Sky on every desktop of the running Plasma.
#
#   tlonix-sky world next              on to the next World, through the rings, for today
#   tlonix-sky world today             back to the World of the day
#   tlonix-sky world none              the sky alone
#   tlonix-sky world <a World>         @worlds@
#   tlonix-sky look auto|full|calm|still
#                                      how much of it moves (auto: what this computer has shown it can draw)
#   tlonix-sky                         what each desktop has now
#
# It talks to the desktop that is running, over the session's own D-Bus, and
# writes the wallpaper's own settings: the same ones its settings page shows.
set -eu
id=@id@
worlds="@worlds@"

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; }

# Run a line of Plasma's desktop scripting in the running desktop; print what it prints.
plasma() {
  if command -v dbus-send >/dev/null 2>&1; then
    dbus-send --session --dest=org.kde.plasmashell --type=method_call --print-reply=literal \
      /PlasmaShell org.kde.PlasmaShell.evaluateScript "string:$1" | sed 's/^ *//'
  elif command -v busctl >/dev/null 2>&1; then
    busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "$1" | sed 's/^s "//; s/"$//'
  else
    echo "tlonix-sky: neither dbus-send nor busctl is here to reach the desktop with" >&2
    return 1
  fi
}

# Every desktop that shows the Tlonix Sky: write one setting (or none), and say what it has.
each() {
  plasma "var out=[];desktops().forEach(function(d){if(d.wallpaperPlugin!==\"$id\")return;d.currentConfigGroup=[\"Wallpaper\",\"$id\",\"General\"];$1out.push(\"screen \"+d.screen+\": World \"+d.readConfig(\"World\",\"today\")+\", look \"+d.readConfig(\"Look\",\"auto\"))});print(out.length?out.join(\"; \"):\"none\")"
}

say() {
  if ! told=$(each "$1"); then
    echo "tlonix-sky: the desktop did not answer (is Plasma running?)" >&2
    exit 1
  fi
  if [ "$told" = none ]; then
    echo "tlonix-sky: no desktop shows the Tlonix Sky" >&2
    exit 1
  fi
  echo "$told" | sed 's/; /\n/g'
}

case "${1:-}" in
  "")
    say ""
    ;;
  world)
    want=${2:-}
    case " next today none $worlds " in
      *" $want "*) [ -n "$want" ] || { usage >&2; exit 2; } ;;
      *) echo "tlonix-sky: \"$want\" is not a World. There are: $worlds (and next, today, none)" >&2; exit 2 ;;
    esac
    if [ "$want" = next ]; then
      # A wish, not a place: the wallpaper answers it by writing the World after the one it shows.
      each 'd.writeConfig("Wish",String(Date.now()));' >/dev/null || true
      sleep 0.5
      say ""
    else
      say "d.writeConfig(\"World\",\"$want\");d.writeConfig(\"WorldDay\",0);"
    fi
    ;;
  look)
    want=${2:-}
    case "$want" in
      auto | full | calm | still) ;;
      *) echo "tlonix-sky: the looks are auto, full, calm and still" >&2; exit 2 ;;
    esac
    say "d.writeConfig(\"Look\",\"$want\");"
    ;;
  -h | --help | help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
