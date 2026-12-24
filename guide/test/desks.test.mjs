// The desktop's shapes: what the one script does to a desktop, from nothing
// and from each other shape, and that undoing a change puts back the panels
// and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { ARRANGEMENTS, BUTTONS, deskScript, firstLayout, LAUNCHERS, PARTS, restoreScript, STYLES } from "../server/desks.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";

const OURS = ["com.tlonix.launcher", "com.tlonix.notices", "com.tlonix.playing", "com.tlonix.clock"];
const KDE = Object.values(PARTS).flatMap((p) => [p.plugin, p.or]).filter((n) => n && !n.startsWith("com.tlonix."));

/** A Plasma that keeps its panels between scripts, as the real one does, and counts what is made and what goes. */
function desktop({ screens = 2, known = [...OURS, ...KDE] } = {}) {
  let ids = 0;
  const state = { panels: [], made: { panels: 0, widgets: [] }, gone: { panels: 0, widgets: [] }, loaded: [] };
  class Panel {
    id = ++ids;
    screen = 0;
    list = [];
    config = {};
    constructor() {
      state.panels.push(this);
      state.made.panels++;
    }
    readConfig(k, d) {
      return this.config[k] ?? d;
    }
    writeConfig(k, v) {
      this.config[k] = v;
    }
    widgets() {
      return [...this.list];
    }
    addWidget(type) {
      const panel = this;
      const w = {
        id: ++ids,
        type,
        config: {},
        readConfig: (k, d) => w.config[k] ?? d,
        writeConfig: (k, v) => (w.config[k] = v),
        reloadConfig() {},
        get index() {
          return panel.list.indexOf(w);
        },
        set index(n) {
          panel.list.splice(panel.list.indexOf(w), 1);
          panel.list.splice(n, 0, w);
        },
        remove() {
          panel.list.splice(panel.list.indexOf(w), 1);
          state.gone.widgets.push(type);
        },
      };
      this.list.push(w);
      state.made.widgets.push(type);
      return w;
    }
    remove() {
      state.panels.splice(state.panels.indexOf(this), 1);
      state.gone.panels++;
    }
  }
  const context = {
    Panel,
    gridUnit: 18,
    screenCount: screens,
    knownWidgetTypes: known,
    print() {},
    panels: () => [...state.panels],
    getApiVersion: () => ({ loadSerializedLayout: (l) => state.loaded.push(l) }),
    desktopsForActivity: () => [],
    currentActivity: () => "",
  };
  const run = (script) => {
    state.made = { panels: 0, widgets: [] };
    state.gone = { panels: 0, widgets: [] };
    runInNewContext(script, context);
    return state;
  };
  return { run, state, go: (style) => run(deskScript(style)) };
}
const short = (type) => type.split(".").pop();
/** "bottom: launcher icontasks …" for every panel, the bars first. */
const drawn = (state) => state.panels.map((p) => `${p.screen} ${p.location} ${p.height}: ${p.list.map((w) => short(w.type)).join(" ")}`).sort();
const find = (state, plugin) => state.panels.flatMap((p) => p.list).filter((w) => w.type === plugin);

test("each choice in the catalogue is a shape, with window buttons on both or one side", () => {
  assert.deepEqual(loadCatalogue().byId.get("deskStyle").options.map((o) => o.value), STYLES);
  assert.deepEqual(Object.keys(ARRANGEMENTS), STYLES);
  for (const s of STYLES) assert.equal([...(BUTTONS[s].left + BUTTONS[s].right)].sort().join(""), "AIX", s);
  for (const s of STYLES) for (const shape of Object.values(ARRANGEMENTS[s])) for (const part of shape.parts) assert.ok(PARTS[part], `${s}: ${part}`);
  assert.throws(() => deskScript("constructor"));
});

test("from nothing: Tlonix's bar, a Mac's and Windows' taskbar on every screen, a dock on one", () => {
  const places = (s) => desktop().go(s).panels.map((p) => `${p.screen} ${p.location}`);
  assert.deepEqual(places("tlonix"), ["0 bottom", "1 bottom"]);
  assert.deepEqual(places("mac"), ["0 top", "1 top", "0 bottom"]);
  assert.deepEqual(places("windows"), ["0 bottom", "1 bottom"]);
  assert.deepEqual(desktop({ screens: 1 }).go("tlonix").panels[0].list.map((w) => short(w.type)), ["launcher", "icontasks", "marginsseparator", "playing", "systemtray", "clock", "showdesktop"]);
});

test("every shape has the menu, what plays, the programs, the status corner and the time", () => {
  for (const s of STYLES) {
    const names = desktop({ screens: 1 }).go(s).panels.flatMap((p) => p.list.map((w) => short(w.type)));
    for (const w of ["launcher", "playing", "icontasks", "systemtray", "clock"]) assert.equal(names.filter((n) => n === w).length, 1, `${s}: ${w}`);
  }
  // Every window can be put away from any screen: a film may fill the first one.
  for (const p of desktop().go("tlonix").panels) assert.ok(p.list.some((w) => w.type === "org.kde.plasma.showdesktop"));
});

test("a change is made in place: the status corner is never made again, and no bar goes", () => {
  const d = desktop();
  d.go("tlonix");
  const trays = find(d.state, "org.kde.plasma.systemtray").map((w) => w.id);
  const bars = d.state.panels.map((p) => p.id);
  for (const s of ["mac", "windows", "tlonix", "windows", "mac", "mac", "tlonix"]) {
    const { made, gone } = d.go(s);
    for (const kept of ["systemtray", "launcher", "playing", "clock"]) {
      assert.ok(!made.widgets.map(short).includes(kept), `${s}: ${kept} was made again`);
      assert.ok(!gone.widgets.map(short).includes(kept), `${s}: ${kept} went`);
    }
    assert.deepEqual(find(d.state, "org.kde.plasma.systemtray").map((w) => w.id), trays, s);
    assert.deepEqual(d.state.panels.filter((p) => p.config.TlonixRole === "bar").map((p) => p.id), bars, s);
  }
});

test("Plasma's own clock, taken back, stays with its cities", () => {
  const d = desktop({ screens: 1 });
  d.go("tlonix");
  const bar = d.state.panels[0];
  find(d.state, "com.tlonix.clock")[0].remove();
  const own = bar.addWidget("org.kde.plasma.digitalclock");
  for (const s of ["mac", "windows", "tlonix"]) {
    d.go(s);
    assert.deepEqual(find(d.state, "org.kde.plasma.digitalclock").map((w) => w.id), [own.id], s);
    assert.equal(find(d.state, "com.tlonix.clock").length, 0, s);
  }
});

test("wherever one comes from, a shape is the same as from nothing", () => {
  for (const to of STYLES) {
    const fresh = drawn(desktop().go(to));
    for (const from of STYLES) for (const via of STYLES) {
      const d = desktop();
      d.go(from);
      d.go(via);
      assert.deepEqual(drawn(d.go(to)), fresh, `${from} → ${via} → ${to}`);
    }
  }
});

test("asked twice, nothing is made and nothing goes", () => {
  for (const s of STYLES) {
    const d = desktop();
    d.go(s);
    const { made, gone } = d.go(s);
    assert.deepEqual([made.panels, made.widgets, gone.panels, gone.widgets], [0, [], 0, []], s);
  }
});

test("a Mac's dock goes with the Mac, and only it", () => {
  const d = desktop();
  d.go("mac");
  assert.equal(d.go("windows").gone.panels, 1);
  assert.equal(d.go("tlonix").gone.panels, 0);
});

test("what a person pinned and what they added to the bar stay through every change", () => {
  const d = desktop({ screens: 1 });
  d.go("tlonix");
  const mine = ["applications:org.kde.kate.desktop", "preferred://browser"];
  find(d.state, "org.kde.plasma.icontasks")[0].config.launchers = mine.join(",");
  const weather = d.state.panels[0].addWidget("org.kde.plasma.weather");
  for (const s of ["mac", "windows", "tlonix"]) {
    d.go(s);
    assert.equal(String(find(d.state, "org.kde.plasma.icontasks")[0].config.launchers), String(mine), s);
    assert.deepEqual(find(d.state, "org.kde.plasma.weather").map((w) => w.id), [weather.id], s);
  }
  assert.equal(String(find(desktop().go("mac"), "org.kde.plasma.icontasks")[0].config.launchers), String(LAUNCHERS));
});

test("a bar from before the roles were written down is taken as the bar, not doubled", () => {
  const d = desktop({ screens: 1 });
  d.go("tlonix");
  delete d.state.panels[0].config.TlonixRole;
  assert.equal(d.go("windows").made.panels, 0);
  assert.equal(d.state.panels.length, 1);
});

test("a dock put back by Undo, without its role, still goes with the Mac", () => {
  const d = desktop({ screens: 1 });
  d.go("mac");
  for (const p of d.state.panels) delete p.config.TlonixRole;
  assert.equal(d.go("tlonix").gone.panels, 1);
  assert.deepEqual(drawn(d.state), drawn(desktop({ screens: 1 }).go("tlonix")));
});

test("with Plasma's clock, the date is under the time in a tall bar and beside it, in a line of text, in a thin one", () => {
  const clock = (s) => find(desktop({ screens: 1, known: KDE }).go(s), "org.kde.plasma.digitalclock")[0].config;
  assert.deepEqual([clock("mac").dateDisplayFormat, clock("mac").autoFontAndSize], [1, false]);
  assert.deepEqual([clock("tlonix").dateDisplayFormat, clock("tlonix").autoFontAndSize], [0, true]);
  const d = desktop({ screens: 1, known: KDE });
  d.go("mac");
  assert.equal(find(d.go("windows"), "org.kde.plasma.digitalclock")[0].config.autoFontAndSize, true);
});

test("the first screen's bar is sent there from another one, or Plasma takes it as there already", () => {
  for (const s of STYLES) assert.match(deskScript(s), /if \(s === 0 && screenCount > 1\) p\.screen = 1;\s*p\.screen = s/);
  for (const s of STYLES) assert.deepEqual(desktop().go(s).panels.map((p) => p.screen), s === "mac" ? [0, 1, 0] : [0, 1], s);
});

test("where Tlonix's own parts are not installed, the menu is Plasma's and nothing is missing that can be there", () => {
  const names = desktop({ known: KDE }).go("tlonix").panels.flatMap((p) => p.list.map((w) => w.type));
  assert.ok(names.includes("org.kde.plasma.kickoff") && !names.includes("com.tlonix.launcher"));
  assert.ok(!names.includes("com.tlonix.playing"));
  assert.equal(find(desktop({ known: KDE }).go("tlonix"), "org.kde.plasma.kickoff")[0].config.icon, "tlonix-emblem");
});

test("the first login is the same script: the layout in the desktop package is made from here", () => {
  const file = new URL("../../distro/pkgs/desktop/look-and-feel/contents/layouts/com.tlonix.shell-layout.js", import.meta.url);
  assert.equal(readFileSync(file, "utf8"), firstLayout(), "run `npm run layout` in guide/");
  const d = desktop();
  assert.deepEqual(drawn(d.run(firstLayout())), drawn(desktop().go("tlonix")));
});

test("undo loads the panels of before and leaves the desktops alone", () => {
  const dump = `var plasma = getApiVersion(1);\nvar layout = {"desktops":[{"x":1}],"panels":[{"y":2}]};\nplasma.loadSerializedLayout(layout);\n`;
  const d = desktop({ screens: 1 });
  d.go("mac");
  const { gone, loaded } = d.run(restoreScript(dump));
  assert.equal(gone.panels, 2);
  assert.equal(JSON.stringify(loaded), JSON.stringify([{ desktops: [], panels: [{ y: 2 }] }]));
  assert.throws(() => restoreScript("something else"));
});
