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
