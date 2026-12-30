// The pages of Virgil's window that open by their name. Read by the window,
// the key, the launcher and the command line alike.

const PAGES = [
  ["help", /^(\?|help|what (else|can (you|i|virgil) (do|ask|say))|what do you do)\??$/i],
  ["worlds", /^(the )?worlds?$/i],
  ["desktop", /^(the |my )?(desktop|desktop (style|layout)|layout)$/i],
  ["apps", /^(the |my |more |get |show (me )?)?(apps?|programs?|software|app ?store)$/i],
  ["speech", /^(the |my )?(speech|speaking|voice|dictation|microphone)( (settings|model|input))?$/i],
  ["models", /^(the |my |show (me )?(the )?|choose (a )?|compare |change (the )?)?(ai )?(models?|brains?|llms?)( (settings|page))?$/i],
  ["memory", /^((what|show me what) (do|did|have) (you|i) (know|remember|keep|kept|learn(ed)?|told you) about me|what (you|he|virgil) (know|remember|keep)s? about me|your memory|was weisst du über mich|was weißt du über mich|que sais-tu de moi|qué sabes de mí|o que (você )?sabe sobre mim)\??$/i],
  ["keys", /^((the |all |show (me )?(the |all )?)?(hot ?keys|keys|keyboard shortcuts|shortcuts|key ?bindings))\??$/i],
  ["setup", /^(set ?up( (this|my) computer)?|what suits (this|my) computer|best setup)\??$/i],
  ["recent", /^(recent(ly)?|history|what (did i|have i) (change|keep|kept)d?)\??$/i],
];
const SETTINGS = /^(the |my |open |show (me )?)*(settings|options|preferences|einstellungen|einstellige|réglages|paramètres|ajustes|configurações)$/i;

/** The page these words name, or null. */
export function pageNamed(text) {
  const t = String(text).trim();
  return PAGES.find(([, re]) => re.test(t))?.[0] ?? null;
}

/**
 * Where in Settings the words lead: {} for its first page, { area } or
 * { setting } for a place in it, or null.
 */
export function placeNamed(text, { areas = [], places = [], has = () => true } = {}) {
  const t = String(text).trim();
  if (SETTINGS.test(t)) return {};
  const named = t
    .toLowerCase()
    .replace(/^(the |my |show (me )?(the |my )?)/, "")
    .replace(/ (settings|options|preferences)$/, "");
  const door = areas.find((a) => a.name.toLowerCase() === named);
  if (door) return { area: door.id };
  const there = places.find((p) => p.id === named || p.name.toLowerCase() === named);
  return there ? { setting: there.settings.find(has) ?? there.settings[0] } : null;
}
