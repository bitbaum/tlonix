// The reply never contradicts what was done. The model writes the mood; the
// facts come from the change set the tools actually applied. Any sentence of
// the model's that says a setting went the other way ("I dimmed the screen"
// while brightness went 30% → 35%), was switched the wrong way, or names a
// value that was not set is dropped, and the true change is stated instead.

import { direction, normalise } from "../../shared/match.mjs";
import { say } from "../catalogue.mjs";

const STOP = new Set(["the", "a", "an", "my", "your", "to", "it", "is", "of", "on", "in", "for", "and", "this", "that", "i", "ive", "bit", "little"]);
const stem = (w) => w.replace(/(ing|ed|es|s)$/, "").replace(/([b-df-hj-np-tv-z])\1$/, "$1");
const NEAR = 4;

function tokens(text) {
  // A full stop ends a sentence, not a word: "bigger." is "bigger", "40%." is 40.
  return normalise(text)
    .split(" ")
    .map((w) => w.replace(/\.+$/, ""))
    .filter(Boolean);
}

/** Where in the sentence a setting is named: token indexes, or [] if it is not. */
export function mentions(setting, toks) {
  const stems = toks.map(stem);
  const hits = new Set();
  for (const phrase of [setting.name, ...(setting.synonyms || [])]) {
    const words = tokens(phrase).filter((w) => !STOP.has(w));
    if (!words.length) continue;
    const at = words.map((w) => stems.indexOf(stem(w)));
    if (at.every((i) => i >= 0)) at.forEach((i) => hits.add(i));
  }
  return [...hits];
}

const near = (toks, at) => toks.filter((_, i) => at.some((j) => Math.abs(i - j) <= NEAR));
const ON = /^(on|enabled)$/;
const OFF = /^(off|disabled)$/;

/** Why this sentence misstates the change, or null if it does not. */
export function contradiction(sentence, change) {
  const { setting: s, from, to } = change;
  const toks = tokens(sentence);
  const at = mentions(s, toks);
  if (!at.length) return null;
  const close = near(toks, at);
  if (s.type === "number" && typeof from === "number" && typeof to === "number" && from !== to) {
    const moved = Math.sign(to - from);
    const said = close.map((w) => direction(w)).filter(Boolean);
    if (said.length && !said.includes(moved)) return "direction";
    const numbers = close.map((w) => Number(w.replace(/%$/, ""))).filter((n) => Number.isFinite(n));
    if (numbers.length && !numbers.some((n) => Math.abs(n - to) < 1e-9)) return "value";
  }
  if (s.type === "toggle" && from !== to) {
    if (close.some((w) => ON.test(w)) && to !== true) return "switched";
    if (close.some((w) => OFF.test(w)) && to !== false) return "switched";
  }
  return null;
}

function sentences(text) {
  return String(text)
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** The applied changes as one plain line: "Screen brightness 30% → 35%; Night light off → on." */
export function facts(changes) {
  if (!changes.length) return "";
  return `${changes.map((c) => `${c.setting.name} ${say(c.setting, c.from)} → ${say(c.setting, c.to)}`).join("; ")}.`;
}

/**
 * The reply to show: the model's words minus any sentence that contradicts
 * the change set, then the change set itself. changes: [{ setting, from, to }].
 */
export function honestReply(text, changes) {
  if (!changes.length) return { text: String(text || "").trim(), dropped: [] };
  const kept = [];
  const dropped = [];
  for (const sentence of sentences(text)) {
    const wrong = changes.map((c) => contradiction(sentence, c)).find(Boolean);
    if (wrong) dropped.push({ sentence, why: wrong });
    else kept.push(sentence);
  }
  const mood = kept.join(" ");
  return { text: [mood, facts(changes)].filter(Boolean).join("\n\n"), dropped };
}
