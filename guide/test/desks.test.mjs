// The desktop's shapes: what the scripts for Plasma say, and that undoing
// one puts back the panels and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { BUTTONS, deskScript, restoreScript, STYLES } from "../server/desks.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";

/** A Plasma of two screens that writes down which panels a script makes. */
function shell(script, knownWidgetTypes = ["com.tlonix.launcher", "com.tlonix.notices", "com.tlonix.playing"]) {
  const made = [];
  let removed = 0;
  class Panel {
    widgets = [];
    constructor() {
      made.push(this);
    }
    addWidget(name) {
      const w = { name, config: {}, writeConfig: (k, v) => (w.config[k] = v), reloadConfig() {} };
      this.widgets.push(w);
      return w;
    }
  }
  const loaded = [];
  runInNewContext(script, { Panel, gridUnit: 18, screenCount: 2, knownWidgetTypes, print() {}, panels: () => [{ remove: () => removed++ }], getApiVersion: () => ({ loadSerializedLayout: (l) => loaded.push(l) }) });
  return { made, removed, loaded };
}

test("each choice in the catalogue is a layout, with window buttons on both or one side", () => {
  assert.deepEqual(loadCatalogue().byId.get("deskStyle").options.map((o) => o.value), STYLES);
  for (const s of STYLES) assert.equal([...(BUTTONS[s].left + BUTTONS[s].right)].sort().join(""), "AIX", s);
  assert.throws(() => deskScript("constructor"));
});

test("Tlonix's bar, a Mac's and Windows' taskbar are on every screen, a dock on one; the old panels go", () => {
  const places = (s) => shell(deskScript(s)).made.map((p) => p.location);
  assert.deepEqual(places("tlonix"), ["bottom", "bottom"]);
  // Every window can be put away from any screen: a film may fill the first one.
  for (const p of shell(deskScript("tlonix")).made) assert.ok(p.widgets.some((w) => w.name === "org.kde.plasma.showdesktop"));
  assert.deepEqual(places("mac"), ["top", "top", "bottom"]);
  assert.deepEqual(places("windows"), ["bottom", "bottom"]);
  for (const s of STYLES) {
    const { made, removed } = shell(deskScript(s));
    assert.equal(removed, 1);
    const names = made.flatMap((p) => p.widgets.map((w) => w.name.split(".").pop()));
    for (const w of ["launcher", "playing", "icontasks", "systemtray", "digitalclock"]) assert.ok(names.includes(w), `${s}: ${w}`);
  }
});

test("the first screen's bar is sent there from another one, or Plasma takes it as there already", () => {
  for (const s of STYLES) assert.match(deskScript(s), /if\(s===0&&screenCount>1\)p\.screen=1;p\.screen=s/);
  for (const s of STYLES) assert.deepEqual(shell(deskScript(s)).made.map((p) => p.screen), s === "mac" ? [0, 1, 0] : [0, 1], s);
});

test("where Tlonix's launcher is not installed, the menu is Plasma's", () => {
  const names = shell(deskScript("tlonix"), []).made.flatMap((p) => p.widgets.map((w) => w.name));
  assert.ok(names.includes("org.kde.plasma.kickoff") && !names.includes("com.tlonix.launcher"));
  assert.ok(!names.includes("com.tlonix.playing"));
});

test("undo loads the panels of before and leaves the desktops alone", () => {
  const dump = `var plasma = getApiVersion(1);\nvar layout = {"desktops":[{"x":1}],"panels":[{"y":2}]};\nplasma.loadSerializedLayout(layout);\n`;
  const { removed, loaded } = shell(restoreScript(dump));
  assert.equal(removed, 1);
  assert.equal(JSON.stringify(loaded), JSON.stringify([{ desktops: [], panels: [{ y: 2 }] }]));
  assert.throws(() => restoreScript("something else"));
});
