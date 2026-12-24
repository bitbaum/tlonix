# The terminals follow the desktop's light or dark and its accent, or stay
# dark; every colour can be read on its ground; and a person's own settings
# file wins and is never written to.
#
#   look=<tlonix-look> colours=<its colours> kittyConf=... zellijConf=... alacrittyConf=... weztermConf=...
#   konsole=<the profile> ghostty=<ours, around a stand-in that prints what it is told> bash distro/tests/colours.sh
set -uo pipefail
unset XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME
HOME=$(mktemp -d)
export HOME
mkdir -p "$HOME/.config"
ours=$HOME/.local/state/tlonix/terminal
failures=0
check() { if "${@:2}"; then echo "ok    $1"; else
  echo "FAIL  $1"
  failures=$((failures + 1))
fi; }
says() { grep -qF -- "$2" <<<"$1"; }
silent() { ! says "$@"; }
gone() { [ ! -e "$1" ]; }
scheme() { grep -v '^\[KDE\]' "$look/share/color-schemes/$1.colors" >"$HOME/.config/kdeglobals"; }
accent() { kwriteconfig6 --file kdeglobals --group General --key AccentColor "$1"; }
# What kitty makes of its settings: the system's, then the person's own.
kitty_has() { # kitty_has <colour's name> <value>
  [ "$(kitty +runpy "from kitty.config import load_config
print(load_config('$kittyConf', '$HOME/.config/kitty/kitty.conf').$1.as_sharp)" 2>/dev/null)" = "$2" ]
}

# ── can it be read ──────────────────────────────────────────────────────────
out=$(tlonix-colours --check)
check "every colour of a terminal can be read, by day and by night, with any accent" [ $? = 0 ]
silent "$out" LOW || sed 's/^/      | /' <<<"$out"
check "all sixteen were looked at (but the night's black)" [ "$(grep -c ' colour ' <<<"$out")" = 31 ]
faint=$(mktemp -d)
cp -rL "$colours"/. "$faint" && chmod -R u+w "$faint"
sed -i 's/#6f6d66/#a09e96/' "$faint/terminal.json"
said=$(TLONIX_TERMINAL=$faint python3 "$look/libexec/tlonix-colours.py" --check)
check "one that is too faint stops the build" [ $? = 1 ]
check "and is named" says "$said" "LOW day: colour 8"

# ── before anything was written ─────────────────────────────────────────────
check "kitty: the night in gold before the first login" kitty_has background "#080a0f"

# ── always dark, as it comes ────────────────────────────────────────────────
scheme TlonixDay
out=$(tlonix-colours)
check "nobody chose: dark, under a light desktop too" says "$out" "terminals: night, accent #e8c07a"
check "kitty is dark" kitty_has background "#080a0f"
check "and its accent is the gold" kitty_has cursor "#e8c07a"
check "Konsole needs no file, and gets none" gone "$HOME/.local/share/konsole/Tlonix.colorscheme"
check "the choice is said" [ "$(tlonix-colours terminal)" = dark ]
check "nothing changed: nothing is written" says "$(tlonix-colours)" "as before"
accent 61,174,233
tlonix-colours >/dev/null
check "a blue accent reaches the dark terminal" kitty_has cursor "#3daee9"
# The open programs are told of a new accent, once it is written, and once.
mkdir "$HOME/bin"
printf '#!/bin/sh\necho "$*" >>%s/told\n' "$HOME" >"$HOME/bin/busctl"
chmod +x "$HOME/bin/busctl"
told() { # told <how often in all>: run with a stand-in for busctl in front
  TLONIX_TERMINAL=$colours PATH=$HOME/bin:$PATH python3 "$look/libexec/tlonix-colours.py" >/dev/null
  [ "$(cat "$HOME/told" 2>/dev/null | grep -c 'KGlobalSettings notifyChange ii 0 0$')" = "$1" ]
}
check "nothing new: the open programs are not told again" told 0
accent 200,60,30
check "a new accent: they are" told 1
kwriteconfig6 --file kdeglobals --group Colors:Selection --key BackgroundNormal 150,45,22
check "Plasma writes its colours a moment later: they are told then too" told 2
check "and not a third time" told 2
check "GTK's colours are asked for as well" grep -q 'org.kde.kconfig.notify ConfigChanged a{saay} 1 General 1 11 65 99 99 101 110 116 67' "$HOME/told"
accent 20,30,90
tlonix-colours >/dev/null
check "one too dark to read is made lighter" silent "$(cat "$ours/kitty.conf")" "#141e5a"
kwriteconfig6 --file kdeglobals --group General --key AccentColor --delete ""

# ── with the desktop ────────────────────────────────────────────────────────
out=$(tlonix-colours terminal desktop)
check "with the desktop, by day: light" says "$out" "terminals: day, accent #8c5f1a"
check "the choice is written down" [ "$(tlonix-colours terminal)" = desktop ]
check "kitty is light" kitty_has background "#fbfaf7"
check "the accent the prompt names is the day's" kitty_has color179 "#8c5f1a"
check "Konsole's next window is light" grep -q '^Color=#fbfaf7$' "$HOME/.local/share/konsole/Tlonix.colorscheme"
check "a word that is no choice is refused" [ "$(tlonix-colours terminal pink >/dev/null 2>&1; echo $?)" = 2 ]
check "Alacritty reads both files, and the later one is the day's" python3 - "$alacrittyConf" <<'PY'
import os, sys, tomllib
files = tomllib.load(open(sys.argv[1], "rb"))["general"]["import"]
first, last = (tomllib.load(open(os.path.expanduser(f), "rb"))["colors"] for f in files)
assert first["primary"]["background"] == "#080a0f" and last["primary"]["background"] == "#fbfaf7"
# Alacritty adds a list to the one before it: two accents would leave the first.
assert "indexed_colors" not in first and last["indexed_colors"] == [{"index": 179, "color": "#8c5f1a"}]
PY
cat >"$HOME/wezterm.lua" <<'LUA'
local watched
package.preload.wezterm = function()
  return { home_dir = os.getenv 'HOME', config_builder = function() return {} end, add_to_config_reload_watch_list = function(f) watched = f end }
end
local c = dofile(os.getenv 'weztermConf')
print(c.colors.background, c.colors.indexed[179], #c.colors.ansi, #c.colors.brights, watched)
LUA
check "WezTerm too, and it watches the file" [ "$(weztermConf=$weztermConf lua "$HOME/wezterm.lua")" = "$(printf '#fbfaf7\t#8c5f1a\t8\t8\t%s/wezterm.lua' "$ours")" ]
check "Ghostty is told where the colours are" says "$("$ghostty/bin/ghostty" -e true)" "--config-file=?$ours/ghostty.conf -e true"
check "Ghostty's file is the day's" grep -qx 'palette = 179=#8c5f1a' "$ours/ghostty.conf"
check "and so when the desktop starts it over D-Bus" grep -qx "Exec=$ghostty/bin/ghostty --initial-window=false" "$ghostty/share/dbus-1/services/com.mitchellh.ghostty.service"
scheme TlonixNight
check "the desktop goes dark: so do they" says "$(tlonix-colours)" "terminals: night"
check "and Konsole's file is gone again" gone "$HOME/.local/share/konsole/Tlonix.colorscheme"
# A scheme of somebody else's: light or dark by its ground, its accent for ours.
printf '[General]\nColorScheme=Somebodys\n[Colors:Window]\nBackgroundNormal=250,250,250\n[Colors:Selection]\nBackgroundNormal=0,90,60\n' >"$HOME/.config/kdeglobals"
check "a scheme that is not Tlonix's is followed too" says "$(tlonix-colours)" "terminals: day, accent #005a3c"

# ── zellij, by the terminal's ground ────────────────────────────────────────
check "zellij understands its settings" says "$(HOME=$(mktemp -d) zellij --config "$zellijConf" setup --check 2>&1)" "Well defined"
check "it has a look for each ground" [ "$(grep -c '^theme_\(dark "tlonix"\|light "tlonix-day"\)$' "$zellijConf")" = 2 ]
check "and takes the accent from the terminal" silent "$(cat "$zellijConf")" "#e8c07a"
check "Konsole's profile names colours that are there" grep -qx 'ColorScheme=Tlonix' "$konsole/share/konsole/Tlonix.profile"
check "and they are the terminals' own" cmp -s "$konsole/share/konsole/Tlonix.colorscheme" "$colours/default/Tlonix.colorscheme"

# ── a person's own ──────────────────────────────────────────────────────────
mkdir -p "$HOME/.config/kitty" "$HOME/.config/ghostty" "$HOME/.local/share/konsole"
echo 'background #123456' >"$HOME/.config/kitty/kitty.conf"
printf '# only words\n\n' >"$HOME/.config/ghostty/config.ghostty"
check "the file of comments Ghostty leaves is nobody's settings" says "$("$ghostty/bin/ghostty")" "--config-file=?$ours"
echo 'background = 123456' >>"$HOME/.config/ghostty/config.ghostty"
echo 'mine' >"$HOME/.local/share/konsole/Tlonix.colorscheme"
before=$(find "$HOME/.config/kitty" "$HOME/.config/ghostty" "$HOME/.local/share/konsole" -type f -exec sha256sum {} +)
for s in TlonixDay TlonixNight; do
  scheme $s
  tlonix-colours >/dev/null
  check "a person's own kitty.conf wins ($s)" kitty_has background "#123456"
done
check "a person's own Ghostty settings are not talked over" silent "$("$ghostty/bin/ghostty")" "--config-file"
check "none of their files was touched" [ "$before" = "$(find "$HOME/.config/kitty" "$HOME/.config/ghostty" "$HOME/.local/share/konsole" -type f -exec sha256sum {} +)" ]
printf '[General]\nDescription=Gr\374n\n' >"$HOME/.local/share/konsole/Tlonix.colorscheme" # not UTF-8
check "one in an old alphabet stops nothing" tlonix-colours
rm "$HOME/.config/kitty/kitty.conf"

# ── when it goes wrong ──────────────────────────────────────────────────────
# A choice made by hand also wakes the path unit: several write at once.
several() {
  local p all=()
  for i in 1 2 3 4 5 6; do
    if [ $((i % 2)) = 0 ]; then scheme TlonixDay; else scheme TlonixNight; fi
    tlonix-colours >/dev/null 2>>"$HOME/several" & all+=($!)
  done
  for p in "${all[@]}"; do wait "$p" || return 1; done
  [ ! -s "$HOME/several" ]
}
check "several at once do not trip over each other" several
chmod 400 "$HOME/.config/tlonixrc"; chmod 500 "$HOME/.config"
said=$(tlonix-colours terminal dark 2>&1)
check "a choice that cannot be written is an error" [ $? = 1 ]
check "said in a line" [ "$(wc -l <<<"$said")" -le 2 ]
check "and without the program's insides" silent "$said" Traceback
chmod 700 "$HOME/.config"; chmod 600 "$HOME/.config/tlonixrc"
# On a full disk kwriteconfig6 writes nothing and reports success.
printf '#!/bin/sh\n' >"$HOME/bin/kwriteconfig6" && chmod +x "$HOME/bin/kwriteconfig6"
said=$(TLONIX_TERMINAL=$colours PATH=$HOME/bin:$PATH python3 "$look/libexec/tlonix-colours.py" terminal dark 2>&1)
check "nor is one a full disk swallowed taken for done" says "$said" "was not kept"

# ── a window that is open while it changes, drawn without a graphics card ───
Xvfb :7 -screen 0 300x200x24 -nolisten tcp >/dev/null 2>&1 &
x=$!
sleep 2
export DISPLAY=:7 XDG_RUNTIME_DIR=$HOME
pixel() { magick import -display :7 -window root -crop 1x1+150+150 -depth 8 rgb:- | od -An -tx1 | tr -d ' \n'; }
becomes() { for _ in $(seq 60); do
  [ "$(pixel)" = "$1" ] && return
  sleep 1
done
echo "      | it is $(pixel)"
return 1; }
scheme TlonixDay
tlonix-colours >/dev/null
kitty --config "$kittyConf" -o initial_window_width=300 -o initial_window_height=200 -o remember_window_size=no sleep 600 >"$HOME/kitty.log" 2>&1 &
k=$!
check "kitty opens light by day" becomes fbfaf7
scheme TlonixNight
tlonix-colours >/dev/null
check "and the same window is dark by night" becomes 080a0f
scheme TlonixDay
tlonix-colours terminal dark >/dev/null
sleep 3
check "always dark: it stays so by day" becomes 080a0f
check "and it is still the same window" kill -0 $k
kill $k $x

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
