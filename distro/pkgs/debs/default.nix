# Desktop apps their makers give out for Linux as a .deb and in no other way,
# and which NixOS does not have, or has late: Claude and Grok Bot. An app of
# this kind cannot renew itself here. It only tells the person to do it "with a
# package manager", and pinned by hand it says so for good. So Tlonix carries
# the newest of each: <name>.json holds its address and checksum, and
# .github/workflows/claude-code.yml moves it (newest.sh).
#
# On a Tlonix machine they are pkgs.claude-desktop and pkgs.grok-bot
# (tlonix.updates.desktopApps). Nothing is installed by that.
{ pkgs }:

let
  inherit (pkgs) lib;
  electron = pkgs.callPackage ./electron.nix { };
  app = pname: more: electron ({ inherit pname; } // lib.importJSON (./. + "/${pname}.json") // more);
in
{
  claude-desktop = app "claude-desktop" {
    appDir = "usr/lib/claude-desktop";
    desktopFile = "com.anthropic.Claude.desktop";
    # What it runs a command in, when it is told to keep it in a box.
    tools = [
      pkgs.bubblewrap
      pkgs.socat
    ];
    meta = {
      description = "Claude on the desktop, as Anthropic makes it";
      homepage = "https://claude.com/download";
    };
  };

  grok-bot = app "grok-bot" {
    appDir = "opt/Grok Bot";
    desktopFile = "grok-bot.desktop";
    meta = {
      description = "Grok Bot on the desktop, as its maker gives it out";
      homepage = "https://grok.com/product/bot";
    };
  };
}
