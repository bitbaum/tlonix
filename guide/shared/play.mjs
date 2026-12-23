// "play some jazz", "stop the music", "open SoundCloud": words that need no
// model. Read here, by the window and by the service, so they act at once.

const PLAY = /^(?:please |can you |could you |hey virgil,? )*(?:play|put on)(?: me)?(?: some| a bit of| a little)?\s+(.+?)(?: please)?[.!?]*$/i;
const HALT = /^(?:please )?(stop|pause|quiet|resume|continue|next)(?: playing)?(?: (?:the |this )?(?:music|radio|song|station|playing|it))?(?: please)?[.!?]*$/i;
const OPEN = /^(?:please |can you |could you )*(?:open|start|launch)(?: up)?(?: the| my)? (.+?)(?: app)?(?: please)?[.!?]*$/i;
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
