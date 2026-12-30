# A Plasma of its own on two screens that are not there, with a person who is
# working on the second one. After the first start, and after each of Virgil's
# desktops, twice, every screen must have its bar. Asked of KWin, which knows where a
# window is: Plasma's own scripting said "screen 0" of a bar that stood on
# another screen, and a real desktop was without one.
#
#   screens.sh DIR     DIR holds tlonix.js, windows.js, mac.js (desks.mjs)
# (Run inside dbus-run-session, with a HOME and an XDG_RUNTIME_DIR of its own.)
desks=$1
kwin_wayland --virtual --output-count 2 --width 1280 --height 800 --no-lockscreen --socket "$WAYLAND_DISPLAY" >"$HOME/kwin.log" 2>&1 &
kwin=$!
trap 'kill $shell $kwin 2>/dev/null; wait' EXIT

kwin_runs() { # NAME: the script on stdin
  cat >"$HOME/$1.js"
  id=$(busctl --user call org.kde.KWin /Scripting org.kde.kwin.Scripting loadScript ss "$HOME/$1.js" "$1" | cut -d' ' -f2)
  busctl --user call org.kde.KWin "/Scripting/Script$id" org.kde.kwin.Script run >/dev/null
}
bars() { # NAME: "NAME screen top-left size" of every bar as wide as its screen
  kwin_runs "$1" <<JS
for (const w of workspace.stackingOrder)
  if (w.dock && w.frameGeometry.width > w.output.geometry.width * 0.9) console.info("BAR $1 " + w.output.name);
JS
  sleep 0.5
  grep -o "BAR $1 .*" "$HOME/kwin.log" | cut -d' ' -f3 | sort | tr '\n' ' '
}
expect() { # NAME [TRIES]: one bar on each screen, within half a minute
  for n in $(seq ${2:-15}); do
    sleep 2
    found=$(bars "$1-$n")
    [ "$found" = "Virtual-0 Virtual-1 " ] && { echo "$1: a bar on each screen"; return; }
  done
  echo "$1: the bars are on: $found"
  exit 1
}

for n in $(seq 40); do busctl --user status org.kde.KWin >/dev/null 2>&1 && break; sleep 0.5; done
echo 'workspace.slotSwitchToNextScreen();' | kwin_runs elsewhere
sleep 0.5
busctl --user call org.kde.KWin /KWin org.kde.KWin activeOutputName | grep -q Virtual-1 || { echo "the second screen is not the one in use"; exit 1; }
plasmashell --no-respawn >"$HOME/shell.log" 2>&1 &
shell=$!
expect first-start 45 # Plasma's cold start may take long on a busy computer; a change may not
# Twice round: a change that takes longer each time (it once took 7, 17 and then 104 seconds) fails here.
for style in windows mac tlonix mac windows tlonix; do
  busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "$(cat "$desks/$style.js")" >/dev/null
  expect $style
done
