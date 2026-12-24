// Made from guide/server/desks.mjs (firstLayout) by `npm run layout` in guide/; a test there keeps the two the same.
// Plasma runs this once, when it finds no panels of a person's; whatever they move, add or remove
// afterwards is theirs. Virgil gives the desktop another shape with the same script.
(function arrange(want, PARTS, LAUNCHERS) {
  var ROLE = "TlonixRole";
  var role = function (p) { p.currentConfigGroup = ["General"]; return String(p.readConfig(ROLE, "")); };
  var mark = function (p, r) { p.currentConfigGroup = ["General"]; p.writeConfig(ROLE, r); };
  var has = function (p, plugin) { return p.widgets().some(function (w) { return w.type === plugin; }); };
  var plugin = function (name) {
    var part = PARTS[name];
    if (knownWidgetTypes.indexOf(part.plugin) >= 0) return part.plugin;
    return part.or && knownWidgetTypes.indexOf(part.or) >= 0 ? part.or : null;
  };
  var ours = [];
  for (var name in PARTS) { ours.push(PARTS[name].plugin); if (PARTS[name].or) ours.push(PARTS[name].or); }

  // What is pinned belongs to the person: it is read before anything moves.
  var pinned = null;
  panels().forEach(function (p) {
    p.widgets().forEach(function (w) {
      if (pinned || w.type !== PARTS.programs.plugin) return;
      w.currentConfigGroup = ["General"];
      var have = w.readConfig("launchers", "");
      if (have && String(have).length) pinned = String(have).split(",");
    });
  });
  if (!pinned) pinned = LAUNCHERS;

  function set(w, name, shape) {
    if (name === "menu" && w.type === PARTS.menu.or) { w.currentConfigGroup = ["General"]; w.writeConfig("icon", "tlonix-emblem"); }
    if (name === "programs") { w.currentConfigGroup = ["General"]; w.writeConfig("launchers", pinned); }
    if (name === "status" && knownWidgetTypes.indexOf("com.tlonix.notices") >= 0) {
      // Plasma's own notices are in every new status corner unless it knows them already; ours are there instead.
      w.currentConfigGroup = ["General"]; w.writeConfig("knownItems", ["org.kde.plasma.notifications"]);
    }
    if (name === "clock" && w.type === PARTS.clock.or) { // ours fits itself to the bar
      w.currentConfigGroup = ["Appearance"];
      w.writeConfig("showDate", true);
      w.writeConfig("dateDisplayFormat", shape.clock === "beside" ? 1 : 0);
      w.writeConfig("autoFontAndSize", shape.clock !== "beside");
      if (shape.clock === "beside") w.writeConfig("fontSize", 10);
    }
    w.reloadConfig();
  }

  /** The parts of `shape` on panel p, in order; what the person added stays, after them. */
  function fill(p, shape) {
    var have = p.widgets(), used = [], line = [];
    shape.parts.forEach(function (name) {
      var type = plugin(name);
      if (!type) return;
      // Plasma's own clock or menu, taken back by the person, is the same part.
      var w = null;
      [type, PARTS[name].or].forEach(function (t) {
        for (var i = 0; i < have.length && !w; i++) if (have[i].type === t && used.indexOf(have[i].id) < 0) w = have[i];
      });
      var made = !w;
      if (made) w = p.addWidget(type);
      used.push(w.id);
      if (made || name === "clock") set(w, name, shape);
      line.push(w);
    });
    have.forEach(function (w) { if (used.indexOf(w.id) < 0 && ours.indexOf(w.type) >= 0) w.remove(); });
    // On a panel made just now the parts stand in the order they were made, and
    // Plasma does not know their places yet: asked to move one, it put a dock's
    // gap before its programs. So only a panel that was there is put in order.
    if (have.length) for (var n = 0; n < line.length; n++) if (line[n].index !== n) line[n].index = n;
  }

  function shapeOf(p, shape) {
    p.location = shape.location;
    p.height = 2 * Math.ceil((gridUnit * shape.height) / 2);
    p.floating = shape.floating;
    p.hiding = "none";
    p.opacity = shape.opacity;
  }

  // Plasma puts a new panel on the screen in use and writes down screen 0,
  // so "screen = 0" alone is taken as done already and the first screen is
  // left without its bar. Sent to another screen first, it moves. (Only in
  // a running desktop; distro/tests/screens.sh)
  function on(p, s) { if (s === 0 && screenCount > 1) p.screen = 1; p.screen = s; }

  var all = panels(), bars = {}, docks = [];
  all.forEach(function (p) {
    var r = role(p);
    if (r === "dock") return void docks.push(p);
    // Panels from before the roles were written down, or put back by Undo: a bar
    // is known by its status corner, a dock by the programs without one.
    if (r === "bar" || (r === "" && has(p, PARTS.status.plugin))) { if (bars[p.screen] === undefined) bars[p.screen] = p; }
    else if (r === "" && has(p, PARTS.programs.plugin)) docks.push(p);
  });

  for (var s = 0; s < screenCount; s++) {
    var bar = bars[s];
    if (!bar) { bar = new Panel(); on(bar, s); }
    mark(bar, "bar");
    bar.lengthMode = "fill";
    shapeOf(bar, want.bar);
    fill(bar, want.bar);
  }

  if (want.dock) {
    var dock = docks.shift();
    if (!dock) { dock = new Panel(); on(dock, 0); }
    mark(dock, "dock");
    dock.lengthMode = "fit";
    dock.alignment = "center";
    shapeOf(dock, want.dock);
    fill(dock, want.dock);
  }
  docks.forEach(function (p) { p.remove(); });
  print("done");
})({"bar":{"location":"bottom","height":2.5,"floating":true,"opacity":"adaptive","clock":"under","parts":["menu","programs","gap","playing","status","clock","corner"]}},{"menu":{"plugin":"com.tlonix.launcher","or":"org.kde.plasma.kickoff"},"programs":{"plugin":"org.kde.plasma.icontasks"},"gap":{"plugin":"org.kde.plasma.marginsseparator"},"space":{"plugin":"org.kde.plasma.panelspacer"},"playing":{"plugin":"com.tlonix.playing","or":null},"status":{"plugin":"org.kde.plasma.systemtray"},"clock":{"plugin":"com.tlonix.clock","or":"org.kde.plasma.digitalclock"},"corner":{"plugin":"org.kde.plasma.showdesktop"},"trash":{"plugin":"org.kde.plasma.trash"},"appmenu":{"plugin":"org.kde.plasma.appmenu"}},["applications:tlonix-guide.desktop","preferred://browser","preferred://filemanager","applications:tlonix-terminal.desktop","applications:tlonix-music.desktop"]);
for (const d of desktopsForActivity(currentActivity())) d.wallpaperPlugin = "com.tlonix.sky";
