# tlonix-tiles: windows that find their own places.
#
#   tlonix-tiles            on, or off again (Meta+Alt+T)
#   tlonix-tiles on | off
#   tlonix-tiles status     says "on" or "off"
#
# It is a line in ~/.config/kwinrc, so it is still so after the next login.

now() {
  if [ "$(kreadconfig6 --file kwinrc --group Plugins --key krohnkiteEnabled --default false)" = true ]; then echo on; else echo off; fi
}

put() { # true|false ICON WORDS
  kwriteconfig6 --file kwinrc --group Plugins --key krohnkiteEnabled --type bool "$1"
  busctl --user call org.kde.KWin /KWin org.kde.KWin reconfigure >/dev/null
  busctl --user call org.kde.plasmashell /org/kde/osdService org.kde.osdService showText ss "$2" "$3" >/dev/null 2>&1 || true
}

# The person's language, the first of theirs that we have.
on="Tiles on" off="Tiles off"
for language in ${LANGUAGE:+${LANGUAGE//:/ }} ${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}; do
  case "$language" in
    en*) break ;;
    @words@
  esac
done

want=${1:-toggle}
if [ "$want" = toggle ]; then
  if [ "$(now)" = on ]; then want=off; else want=on; fi
fi
case "$want" in
  on) put true view-grid "$on" ;;
  off) put false window "$off" ;;
  status) now ;;
  *)
    echo "usage: tlonix-tiles [on|off|toggle|status]" >&2
    exit 2
    ;;
esac
