# nix run github:bitbaum/tlonix#install-sky
#
# Puts the Tlonix Sky into the current user's Plasma 6 and says how to choose
# it. It changes nothing outside that user's own data folder, needs no root,
# and brings nothing along but a shell: it uses the desktop's own
# kpackagetool6 when there is one and unpacks the archive itself when not.
{
  lib,
  writeShellApplication,
  coreutils,
  gnutar,
  gzip,
  sky-plasmoid,
}:

writeShellApplication {
  name = "tlonix-install-sky";
  runtimeInputs = [
    coreutils
    gnutar
    gzip
  ];
  text = ''
    id=${sky-plasmoid.pluginId}
    archive=${sky-plasmoid}/${sky-plasmoid.archive}
    home=''${XDG_DATA_HOME:-$HOME/.local/share}/plasma/wallpapers/$id
    choose="for (const d of desktops()) { d.wallpaperPlugin = \"$id\"; }"
    unchoose="for (const d of desktops()) { if (d.wallpaperPlugin === \"$id\") d.wallpaperPlugin = \"org.kde.image\"; }"

    # Run a line of Plasma's own desktop scripting in the running desktop.
    plasma() {
      if command -v busctl >/dev/null 2>&1; then
        busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "$1" >/dev/null 2>&1
      elif command -v dbus-send >/dev/null 2>&1; then
        dbus-send --session --dest=org.kde.plasmashell --type=method_call --print-reply \
          /PlasmaShell org.kde.PlasmaShell.evaluateScript "string:$1" >/dev/null 2>&1
      else
        return 1
      fi
    }

    select_it() {
      if plasma "$choose"; then
        echo "The Tlonix Sky is now the wallpaper of every desktop."
      else
        echo "Plasma could not be told (is it running?). Choose it by hand:" >&2
        echo "right-click the desktop, Desktop and Wallpaper, Wallpaper type: Tlonix Sky." >&2
        return 1
      fi
    }

    case "''${1:-install}" in
      install)
        if command -v kpackagetool6 >/dev/null 2>&1; then
          if [ -e "$home/metadata.json" ]; then
            kpackagetool6 --type Plasma/Wallpaper --upgrade "$archive"
          else
            kpackagetool6 --type Plasma/Wallpaper --install "$archive"
          fi
        else
          # What kpackagetool6 does for a wallpaper: unpack it into the user's data folder.
          rm -rf "$home"
          mkdir -p "$home"
          tar -xzf "$archive" -C "$home"
        fi
        test -e "$home/metadata.json"
        cat <<DONE

    Tlonix Sky ${sky-plasmoid.version} is installed for you in
      $home

    To see it: right-click the desktop, choose "Desktop and Wallpaper",
    and set "Wallpaper type" to "Tlonix Sky".
    Or let this program choose it on every desktop:
      nix run github:bitbaum/tlonix#install-sky -- select

    It draws the sky for the city your time zone is named after. With the
    weather on (the default) it asks api.open-meteo.com every 15 minutes for
    the weather at that place, rounded to 0.1 degree; that is its only
    network call, and the wallpaper's settings switch it off.

    To remove it again:
      nix run github:bitbaum/tlonix#install-sky -- remove
    DONE
        ;;
      select)
        test -e "$home/metadata.json" || { echo "Not installed yet: run this without \"select\" first." >&2; exit 1; }
        select_it
        ;;
      remove)
        # First give every desktop that shows it Plasma's own wallpaper back,
        # so that none is left pointing at something that is gone.
        if plasma "$unchoose"; then
          echo "Desktops that showed the Tlonix Sky show Plasma's own wallpaper again."
        else
          echo "Plasma could not be told (is it running?). If a desktop was showing the Tlonix Sky,"
          echo "give it another wallpaper: right-click the desktop, Desktop and Wallpaper."
        fi
        if command -v kpackagetool6 >/dev/null 2>&1 && [ -e "$home/metadata.json" ]; then
          kpackagetool6 --type Plasma/Wallpaper --remove "$id"
        fi
        rm -rf "$home"
        echo "Removed $home."
        ;;
      *)
        echo "usage: tlonix-install-sky [install|select|remove]" >&2
        exit 2
        ;;
    esac
  '';
  meta = {
    description = "Install the Tlonix Sky wallpaper for the current user";
    platforms = lib.platforms.linux;
  };
}
