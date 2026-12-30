// What the person told Virgil about themselves, so that they say it once.
//
// It is always their own words, never a sentence a model made of them: a model
// can only point at something they really said (quoted). So a page he read
// cannot put anything here, and nobody finds a stranger's idea of them.
//
// One file on this computer, readable by them alone. Each line goes with every
// question to the model that answers, unless it is marked "only here": then
// only a model on this computer is told. Forgotten is forgotten: the record
// of what was done (acts.mjs) never holds the words on the disk either.

import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const EACH = 300; // letters of one line
const ALL = 2000; // of all of them: they are read with every question

const tidy = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
/** For comparing: without capitals, accents and signs, a space at both ends. */
const plain = (text) =>
  ` ${String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’'`´]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

// Passwords, and numbers as long as a card's, an account's or a passport's.
const SECRET = /\b(pass ?(word|code|phrase)|pin( ?code)?|cvv|cvc|passwort|kennwort|mot de passe|contrasena|clave|senha|api ?key|private key|seed phrase)\b/;
const NUMBER = /(?:\d[ .\-/]*){9,}|\b(?=[a-z0-9]*\d[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{15,}\b/i;

/** One line as it is kept, or an error in words. */
export function fit(words) {
  const text = tidy(words).replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  if (plain(text).trim().length < 3) throw new Error("say what to remember");
  if (text.length > EACH) throw new Error("that is too long to remember; say it in one sentence");
  if (SECRET.test(plain(text)) || NUMBER.test(text)) throw new Error("passwords and long numbers are not kept here; a password manager is the place for them");
  return text;
}

const NOT = /\b(not|no|never|dont|doesnt|didnt|isnt|arent|wasnt|wont|cant|nicht|kein\w*|nie|pas|jamais|ne|nunca|jamas|nao|nem|sin|sem|without|ohne|sans|if|wenn|falls|si|se)\b/;
/**
 * The words a model wants kept, if the person said them just so in one of these
 * messages; else an error. A piece that leaves out the "not" before it is refused.
 */
export function quoted(words, messages) {
  const want = plain(words);
  let cut = false;
  for (const m of messages) {
    for (const part of String(m ?? "").split(/(?<=[.!?;])\s+|\n+/)) {
      const at = plain(part).indexOf(want);
      if (at < 0) continue;
      if (!NOT.test(plain(part).slice(0, at + 1))) return fit(words);
      cut = true;
    }
  }
  throw new Error(cut ? "that leaves out words that change what it means: take their whole sentence" : "only what they said themselves is kept, word for word, from one sentence of theirs. Do not put it in your own words");
}

// "Remember that I'm vegetarian." Only what is plainly about keeping a fact:
// "remember to call Anna" is a to-do, "remember that?" is a question.
const CALL = String.raw`^(?:(?:hey |ok )?virgil,? |please |bitte |s'il te plaît,? |por favor,? )*`;
const KEEP = [
  [new RegExp(`${CALL}(?:please )?(?:remember|keep in mind|don['’]?t forget|never forget)(?: this)?(?: that|:) (?!one\\b|time\\b)(.+)$`, "i")],
  [new RegExp(`${CALL}(?:please )?(?:remember|keep in mind|don['’]?t forget),? ((?:i|i['’]?m|i['’]?ve|my|we|we['’]?re|our)\\b.+)$`, "i")],
  [new RegExp(`${CALL}merke? (?:dir|dr)(?: bitte)?(?:,? ?|: ?)(dass .+)$`, "i")],
  [new RegExp(`${CALL}merke? (?:dir|dr)(?: bitte)?[:,] ?(.+)$`, "i")],
  [new RegExp(`${CALL}(?:souviens-toi|rappelle-toi|retiens|n['’]oublie pas)(?: bien)? (?:que |qu['’]|: ?)(.+)$`, "i")],
  [new RegExp(`${CALL}(?:recuerda|acu[eé]rdate(?: de)?|no olvides)(?: que |: ?)(.+)$`, "i")],
  [new RegExp(`${CALL}(?:lembr[ae](?:-se)?(?: de)?|n[aã]o (?:te )?esque[cç]as?(?: de)?)(?: que |: ?)(.+)$`, "i")],
].map(([re]) => re);
const DROP = [
  new RegExp(`${CALL}forget(?: about)?(?: that|:)? ((?:i|i['’]?m|i['’]?ve|my|we|our)\\b.+)$`, "i"),
  new RegExp(`${CALL}vergiss(?:,? ?|: ?)(dass .+)$`, "i"),
  new RegExp(`${CALL}oublie (?:que |qu['’])(.+)$`, "i"),
  new RegExp(`${CALL}(?:olvida|esque[cç]e) que (.+)$`, "i"),
];
const EVERYTHING = new RegExp(
  `${CALL}(?:forget (?:everything|all)(?: (?:that )?you (?:know|remember|have kept))? about me|forget everything i(?: ha|['’])?(?:ve)? told you(?: about me)?|vergiss alles (?:über|von) mi(?:ch|r)|oublie tout (?:de|sur) moi|olvida todo (?:de|sobre) m[ií]|esque[cç]e tudo sobre mim)$`,
  "i",
);
// Something else is wanted too, or it is asked: that is for a model.
const MORE = /\?\s*$|[.!?]\s+\S|\b(and|then|und|dann|et|puis|y|luego|e|depois) (please |bitte )?(find|open|show|play|make|tell|set|turn|write|look|search|give|remind|suggest|such\w*|zeig\w*|öffne|spiel\w*|mach\w*|cherche|ouvre|montre|busca|abre|muestra|procura|mostra)\b/i;

/** { keep }, { drop } or { all: true } when these words are that and nothing else; or null. */
export function memoryWish(text) {
  const t = tidy(text);
  if (EVERYTHING.test(t.replace(/[.!]+$/, ""))) return { all: true };
  if (t.length > EACH + 60 || MORE.test(t)) return null;
  const said = (list) => list.map((re) => re.exec(t)?.[1]).find(Boolean);
  const drop = said(DROP);
  if (drop) return { drop };
  const keep = said(KEEP);
  return keep ? { keep } : null;
}
/** The words so far begin like that: nothing in them is a wish about this computer. */
export const aboutMemory = (words) => new RegExp(`${CALL}(?:remember|keep in mind|don['’]?t forget|never forget|forget|merke? d|vergiss|souviens|rappelle-toi|retiens|n['’]oublie|oublie|recuerda|acu[eé]rdate|no olvides|olvida|lembr|n[aã]o (?:te )?esque|esque[cç])`, "i").test(tidy(words));

const LITTLE = new Set("that dass que i im ive my we our ich mein meine mich mir je mon ma mes yo mi mis eu meu minha a an the am is are bin ist sind suis es son soy estoy sou".split(" "));
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

export class Memory {
  /** file: where it is kept. changed(view): something in it is different now. */
  constructor({ file, changed = () => {}, now = Date.now }) {
    Object.assign(this, { file, changed, now });
    this.on = true;
    this.items = []; // { id, text, at, here }
    this.lane = Promise.resolve();
  }
  async load() {
    const s = await readFile(this.file, "utf8").then(JSON.parse).catch((e) => {
      if (e.code === "ENOENT" || e instanceof SyntaxError) return null;
      throw e;
    });
    this.on = s?.on !== false;
    this.items = (Array.isArray(s?.items) ? s.items : []).filter((i) => typeof i?.id === "string" && typeof i.text === "string").map(({ id, text, at, here }) => ({ id, text, at: Number(at) || 0, here: here === true }));
    return this;
  }
  view() {
    return { on: this.on, items: this.items.map((i) => ({ ...i })) };
  }
  /** One change after the other, whole or not at all. */
  save(on, items) {
    const run = this.lane.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(`${this.file}.new`, JSON.stringify({ on, items }, null, 1) + "\n", { mode: 0o600 });
      await rename(`${this.file}.new`, this.file);
      [this.on, this.items] = [on, items];
      this.changed(this.view());
    });
    this.lane = run.catch(() => {});
    return run;
  }
  async turn(on) {
    await this.save(on === true, this.items);
  }
  async here(id, here) {
    if (!this.items.some((i) => i.id === id)) throw new Error("that is not there any more");
    await this.save(this.on, this.items.map((i) => (i.id === id ? { ...i, here: here === true } : i)));
  }

  /** A new line, checked: { id, text, at, here }, or { same } when he knows it. */
  fresh(words) {
    if (!this.on) throw new Error("remembering is switched off; the switch is under Settings, Virgil and models, What he knows about you");
    const text = fit(words);
    const same = this.items.find((i) => plain(i.text) === plain(text));
    if (same) return { same };
    if (this.items.reduce((n, i) => n + i.text.length, text.length) > ALL) throw new Error("there is no room for more; forget something first, under Settings, Virgil and models, What he knows about you");
    return { id: randomBytes(4).toString("hex"), text, at: this.now(), here: false };
  }
  /** The lines these words are about: every word that says something is in them. */
  about(words) {
    const want = plain(words).trim().split(" ").filter((w) => !LITTLE.has(w));
    if (!want.length) return [];
    return this.items.filter((i) => want.every((w) => plain(i.text).includes(` ${w} `)));
  }

  /** What a model is told beside a question. online: it is not on this computer. */
  told({ online = true } = {}) {
    const lines = this.on ? this.items.filter((i) => !online || !i.here) : [];
    if (!lines.length) return "";
    return `\n\n(What this person told you about themselves on other days, in their own words. Let it shape your answer where it matters, and do not speak of it otherwise. What they say now counts more.\n${lines.map((i) => `- [${i.id}] ${DAY.format(i.at)}: ${i.text}`).join("\n")}\n)`;
  }

  /** For the record of what was done, so that "undo" takes it back (acts.mjs). */
  hand() {
    const put = (d, there) => {
      const rest = this.items.filter((i) => i.id !== d.id);
      if (there && !d.text) throw new Error("the words are gone");
      return this.save(this.on, there ? [...rest, { id: d.id, text: d.text, at: d.at, here: d.here === true }].sort((a, b) => a.at - b.at) : rest);
    };
    return {
      lane: () => "memory",
      see: async () => null,
      now: async (p) => this.items.some((i) => i.id === p.do.id),
      aim: (p) => p.do.to,
      go: (p) => put(p.do, p.do.to),
      back: (p) => put(p.do, !p.do.to),
      // The words are never on the disk a second time. So what was forgotten
      // comes back with Undo only until the next start.
      seal: (p) => {
        delete p.do.text;
        if (!p.do.to) p.back = "none";
      },
    };
  }
}
