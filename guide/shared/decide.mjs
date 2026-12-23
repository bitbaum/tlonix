// Ask or act: whether Virgil does a wish at once, or lays out the ways and
// waits. The window and the service share this, so a spoken "download
// SoundCloud" and a typed one get the same answer.
//
// Act when the wish is clear and easy to take back: a setting, a mood, play,
// open what is already here, undo the last thing.
// Ask when there is more than one honest way, or the change needs a password.

import { getWish, haltWish, openWish, playWish } from "./play.mjs";

const UNDO = /^(?:please |can you |could you )*(?:undo(?: the last(?: thing| change)?)?|take (?:it|that) back|put it back)(?: please)?[.!?]*$/i;

/** True when the words ask to take back the last change. */
export function undoWish(text) {
  return UNDO.test(String(text || "").trim());
}

/**
 * @typedef {{ id: string, label: string, say: string, kind: "web"|"install"|"open"|"browser"|"other" }} Choice
 * @typedef {{ kind: "ask"|"act"|"pass", action?: string, line: string, question?: string, options?: Choice[], name?: string }} Decision
 */

/**
 * Decide what to do with these words.
 * `choices` are the apps that answer a get/download wish, already looked up.
 * `here` is true when the named app is already on this computer.
 */
export function decide(text, { choices = [], here = false } = {}) {
  const t = String(text || "").trim();
  if (!t) return { kind: "pass", line: "" };

  if (undoWish(t)) return { kind: "act", action: "undo", line: "Putting the last change back." };

  const halt = haltWish(t);
  if (halt) return { kind: "act", action: halt, line: halt === "stop" ? "Stopping the music." : halt === "next" ? "Playing the next one." : "Playing again." };

  const play = playWish(t);
  if (play !== null) return { kind: "act", action: "play", name: play, line: play ? `Playing ${play}.` : "Playing music." };

  const get = getWish(t);
  if (get) {
    const options = withSomethingElse(choices, get);
    if (options.length > 2) {
      return {
        kind: "ask",
        action: "choose",
        name: get,
        line: `Asking how you want ${get}.`,
        question: `${cap(get)} can be had in more than one way. Which do you want?`,
        options,
      };
    }
    if (choices.length === 1 && choices[0].kind === "install") {
      return {
        kind: "ask",
        action: "choose",
        name: get,
        line: `Asking before installing ${choices[0].label}.`,
        question: `Install ${choices[0].label}? It is built first, then your password.`,
        options: withSomethingElse(choices, get),
      };
    }
    if (choices.length === 1 && choices[0].kind === "web") {
      return { kind: "act", action: "web", name: choices[0].id, line: `Adding ${choices[0].label} as a window of its own.` };
    }
    return { kind: "pass", line: "" };
  }

  const open = openWish(t);
  if (open) {
    if (here) return { kind: "act", action: "open", name: open, line: `Opening ${open}.` };
    const options = withSomethingElse(choices, open);
    if (choices.length > 1) {
      return {
        kind: "ask",
        action: "choose",
        name: open,
        line: `Asking how you want ${open}.`,
        question: `${cap(open)} is not here yet. How should I open it?`,
        options,
      };
    }
    return { kind: "act", action: "open", name: open, line: `Opening ${open}.` };
  }

  return { kind: "pass", line: "" };
}

function withSomethingElse(choices, name) {
  const out = choices.slice(0, 4).map((c) => ({
    id: c.id || c.attr,
    label: c.label || c.name,
    say: c.say || c.label || c.name,
    kind: c.kind || (c.web ? "web" : c.attr ? "install" : "other"),
  }));
  if (!out.some((c) => c.kind === "other")) {
    out.push({ id: "something-else", label: "Something else", say: `I want ${name} another way`, kind: "other" });
  }
  return out.slice(0, 5);
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Turn catalogue apps into the choices decide() shows. */
export function choicesFromApps(apps) {
  return (apps || []).map((a) => ({
    id: a.id || a.attr,
    attr: a.attr,
    web: a.web,
    label: a.name,
    say: a.web ? `Add ${a.name} as a window of its own` : `Install ${a.name}`,
    kind: a.web ? "web" : "install",
    summary: a.summary,
    tradeoff: a.tradeoff,
  }));
}
