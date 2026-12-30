// "play some jazz", "stop the music", "open SoundCloud": words that need no
// model. Read here, by the window and by the service, so they act at once.

const PLAY = /^(?:please |can you |could you |(?:hey |ok )?virgil,? )*(?:play|put on)(?: me)?(?: some| a bit of| a little)?\s+(.+?)(?: (?:for me|for us|please|now))*[.!?]*$/i;
const HALT = /^(?:please )?(stop|pause|quiet|resume|continue|next)(?: playing)?(?: (?:the |this )?(?:music|radio|song|station|playing|it))?(?: please)?[.!?]*$/i;
const OPEN = /^(?:please |can you |could you )*(?:open|start|launch)(?: up)?(?: the| my)? (.+?)(?: app)?(?: please)?[.!?]*$/i;
// A new piece, not one that exists: "make me something dark", "compose a sad piano piece".
const MAKE = /^(?:please |can you |could you |hey virgil,? )*(?:make|write|compose|create)(?: me| us)?\s+(.+?)(?: please)?[.!?]*$/i;
const PIECE = /\b(music|songs?|tunes?|tracks?|melod(?:y|ies)|beats?|piece of music|(?:piano|cello|violin|ambient) piece)\b/i;
const GET = /^(?:please |can you |could you )*(?:get|install|download)(?: me)?(?: the)? (.+?)(?: app)?(?: please)?[.!?]*$/i;
// "play chess", "play a video": not something to listen to.
const NOT_SOUND = /\b(games?|chess|videos?|movies?|films?|with|against|solitaire|minesweeper)\b/i;

/** What to play, "" for "just music", or null when the words are not that. */
export function playWish(text) {
  const m = PLAY.exec(String(text).trim());
  if (!m || NOT_SOUND.test(m[1])) return null;
  const what = ` ${m[1]} `
    .replace(/^ (?:(?:the|a|an|some|something|any|anything) )+/i, " ")
    .replace(/ (?:(?:music|songs?|radio|tunes?|stations?) )+$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
  return what;
}

// "print", "set up a printer", "my printer", and the same in the languages Virgil knows settings in.
const PRINT = /^(?:please |can you |could you |how (?:do|can) i |i (?:want|need|would like) to )*(?:print(?: (?:this|it|something|a (?:page|document|file|letter)))?|(?:(?:set ?up|add|find|connect|install|get|use) )?(?:a |an |the |my |new )*print(?:ers?|ing)|drucker(?: einrichten)?|drucken|(?:une )?imprimante|imprimer|(?:una )?impresora|(?:uma )?impressora|imprimir)(?: please)?[.!?]*$/i;

/** Whether the words are about printing at all: finding a printer, not which paper. */
export function printWish(text) {
  return PRINT.test(String(text).trim());
}

/** The feeling to write a new piece from, or null when the words are not that. */
export function makeWish(text) {
  const t = String(text).trim();
  const m = MAKE.exec(t);
  if (!m || NOT_SOUND.test(m[1].replace(/\bwith\b/gi, " "))) return null;
  if (!PIECE.test(m[1]) && !/^(?:please |can you |could you |hey virgil,? )*(?:make|write|compose|create) (?:me|us) something\b(?! to\b)/i.test(t)) return null;
  return m[1].replace(/^(?:(?:a|an|some|something|new) )+/i, "").trim();
}

const WHAT = /^(?:(?:hey |ok )?virgil,? )?(?:what(?:['’]?s| is) (?:playing|this (?:song|music|station|track))|what (?:song|music|station|track) is this|who(?:['’]?s| is) (?:playing|singing)|who is (?:this|that) (?:playing|singing)|was (?:läuft|spielt)(?: da| gerade)*|wer (?:singt|spielt)(?: da| gerade)*|qui (?:chante|joue)|quelle est cette (?:chanson|musique)|qu[eé] (?:suena|canci[oó]n es)|qui[eé]n canta|quem (?:canta|est[aá] cantando)|que m[uú]sica [eé] essa)[ .?!]*$/i;

/** "What's playing?", which needs no model. */
export function asksPlaying(text) {
  return WHAT.test(String(text).trim());
}

const LEAD = String.raw`^(?:(?:please|bitte|hey|ok|virgil),? )*(?:(?:play|put on|spiel|mets|pon|toca|now|jetzt)(?: me| mir| moi)? )?(?:something |some |etwas |was |quelque chose de |algo )?(?:a bit |a little |much |ein bisschen |un peu |un poco |um pouco )?`;
const TAIL = String.raw`(?: music| musik| musique| música)?(?: please| bitte| now| instead)?[.!?]*$`;
const MORE = [
  ["calm", new RegExp(`${LEAD}(?:calmer|more calm|more relaxed|more relaxing|softer|gentler|ruhiger(?:es|e)?|sanfter(?:es|e)?|plus calme|plus doux|más tranquil[oa]|más suave|mais calm[oa]|mais suave)${TAIL}`, "iu")],
  ["lively", new RegExp(`${LEAD}(?:livelier|more lively|faster|more upbeat|more energetic|with more energy|schneller(?:es|e)?|lebhafter(?:es|e)?|plus rythmée?|plus vive?|más animad[oa]|más movid[oa]|mais animad[oa]|mais agitad[oa])${TAIL}`, "iu")],
  ["like", new RegExp(`${LEAD}(?:more (?:like|of) (?:this|that|it)|(?:similar|something similar)|like this|mehr (?:davon|so etwas|in der art)|ähnliches|(?:plus )?comme ça|dans le même genre|más (?:así|como est[oa])|parecido|mais (?:assim|disso)|parecid[oa])${TAIL}`, "iu")],
];
/** "calm", "lively" or "like": another kind of music than what plays now; or null. */
export function moreWish(text) {
  const t = String(text).trim();
  return MORE.find(([, re]) => re.test(t))?.[0] ?? null;
}

/** "stop", "resume" or "next" when the words are about what is playing, else null. */
export function haltWish(text) {
  const w = HALT.exec(String(text).trim())?.[1].toLowerCase();
  if (!w) return null;
  return w === "resume" || w === "continue" ? "resume" : w === "next" ? "next" : "stop";
}

/** The name in "open NAME", or null. */
export function openWish(text) {
  return OPEN.exec(String(text).trim())?.[1].trim() || null;
}

/** The name in "get NAME" or "install NAME", or null. Whether it is an app is for apps.mjs to say. */
export function getWish(text) {
  return GET.exec(String(text).trim())?.[1].trim() || null;
}

const UNDO = /^(?:please |can you |could you )*(?:undo(?: (?:it|this|that|(?:the |my )?last(?: thing| change)?))?|take (?:it|that) back|put (?:it|that) back)(?: please)?[.!?]*$/i;

/** True when the words ask to take back the last change. */
export function undoWish(text) {
  return UNDO.test(String(text || "").trim());
}
