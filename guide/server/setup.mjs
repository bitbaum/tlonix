// The setup that suits this computer: what the machine is, read by fixed code,
// and what that suggests, by fixed rules. No model is asked and nothing about
// the machine leaves it, so it works on a computer with neither a network nor
// a model, and the same computer always gets the same answer.

import { readdir, readFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { machine } from "./speech.mjs";

const GB = 1e9;
const size = (n) => (n >= GB ? `${(n / GB).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
// Memory as it is sold: a computer with 16 GB reports a little less.
const sold = (n) => [2, 3, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128].find((x) => n <= x * 2 ** 30) ?? Math.round(n / 2 ** 30);

/** A battery whose charging can be limited: the limit now, or null when there is none to set. */
async function chargeLimit(sysfs = "/sys/class/power_supply") {
  for (const d of await readdir(sysfs).catch(() => [])) {
    if (!d.startsWith("BAT")) continue;
    const n = Number(await readFile(join(sysfs, d, "charge_control_end_threshold"), "utf8").catch(() => NaN));
    if (Number.isFinite(n)) return n || 100;
  }
  return null;
}

/** What the computer is. */
export async function facts({ dir, sysfs, look = machine }) {
  return { ...(await look(dir)), threads: cpus().length, chargeLimit: await chargeLimit(sysfs) };
}

/** One line a person can check against what they know of their computer. */
export function inWords(pc) {
  return `${sold(pc.memory)} GB of memory, a processor with ${pc.threads} threads, ${size(pc.free)} free on the disk.`;
}

/**
 * What suits it. `have`: speech (Speech.view()), settings (tlonix.json, or null
 * where Virgil cannot change the system), think (Thinking.view()) and thinking
 * (is there a model that answers already).
 * Each: what it does, why here, and whether it is ticked to begin with.
 */
export function suggest(pc, { speech, settings, think, thinking }) {
  const out = [];
  if (settings && !settings.light && (pc.memory < 4.5 * GB || pc.threads <= 2)) {
    out.push({ id: "light", name: "The lighter desktop", why: `No animations and no background indexing: ${pc.memory < 4.5 * GB ? "this computer has little memory" : "this processor is a small one"}.`, on: true });
  }
  if (speech && !speech.now && !speech.job) {
    const m = speech.models.find((x) => x.id === speech.best);
    if (m) out.push({ id: "speech", model: m.id, name: `Speak to Virgil: ${m.name}`, why: `The best of the three for this computer. Downloads ${size(m.download)}, takes ${size(m.disk)}. What you say stays here.`, on: !pc.metered });
    else out.push({ id: "online", name: "Speak to Virgil online", why: "The speech models do not fit this computer. A key of your own takes no space, and sends what you say to that company.", on: false, open: "speech" });
  }
  const mind = !thinking && think && !think.job && pc.threads >= 4 ? think.models.find((x) => x.id === think.best) : null;
  if (mind && !mind.here && pc.free > mind.disk + 10 * GB) {
    out.push({ id: "think", model: mind.id, name: "Understand your own words", why: `A small AI model on this computer, for wishes Virgil does not know by name. Downloads ${size(mind.download)}, takes ${size(mind.disk)}. In our test it got ${mind.right} of ${mind.of} right; harder ones need an online model.`, on: !pc.metered && mind.right * 2 > mind.of }); // one that is mostly wrong is there to be ticked, not ticked
  }
  if (settings && settings.chargeLimit === undefined && pc.chargeLimit !== null && pc.chargeLimit > 90) {
    out.push({ id: "chargeLimit", name: "Stop charging at 80%", why: "A battery that is not kept full lasts more years. Lift it before a long day away from power.", on: true });
  }
  return out;
}

/** The parts that are changes to the system, as the one change they become. */
export function systemPart(ids) {
  const next = {};
  if (ids.includes("light")) next.light = true;
  if (ids.includes("localModel")) next.localModel = true;
  if (ids.includes("chargeLimit")) next.chargeLimit = 80;
  return Object.keys(next).length ? next : null;
}

/** Said once for each set of suggestions: again only when the computer, or what it has, has changed. */
export function setupOffer(items) {
  const worth = items.filter((i) => !i.open);
  if (!worth.length) return [];
  return [{ id: `setup:${worth.map((i) => i.id).join("+")}`, text: `I looked at this computer. ${worth.length === 1 ? "One thing would suit it." : `${worth.length} things would suit it.`}`, ask: "", open: "setup" }];
}
