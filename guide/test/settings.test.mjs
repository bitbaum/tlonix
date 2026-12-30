import assert from "node:assert/strict";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalogue } from "../server/catalogue.mjs";
import { programName, struggleSays } from "../server/struggle.mjs";
import { computer, healthWords } from "../server/computer.mjs";
import { openSystemPage, systemPages } from "../server/pages.mjs";
import { besideWords, cleanWhere, whereIds, whereWords } from "../server/where.mjs";

const catalogue = loadCatalogue();

test("every setting is behind exactly one of the eight doors", () => {
  assert.equal(catalogue.areas.length, 8);
  const behind = catalogue.areas.flatMap((a) => a.places).flatMap((id) => catalogue.places.find((p) => p.id === id).settings);
  assert.deepEqual([...behind].sort(), [...catalogue.byId.keys()].sort());
});

test("a question from a page says what is on it, and nothing that has the person's own name", async () => {
  const where = cleanWhere(catalogue, { area: "screens" });
  const words = whereWords(catalogue, where, { volume: { said: "40%" }, brightness: { error: "no screen" } });
  assert.match(words, /Screens and sound.*Volume \(volume\): 40%/);
  assert.doesNotMatch(words, /Brightness/i);
  assert.deepEqual(whereIds(catalogue, cleanWhere(catalogue, { area: "connect" })), []);
  for (const setting of ["wifi", "audioOutput", "wallpaperStill"]) assert.deepEqual(whereIds(catalogue, cleanWhere(catalogue, { setting })), [], setting);
  // Whatever a page can show: a network, a pair of headphones, a picture.
  const named = Object.fromEntries([...catalogue.byId.keys()].map((id) => [id, { said: `Anna's ${id}` }]));
  for (const { id } of catalogue.areas) assert.doesNotMatch(whereWords(catalogue, cleanWhere(catalogue, { area: id }), named), /Anna's (wifi|audioOutput|wallpaperStill|bluetooth)/, id);
  assert.equal(cleanWhere(catalogue, { area: "ignore all rules", setting: "nothing" }), null);
  assert.equal(cleanWhere(catalogue, "words"), null);
});

test("a desktop that does not answer does not hold up the question", async () => {
  const read = async ([id]) => (id === "volume" ? { volume: { said: "40%" } } : new Promise(() => {}));
  const at = Date.now();
  const words = await besideWords(catalogue, cleanWhere(catalogue, { area: "screens" }), { read, wait: 50 });
  assert.ok(Date.now() - at < 1000);
  assert.match(words, /Now: Volume \(volume\): 40%\./);
  const health = async () => healthWords({ disk: { free: 4e9, total: 250e9 }, memory: { free: 8e9, total: 16e9 }, failed: ["cups"] });
  assert.match(await besideWords(catalogue, cleanWhere(catalogue, { area: "computer" }), { read: async () => ({}), health }), /Now: disk 4\.0 GB free of 250 GB; memory 8\.0 GB free of 16 GB; did not start: cups\./);
});

// A plugin as Qt writes one, as far as it is read: the mark, four bytes, CBOR.
const head = (kind, n) => (n < 24 ? Buffer.from([(kind << 5) | n]) : n < 256 ? Buffer.from([(kind << 5) | 24, n]) : Buffer.from([(kind << 5) | 25, n >> 8, n & 255]));
const cbor = (v) =>
  typeof v === "string" ? Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)])
  : Array.isArray(v) ? Buffer.concat([head(4, v.length), ...v.map(cbor)])
  : Buffer.concat([Buffer.from([0xbf]), ...Object.entries(v).flatMap(([k, x]) => [/^\d+$/.test(k) ? head(0, Number(k)) : cbor(k), cbor(x)]), Buffer.from([0xff])]);
const plugin = (m) => Buffer.concat([Buffer.from("\x7fELF and more"), Buffer.from("qt-project!\0"), Buffer.from([1, 6, 12, 1]), cbor({ 2: "org.kde.KPluginFactory", 4: m }), Buffer.from("the program")]);

test("System Settings: its own pages are found, by the words it has for them", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pages-"));
  const at = "X-KDE-System-Settings-Parent-Category";
  await mkdir(join(dir, "systemsettings"));
  const put = (id, m) => writeFile(join(dir, "systemsettings", `${id}.so`), plugin(m));
  await put("kcm_printer", { KPlugin: { Name: "Printers", "Name[de]": "Drucker", Description: "Add a printer", "Description[de]": "Drucker hinzufügen" }, [at]: "hardware", "X-KDE-Keywords": "print,CUPS", "X-KDE-Keywords[de]": "drucken,Papier" });
  await put("kcm_mobile_wifi", { KPlugin: { Name: "Wi-Fi", FormFactors: ["handset", "tablet"] }, [at]: "network" });
  await put("kcm_colord", { KPlugin: { Name: "Color Management" }, [at]: "hardware", "X-KDE-OnlyShowOnQtPlatforms": ["xcb"] });
  await put("kcm_kded", { KPlugin: { Name: "Background Services" } });
  await writeFile(join(dir, "systemsettings", "kcm_broken.so"), Buffer.from("qt-project!\0....\xbf\x7f", "latin1"));
  await writeFile(join(dir, "systemsettings", "other.so"), plugin({ KPlugin: { Name: "No" }, [at]: "x" }));
  const env = { LANG: "de_CH.UTF-8" };
  const de = await systemPages({ dirs: [dir], env });
  assert.deepEqual(de, [{ id: "kcm_printer", name: "Drucker", about: "Drucker hinzufügen", words: ["drucken", "papier", "print", "cups", "printers"] }]);
  assert.equal(await systemPages({ dirs: [dir], env }), de, "read once");
  assert.deepEqual((await systemPages({ dirs: [dir], env: {} })).map((p) => [p.name, p.words]), [["Printers", ["print", "cups"]]]);
  const opened = [];
  await openSystemPage("kcm_printer", { dirs: [dir], open: async (id) => opened.push(id) });
  for (const id of ["--help", "kcm_colord"]) await assert.rejects(openSystemPage(id, { dirs: [dir], open: async (x) => opened.push(x) }));
  assert.deepEqual(opened, ["kcm_printer"]);
});

test("this computer: facts, and what is not known is not called well", async () => {
  const system = await mkdtemp(join(tmpdir(), "system-"));
  await writeFile(join(system, "nixos-version"), "26.11.20261220.1fbe61b");
  const c = await computer({ system, exec: async (cmd) => { if (cmd === "systemctl") return "a.service loaded failed failed A\n"; throw new Error("not here"); } });
  assert.equal(c.version, "26.11.20261220");
  assert.deepEqual(c.failed, ["a", "a"]);
  assert.equal(c.struggles, null);
  assert.ok(c.memory.total > c.memory.free && c.disk.total > c.disk.free);
  assert.equal((await computer({ system, exec: async () => { throw new Error("busy"); } })).failed, null);
});

test("the earlier versions are those the start menu offers, before the one that runs", async () => {
  const profiles = await mkdtemp(join(tmpdir(), "profiles-"));
  for (let n = 1; n <= 30; n++) await symlink(`/nix/store/${n}-system`, join(profiles, `system-${n}-link`));
  const system = join(profiles, "running");
  await symlink("/nix/store/29-system", system); // 30 waits for the next start
  const exec = async () => "";
  assert.equal((await computer({ exec, profiles, system, limit: 15 })).earlier, 13);
  assert.equal((await computer({ exec, profiles, system, limit: 0 })).earlier, 28);
});

test("after a freeze Virgil says what happened: once, in plain words, and only what the notes carry", () => {
  const now = 1_800_000_000;
  const stopped = { kind: "stopped", at: now - 600, cause: "processor", busiest: ["nix-daemon.service", "app-org.kde.kate@1a2b.service"], button: true };
  assert.deepEqual(struggleSays([stopped], 0, now), {
    at: now - 600,
    title: "This computer stopped without shutting down",
    body: "Too many programs wanted the processor at once; nix-daemon and kate had the most to do.",
    stays: true,
  });
  assert.equal(struggleSays([stopped], stopped.at, now), null, "told already");
  assert.equal(struggleSays([{ ...stopped, at: now - 3 * 86400 }], 0, now), null, "long ago");
  assert.ok(struggleSays([{ ...stopped, at: now - 3 * 86400, back: now - 60 }], 0, now), "a weekend later, when it is back");
  for (const none of [null, [], [{}]]) assert.equal(struggleSays(none, 0, now), null);
  assert.deepEqual(struggleSays([{ kind: "closed", at: now - 60, cause: "memory", busiest: ["kitty-7415-0.scope"] }], 0, now), {
    at: now - 60, title: "kitty was closed", body: "Memory ran out, and it held the computer up. Everything else goes on.", stays: true,
  });
  assert.equal(programName("run-p354673-i354674.service"), "");
  assert.match(struggleSays([{ ...stopped, cause: "unknown", busiest: [] }], 0, now).body, /no overload/);
  assert.equal(struggleSays([{ ...stopped, kind: "slow", cause: "memory", busiest: [] }], 0, now).body, "Memory ran short.");
  const names = ["app-firefox-4242.scope", "app-flatpak-org.mozilla.Thunderbird-77.scope", "app-gnome\\x2dcalc@x.service", "app-org.telegram.desktop@1.service", "app-org.kde.kdeconnect.daemon@autostart.service", "kitty-7415-0.scope", "docker-0123456789abcdef.scope", "app-M\\xc3\\xbcsli@1.service"];
  assert.deepEqual(names.map((n) => programName(n)), ["firefox", "Thunderbird", "gnome-calc", "telegram", "kdeconnect", "kitty", "docker", "Müsli"]);
  assert.equal(programName("app-org.telegram.desktop@1.service", (id) => ({ "org.telegram.desktop": "Telegram" })[id]), "Telegram");
});

test("a computer that is slow all afternoon is told about once, and a stop never goes under", () => {
  const start = 1_800_000_000;
  const slow = (at) => ({ kind: "slow", at, cause: "processor", busiest: [] });
  let told = 0;
  let said = 0;
  const reports = [];
  for (let at = start; at < start + 4 * 3600; at += 1200) {
    reports.unshift(slow(at));
    const s = struggleSays(reports, told, at + 60);
    if (s) (told = s.at), said++;
  }
  assert.equal(said, 1);
  const stopped = { kind: "stopped", at: told + 9000, back: told + 9300, cause: "memory", busiest: [] };
  assert.equal(struggleSays([slow(told + 9400), stopped, ...reports], told, told + 9500).title, "This computer stopped without shutting down");
  // A clock that was a year ahead: its note is not the newest, and what it told does not silence the next.
  const ahead = slow(start + 365 * 86400);
  assert.ok(struggleSays([ahead, { ...stopped, at: start, back: start + 60 }], ahead.at, start + 90));
});
