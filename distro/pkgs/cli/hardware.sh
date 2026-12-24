# ── this computer ───────────────────────────────────────────────────────────
# Part of `tlonix doctor` (tlonix.sh): what the computer is and which of its
# parts Linux took, one line each. It only reads what the kernel shows to
# everybody. No line may hold a serial number, a network address (some network
# interfaces are named after theirs) or a name of a person or a computer:
# `tlonix doctor --report` writes these lines into a file people post.

first_line() { head -n 1 "$1" 2>/dev/null | tr -d '\0' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' || true; }

# What makers forget to fill in is not a name.
dmi() {
  local text
  text=$(first_line "$sys/class/dmi/id/$1")
  case "${text,,}" in
    "" | "to be filled"* | "system "* | "default string" | "o.e.m"* | "oem"* | "not "* | "none" | "invalid" | "unknown" | "n/a" | "x.x" | "0123456789"*) return 0 ;;
  esac
  printf '%s\n' "$text"
}

# The driver that took a device: "iwlwifi", or nothing.
driver_of() { [ ! -e "$1/driver" ] || basename "$(readlink -f "$1/driver")"; }

# "a, b", each once, in the order they came.
listed() { awk 'NF && !seen[$0]++ { printf "%s%s", (n++ ? ", " : ""), $0 }'; }

# PCI devices of a class no driver took: "Intel Wi-Fi 6 AX201, ...".
left_alone() {
  local d
  for d in "$pci"/*; do
    case "$(cat "$d/class" 2>/dev/null)" in "$1"*) ;; *) continue ;; esac
    [ -e "$d/driver" ] || card_name "$(cat "$d/vendor")" "$(cat "$d/device")"
  done | listed
}

# Wi-Fi or Bluetooth, switched off: by a key or switch of the computer, or in the settings.
switched_off() {
  local r
  for r in "$sys"/class/rfkill/*; do
    [ "$(cat "$r/type" 2>/dev/null)" = "$1" ] || continue
    if [ "$(cat "$r/hard" 2>/dev/null)" = 1 ]; then echo ", switched off by a key or switch of the computer"; return 0; fi
    if [ "$(cat "$r/soft" 2>/dev/null)" = 1 ]; then echo ", switched off in the settings"; return 0; fi
  done
}

# Every laptop has the part, so there it is missed.
missing() { if [ "$laptop" = yes ]; then warn "$1"; else ok "$1"; fi; }

doctor_computer() {
  local maker model text year kind d dev n drivers names laptop=no playback="" record=""
  local battery full design limit nodes modes id line

  for d in "$sys"/class/power_supply/*; do
    [ "$(cat "$d/type" 2>/dev/null)" = Battery ] && [ "$(cat "$d/scope" 2>/dev/null)" != Device ] && laptop=yes
  done

  # The make and the model. (Lenovo writes the name people know into the version.)
  maker=$(dmi sys_vendor) model=$(dmi product_name)
  if [ "${maker,,}" = lenovo ]; then
    text=$(dmi product_version)
    [ -z "$text" ] || model="$text${model:+ ($model)}"
  fi
  if [ -z "$model" ]; then maker=$(dmi board_vendor) model=$(dmi board_name); fi
  [ -n "$model" ] || model=$(first_line "$proc/device-tree/model")
  case "${model,,}" in "${maker,,}"*) text=$model ;; *) text="$maker${maker:+ }$model" ;; esac
  year=$(first_line "$sys/class/dmi/id/bios_date" | grep -oE '[0-9]{4}$' || true)
  if [ -n "$model" ]; then ok "computer: $text${year:+, its firmware from $year}"; else ok "computer: it does not say what it is"; fi

  text=$(sed -n 's/^model name[[:space:]]*: //p' "$proc/cpuinfo" 2>/dev/null | head -n 1 || true)
  n=$(awk '/^MemTotal:/ { printf "%.0f", $2 / 1048576 }' "$proc/meminfo" 2>/dev/null || true)
  [ -z "$text$n" ] || ok "processor and memory: ${text:-not named}${n:+, $n GiB}"

  # How it started. The fifth byte of this one is the switch.
  if [ -d "$sys/firmware/efi" ]; then
    text=$(od -An -tu1 -j4 -N1 "$sys"/firmware/efi/efivars/SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c 2>/dev/null | tr -d ' ' || true)
    case "$text" in
      1) ok "start: UEFI, with Secure Boot on" ;;
      0) ok "start: UEFI, with Secure Boot off" ;;
      *) ok "start: UEFI; it does not say whether it has Secure Boot" ;;
    esac
  elif [ -d "$sys/class/dmi" ]; then
    warn "start: the old way (BIOS), which Tlonix has not been tried with"
  fi

  # Who draws. The desktop itself is asked, if one runs here.
  text=""
  if have busctl && [ -n "${WAYLAND_DISPLAY:-}" ]; then
    text=$(timeout 5 busctl --user call org.kde.KWin /KWin org.kde.KWin supportInformation 2>/dev/null | grep -oE 'OpenGL renderer string: [^\\]*' | head -n 1 | sed 's/^[^:]*: //' || true)
  fi
  nodes=$(for d in "$sys"/class/drm/renderD*; do [ ! -e "$d" ] || echo "$d"; done)
  case "$text" in
    *llvmpipe* | *softpipe* | *swrast*) warn "drawing: the processor draws the desktop, not a graphics card" ;;
    ?*) ok "drawing: the graphics card draws the desktop" ;;
    *) if [ -n "$nodes" ]; then ok "drawing: there is a graphics card that can draw the desktop"; else warn "drawing: no graphics card that can draw; the processor does it"; fi ;;
  esac

  # Wi-Fi, and a cable. (Never the interface's own name.)
  drivers=$(for d in "$sys"/class/net/*; do [ ! -e "$d/phy80211" ] || driver_of "$d/device"; done | listed)
  names=$(left_alone 0x0280)
  if [ -n "$drivers" ]; then ok "Wi-Fi: here ($drivers)$(switched_off wlan)"
  elif [ -n "$names" ]; then warn "Wi-Fi: $names, and no driver took it"
  else missing "Wi-Fi: none found"; fi
  drivers=$(for d in "$sys"/class/net/*; do [ -e "$d/device" ] && [ ! -e "$d/phy80211" ] && [ "$(cat "$d/type" 2>/dev/null)" = 1 ] && driver_of "$d/device"; done | listed)
  names=$(left_alone 0x0200)
  if [ -n "$drivers" ]; then ok "network by cable: here ($drivers)"; elif [ -n "$names" ]; then warn "network by cable: $names, and no driver took it"; fi

  drivers=$(for d in "$sys"/class/bluetooth/hci*; do [ ! -e "$d" ] || case "${d##*/}" in *:*) ;; *) driver_of "$d/device" ;; esac; done | listed)
  if [ -n "$drivers" ]; then ok "Bluetooth: here ($drivers)$(switched_off bluetooth)"; else missing "Bluetooth: none found"; fi

  # Sound, by what can play and what can record. A screen's cable is not a loudspeaker.
  if [ -r "$proc/asound/pcm" ]; then
    playback=$(grep playback "$proc/asound/pcm" | grep -vcE 'HDMI|DisplayPort|Loopback' || true)
    record=$(grep capture "$proc/asound/pcm" | grep -vc 'Loopback' || true)
  fi
  if [ "${playback:-0}" -gt 0 ]; then ok "sound, playing: here"
  elif grep -qsE 'HDMI|DisplayPort' "$proc/asound/pcm"; then missing "sound, playing: only through a screen's cable (HDMI)"
  else
    names=$(left_alone 0x04)
    if [ -n "$names" ]; then warn "sound, playing: $names, and no driver took it"; else missing "sound, playing: none found"; fi
  fi
  if [ "${record:-0}" -gt 0 ]; then ok "sound, recording: here"; else missing "sound, recording: no microphone or input found"; fi

  # Cameras. Intel's newer kind needs more than its driver.
  drivers=$(for d in "$sys"/class/video4linux/video*; do [ ! -e "$d/device" ] || driver_of "$d/device"; done | listed)
  case "$drivers" in
    *uvcvideo*) ok "camera: here (uvcvideo)" ;;
    *ipu[367]*) warn "camera: behind Intel's image processor ($drivers), which many programs cannot use yet" ;;
    ?*) ok "camera or video input: here ($drivers)" ;;
    *) ok "camera: none found" ;;
  esac

  # Fingerprint readers have no class of their own: they are known by number.
  text=""
  for d in "$sys"/bus/usb/devices/*; do
    [ -r "$d/idVendor" ] && [ -r "$d/idProduct" ] && [ -r "${TLONIX_FINGERPRINT_IDS:-}" ] || continue
    id="$(cat "$d/idVendor"):$(cat "$d/idProduct")"
    line=$(grep -i "^$id " "$TLONIX_FINGERPRINT_IDS" | head -n 1 || true)
    [ -z "$line" ] || text=${line#* }
  done
  case "$text" in
    yes) ok "fingerprint reader: here, and Linux can use it (add a finger in System Settings, Users)" ;;
    no) warn "fingerprint reader: here, of a kind Linux cannot use yet" ;;
    *) ok "fingerprint reader: none found that Linux knows" ;;
  esac

  for battery in "$sys"/class/power_supply/*; do
    [ "$(cat "$battery/type" 2>/dev/null)" = Battery ] && [ "$(cat "$battery/scope" 2>/dev/null)" != Device ] || continue
    full=$(cat "$battery/energy_full" 2>/dev/null || cat "$battery/charge_full" 2>/dev/null || true)
    design=$(cat "$battery/energy_full_design" 2>/dev/null || cat "$battery/charge_full_design" 2>/dev/null || true)
    text="battery: here"
    if [ "${full:-0}" -gt 0 ] && [ "${design:-0}" -gt 0 ]; then text="battery: holds $((full * 100 / design))% of what it held when new"; fi
    limit=$(cat "$battery/charge_control_end_threshold" 2>/dev/null || true)
    if [ -n "$limit" ]; then text="$text; charging can stop at a limit (now $limit%)"; else text="$text; no charge limit to set"; fi
    ok "$text"
  done

  # Sleep: what the computer offers, which kind is used, and how it went.
  modes=$(cat "$sys/power/mem_sleep" 2>/dev/null || true)
  if ! grep -qsw mem "$sys/power/state"; then warn "sleep: this computer offers none"
  else
    case "$modes" in
      *"[deep]"*) text="sleep: the deep kind (S3)" ;;
      *deep*) text="sleep: the light kind (s2idle); it also has the deep one (S3)" ;;
      *) text="sleep: the light kind (s2idle), the only one it has" ;;
    esac
    n=$(cat "$sys/power/suspend_stats/success" 2>/dev/null || echo 0)
    kind=$(cat "$sys/power/suspend_stats/fail" 2>/dev/null || echo 0)
    [ "$n" = 0 ] || text="$text; slept and woke $n time$([ "$n" = 1 ] || echo s) since the start"
    if [ "$kind" = 0 ]; then ok "$text"; else warn "$text; $kind time$([ "$kind" = 1 ] || echo s) it could not"; fi
  fi

  # Firmware a driver asked for by name and did not get.
  if have journalctl; then
    names=$(journalctl -k -b --no-pager -o cat 2>/dev/null | sed -nE 's/.*Direct firmware load for ([^ ]+) failed.*/\1/p' | listed || true)
    if [ -n "$names" ]; then warn "firmware: the kernel looked for these files and did not find them: $names (harmless where the part works)"
    elif journalctl -k -b -n 1 --no-pager -o cat 2>/dev/null | grep -q .; then ok "firmware: nothing the kernel looked for is missing"
    else ok "firmware: the kernel's messages cannot be read by this person"; fi
  fi
}

# The same lines in a text file, for a bug report or for whoever wants to know
# whether Tlonix runs on this model.
report_text() {
  doctor_form=report
  echo "Tlonix on this computer, $(date +%F)"
  echo
  echo "Written by: tlonix doctor --report"
  echo "No serial number, network address or name of a person is in it. It was sent nowhere."
  echo
  echo "  $(os_field PRETTY_NAME), NixOS $(cat "$current/nixos-version" 2>/dev/null || echo "not known"), Linux $(uname -r)"
  echo
  doctor_graphics
  doctor_computer
  echo
  echo "What only a person can say (fill in what you tried):"
  echo
  echo "  closing the lid and opening it again:"
  echo "  battery lost in one night of sleep:"
  echo "  keys for brightness and sound:"
  echo "  a second screen:"
  echo "  the camera in a call:"
}

doctor_report() {
  local to="${1:-}" text n=1
  case "$to" in -*) die "--report takes a file, not $to (see: tlonix doctor --help)" ;; esac
  if [ -z "$to" ]; then
    [ -n "${HOME:-}" ] || die "there is no home folder to write to: tlonix doctor --report FILE"
    to="$HOME/tlonix-report-$(date +%F).txt"
    while [ -e "$to" ]; do n=$((n + 1)) to="$HOME/tlonix-report-$(date +%F)-$n.txt"; done
  elif [ -e "$to" ]; then
    die "$to is there already"
  fi
  text=$(report_text)
  # noclobber: never over a file, nor through a link. What a full disk cut
  # short does not stay.
  (set -C && : >"$to") 2>/dev/null || die "could not write $to"
  if ! printf '%s\n' "$text" 2>/dev/null >"$to"; then
    rm -f "$to"
    die "could not write $to (is the disk full?)"
  fi
  echo "Written to $to. Nothing was sent."
  echo "To tell others how this model does: https://github.com/bitbaum/tlonix/issues"
}
