// The catalogue: load it, check a value against it, and say a value in words.
// Every path into a driver goes through validate(): the model and the window
// can choose a value, never a command, a file or a key.

import { existsSync, readFileSync } from "node:fs";

const here = new URL("../catalogue.json", import.meta.url);

/** Worlds the wallpaper ships, from the site's registry or the distro copy. */
export function worldsFromRegistry() {
  const candidates = [
    new URL("../../site/worlds/registry.json", import.meta.url),
    new URL("../../distro/worlds/registry.json", import.meta.url),
  ];
  for (const url of candidates) {
    if (!existsSync(url)) continue;
    const data = JSON.parse(readFileSync(url, "utf8"));
    const worlds = Array.isArray(data) ? data : data.worlds;
    if (worlds?.length) return worlds;
  }
  return null;
}

/** Keep the World's choices in step with the registry, so a new World cannot be missed. */
function applyWorlds(data) {
  const worlds = worldsFromRegistry();
  if (!worlds) return;
  const setting = data.settings.find((s) => s.id === "world");
  if (!setting) return;
  const auto = setting.options?.find((o) => o.value === "auto") || { value: "auto", label: "A new World each day" };
  const drawn = setting.options?.find((o) => o.value === "drawn") || { value: "drawn", label: "Only the sky" };
  setting.options = [auto, ...worlds.map((w) => ({ value: w.id, label: w.name })), drawn];
}

export function loadCatalogue(path = here) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  applyWorlds(data);
  const byId = new Map();
  for (const s of data.settings) {
    if (byId.has(s.id)) throw new Error(`catalogue: ${s.id} twice`);
    s.level ??= "user";
    // Words in other languages are matched like the English ones.
    if (s.i18n) s.synonyms = [...(s.synonyms || []), ...Object.values(s.i18n).flat()];
    byId.set(s.id, s);
  }
  // Where each setting lives: a place in Virgil's window (it and its
  // neighbours) and, where there is one, the page of System Settings.
  const placeOf = new Map();
  for (const place of data.places)
    for (const id of place.settings) {
      if (!byId.has(id)) throw new Error(`catalogue: the place ${place.id} names ${id}, which is no setting`);
      if (placeOf.has(id)) throw new Error(`catalogue: ${id} is in two places`);
      placeOf.set(id, { id: place.id, name: place.name, screen: place.screens?.[id] ?? place.screen ?? null });
    }
  // The eight doors of Settings: every place stands behind exactly one.
  const behind = data.areas.flatMap((a) => a.places).sort().join();
  if (behind !== data.places.map((p) => p.id).sort().join()) throw new Error("catalogue: each place belongs in exactly one area");
  for (const a of data.areas) for (const id of a.says) if (!byId.has(id)) throw new Error(`catalogue: the area ${a.id} says ${id}, which is no setting`);
  return { ...data, byId, placeOf };
}

export class InvalidValue extends Error {}

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Check `value` for setting `s`; return the value in its canonical form or
 * throw InvalidValue. `options` are the live choices for settings whose
 * choices come from the machine (sinks, browsers, networks, time zones).
 */
export function validate(s, value, options) {
  const fail = (why) => {
    throw new InvalidValue(`${s.name}: ${why}`);
  };
  switch (s.type) {
    case "number": {
      const n = typeof value === "string" ? Number(value) : value;
      if (typeof n !== "number" || !Number.isFinite(n)) fail("needs a number");
      if (n < s.min || n > s.max) fail(`must be between ${s.min} and ${s.max}`);
      const step = s.step || 1;
      const snapped = Math.round((n - s.min) / step) * step + s.min;
      return Number(snapped.toFixed(4));
    }
    case "toggle":
      if (value === true || value === "on" || value === "true") return true;
      if (value === false || value === "off" || value === "false") return false;
      return fail("is on or off");
    case "color": {
      if (value === "scheme") return "scheme";
      if (typeof value === "string" && HEX.test(value)) return value.toUpperCase();
      const named = (s.options || []).find((o) => typeof value === "string" && o.label.toLowerCase() === value.toLowerCase());
      if (named) return named.value;
      return fail("is a colour like #E8C07A");
    }
    case "choice": {
      const list = s.options || options || [];
      const raw = typeof value === "string" && s.aliases?.[value.toLowerCase()] ? s.aliases[value.toLowerCase()] : value;
      const hit = list.find((o) => o.value === raw || String(o.value) === String(raw) || o.label?.toLowerCase?.() === String(raw).toLowerCase());
      if (!hit) fail(`is one of: ${list.slice(0, 12).map((o) => o.label ?? o.value).join(", ")}`);
      return hit.value;
    }
    case "list": {
      const arr = Array.isArray(value) ? value : String(value).split(/[\s,]+/).filter(Boolean);
      const re = new RegExp(s.pattern);
      if (!arr.length) fail("needs at least one");
      if (arr.length > (s.maxItems || 8)) fail(`takes at most ${s.maxItems}`);
      for (const v of arr) if (!re.test(v)) fail(`"${v}" is not a layout code like us or ch(fr)`);
      return arr;
    }
    case "info":
      return fail("can only be read");
    case "package": {
      if (typeof value !== "string" || !new RegExp(s.pattern).test(value) || value.includes("..") || value.endsWith(".")) {
        fail("is a package name from nixpkgs, like vlc or kdePackages.kdenlive");
      }
      return value;
    }
    default:
      return fail(`unknown type ${s.type}`);
  }
}

/** A value as a person would say it. */
export function say(s, value, options) {
  if (value === null || value === undefined) return "not set";
  switch (s.type) {
    case "toggle":
      return value ? "on" : "off";
    case "number": {
      const v = Number.isInteger(value) ? value : Number(value).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
      return s.unit ? (s.unit === "×" ? `${v}×` : s.unit === "%" ? `${v}%` : `${v} ${s.unit}`) : String(v);
    }
    case "color": {
      const o = (s.options || []).find((x) => x.value === value);
      return o ? o.label.toLowerCase() : String(value);
    }
    case "choice": {
      const o = (s.options || options || []).find((x) => String(x.value) === String(value));
      return o ? o.label : String(value);
    }
    case "list":
      return Array.isArray(value) ? value.join(", ") : String(value);
    default:
      return String(value);
  }
}

/** "Text size 10 pt → 13 pt" */
export function sayChange(s, from, to, options) {
  return `${s.name} ${say(s, from, options)} → ${say(s, to, options)}`;
}

/** The catalogue as the window and the model see it: no driver parameters, only what this machine has. */
export function publicView(cat, missing = new Set()) {
  return cat.settings.filter((s) => !missing.has(s.id)).map(({ driver, params, i18n, ...rest }) => rest);
}
