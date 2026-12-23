// The three shapes the desktop can take, for people who come from somewhere:
// Tlonix's own, one that works like a Mac's, one that works like Windows'.
// Each is Plasma's own parts put together (panels and widgets), so nothing is
// installed or patched, and the same script runs on every machine. Colours,
// the sky and the emblem stay Tlonix's in all three.
//
//   tlonix   Plasma as people know it: a bar along the bottom of every screen
//            (a film may fill one of them), the menu and
//            the programs on the left, status and the time on the right, and
//            the corner that puts every window away and back
//   mac      a bar along the top (menu, the open program's menus, status,
//            the date) and a dock below; window buttons on the left, the touchpad scrolling the way a Mac's does
//   windows  one bar along the bottom: start and programs in the middle,
//            status, the date, and the corner that shows the desktop
//
// Values enter the script only as JSON literals (see plasmaScript).

export const STYLES = ["tlonix", "mac", "windows"];

const LAUNCHERS = [
  "applications:tlonix-guide.desktop",
  "preferred://browser",
  "preferred://filemanager",
  "applications:tlonix-terminal.desktop",
  "applications:tlonix-music.desktop",
];

// Window buttons, in KWin's letters: X close, I minimise, A maximise.
export const BUTTONS = {
  tlonix: { left: "", right: "IAX" },
  mac: { left: "XIA", right: "" },
  windows: { left: "", right: "IAX" },
};

const WIDGETS = `
function menu(p){var w=p.addWidget(knownWidgetTypes.indexOf("com.tlonix.launcher")>=0?"com.tlonix.launcher":"org.kde.plasma.kickoff");w.currentConfigGroup=["General"];w.writeConfig("icon","tlonix-emblem");return w}
function tasks(p){var w=p.addWidget("org.kde.plasma.icontasks");w.currentConfigGroup=["General"];w.writeConfig("launchers",LAUNCHERS);return w}
function clock(p,date,beside){var w=p.addWidget("org.kde.plasma.digitalclock");w.currentConfigGroup=["Appearance"];w.writeConfig("showDate",date);if(beside)w.writeConfig("dateDisplayFormat",1);return w}
function tray(p){if(knownWidgetTypes.indexOf("com.tlonix.playing")>=0)p.addWidget("com.tlonix.playing");var w=p.addWidget("org.kde.plasma.systemtray");if(knownWidgetTypes.indexOf("com.tlonix.notices")>=0){w.currentConfigGroup=["General"];w.writeConfig("knownItems",["org.kde.plasma.notifications"]);w.reloadConfig()}return w}
function on(p,s){if(s===0&&screenCount>1)p.screen=1;p.screen=s}
function spacer(p){return p.addWidget("org.kde.plasma.panelspacer")}
`;

// on(p, s): Plasma puts a new panel on the screen in use and writes down
// screen 0, so "screen = 0" alone is taken as done already, and the first
// screen is left without its bar. Sent to another screen first, it moves.
// (Only in a running desktop; the first start is not affected. distro/tests/screens.sh)
const LAYOUTS = {
  tlonix: `
for(var s=0;s<screenCount;s++){var p=new Panel;on(p,s);p.location="bottom";p.height=2*Math.ceil(gridUnit*2.5/2);p.floating=true;p.lengthMode="fill";p.hiding="none";p.opacity="adaptive";
menu(p);tasks(p);p.addWidget("org.kde.plasma.marginsseparator");tray(p);clock(p,true);p.addWidget("org.kde.plasma.showdesktop")}
`,
  mac: `
for(var s=0;s<screenCount;s++){var t=new Panel;on(t,s);t.location="top";t.height=2*Math.ceil(gridUnit*1.6/2);t.floating=false;t.lengthMode="fill";t.hiding="none";t.opacity="adaptive";
menu(t);t.addWidget("org.kde.plasma.appmenu");spacer(t);tray(t);clock(t,true,true)}
var d=new Panel;on(d,0);d.location="bottom";d.height=2*Math.ceil(gridUnit*3/2);d.floating=true;d.lengthMode="fit";d.alignment="center";d.hiding="none";d.opacity="translucent";
tasks(d);d.addWidget("org.kde.plasma.marginsseparator");d.addWidget("org.kde.plasma.trash");
`,
  windows: `
for(var s=0;s<screenCount;s++){var b=new Panel;on(b,s);b.location="bottom";b.height=2*Math.ceil(gridUnit*2.6/2);b.floating=false;b.lengthMode="fill";b.hiding="none";b.opacity="adaptive";
spacer(b);menu(b);tasks(b);spacer(b);tray(b);clock(b,true);b.addWidget("org.kde.plasma.showdesktop")}
`,
};

export function deskScript(style) {
  if (!STYLES.includes(style)) throw new Error(`no desktop style ${style}`);
  return `var LAUNCHERS=${JSON.stringify(LAUNCHERS)};${WIDGETS}panels().forEach(function(p){p.remove()});${LAYOUTS[style]}print("done")`;
}

/** Puts back the panels a dump (Plasma's own dumpCurrentLayoutJS) describes.
 *  Only the panels: the wallpaper and the desktop's icons are left alone. */
export function restoreScript(dump) {
  const load = "plasma.loadSerializedLayout(layout);";
  if (!dump.includes(load)) throw new Error("this Plasma describes its panels in a way Virgil does not know");
  return `panels().forEach(function(p){p.remove()});${dump.replace(load, `layout.desktops=[];${load}`)}`;
}
