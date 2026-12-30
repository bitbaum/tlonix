// The local matcher: what a person typed, against every setting's name and
// the words people use for it. It runs in the window on every keystroke, so it
// is plain string work with no model and no network: words are normalised,
// short typos are forgiven, and a phrase that names a direction ("bigger",
// "warmer") also says which way to nudge the setting it found.

export const STOP = new Set([
  "the",
  "a",
  "an",
  "my",
  "me",
  "i",
  "to",
  "it",
  "is",
  "please",
  "make",
  "set",
  "turn",
  "change",
  "can",
  "you",
  "want",
  "would",
  "like",
  "too",
  "of",
  "on",
  "in",
  "for",
  "and",
  "be",
  "this",
  "that",
  "so",
  "bit",
  "little",
  "lot",
  "more",
  "less",
  "much",
  "some",
  // The same small words in German, French, Spanish and Portuguese.
  "der",
  "die",
  "das",
  "den",
  "dem",
  "ein",
  "eine",
  "einen",
  "etwas",
  "bisschen",
  "bitte",
  "mach",
  "mache",
  "machen",
  "ich",
  "mochte",
  "will",
  "mir",
  "mein",
  "meine",
  "und",
  "ist",
  "zu",
  "mehr",
  "weniger",
  "le",
  "la",
  "les",
  "un",
  "une",
  "des",
  "du",
  "de",
  "je",
  "voudrais",
  "veux",
  "mon",
  "ma",
  "mes",
  "et",
  "sil",
  "plait",
  "peu",
  "rends",
  "fais",
  "mets",
  "plus",
  "moins",
  "el",
  "los",
  "las",
  "una",
  "del",
  "quiero",
  "mi",
  "mis",
  "y",
  "por",
  "favor",
  "poco",
  "pon",
  "haz",
  "mas",
  "menos",
  "o",
  "os",
  "as",
  "um",
  "uma",
  "do",
  "da",
  "quero",
  "meu",
  "minha",
  "e",
  "pouco",
  "poe",
  "faz",
  "deixa",
  "mais",
]);

const DIRECTION = [
  // "Too bright" asks for less of it, "too dark" for more.
  [/\btoo (bright|loud|big|large|fast|warm|much)\b/, -1],
  [/\btoo (dark|dim|quiet|small|tiny|slow|cold)\b/, 1],
  [
    /\b(bigger|larger|large|big|increase|higher|up|more|louder|brighter|longer|slower|thicker|raised|brightened|boosted|increased)\b/,
    1,
  ],
  [
    /\b(smaller|small|tiny|decrease|lower|down|less|quieter|softer|dimmer|darker|shorter|faster|thinner|dim|dimmed|lowered|reduced|decreased)\b/,
    -1,
  ],
  [/\bwarmer|cosier|cozier|warm\b/, -1],
  [/\bcooler|colder|bluer\b/, 1],
  // The same in German, French, Spanish and Portuguese, accents taken off.
  [
    /\bzu (hell|laut|gross)\b|\btrop (lumineux|fort|grand)\b|\bdemasiado (brillante|alto|grande)\b|\bdemasiado (claro|alto)\b/,
    -1,
  ],
  [
    /\bzu (dunkel|leise|klein)\b|\btrop (sombre|faible|petit)\b|\bdemasiado (oscuro|bajo|pequeno)\b|\bmuito (escuro|baixo|pequeno)\b/,
    1,
  ],
  [
    /\b(grosser|heller|lauter|mehr|hoher|langer|plus grand|plus lumineux|plus fort|plus clair|mas grande|mas brillante|mas alto|maior|mais claro|mais alto|aumentar|augmenter)\b/,
    1,
  ],
  [
    /\b(kleiner|dunkler|leiser|weniger|niedriger|kurzer|plus petit|plus sombre|moins fort|moins|mas pequeno|mas oscuro|mas bajo|menor|mais escuro|mais baixo|menos|diminuer|reducir|reduzir)\b/,
    -1,
  ],
];

/** The words that say which way a switch goes, in five languages. */
export const OFF =
  /\b(off|disable|stop|no|without|aus|ausschalten|deaktivieren|ohne|kein|keine|desactiver?|desactive|eteindre|eteins|arrete|arreter|coupe|couper|sans|desactiva|desactivar|apaga|apagar|quita|quitar|sin|desativa|desativar|desliga|desligar|sem)\b/;
export const ON =
  /\b(on|enable|start|an|ein|einschalten|anschalten|aktivieren|active|activer|allume|allumer|activa|activar|enciende|encender|ativa|ativar|liga|ligar)\b/;

export function normalise(text) {
  return String(text)
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9.%\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text, extra = null) {
  return normalise(text)
    .split(" ")
    .filter((w) => w && !STOP.has(w) && !extra?.has(w));
}

// Damerau-free Levenshtein, capped: only small typos matter here.
function close(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restA = a.slice(i + 1);
  const restB = b.slice(i + 1);
  return restA === restB || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

function wordScore(q, target) {
  // q: a word typed; target: a word of a name or synonym.
  if (q === target) return 1;
  if (target.startsWith(q) && q.length >= 2) return 0.6 + 0.4 * (q.length / target.length);
  if (q.length >= 4 && target.includes(q)) return 0.5;
  if (close(q, target)) return 0.8;
  // plural and simple stems: "colors" ~ "colour", "scrolling" ~ "scroll"
  const stem = (w) => w.replace(/(ing|ed|es|s)$/, "").replace(/our$/, "or");
  if (q.length >= 4 && stem(q) === stem(target)) return 0.85;
  return 0;
}

function phraseScore(qWords, phrase, extra = null) {
  const pWords = words(phrase, extra);
  if (!pWords.length || !qWords.length) return 0;
  let total = 0;
  for (const q of qWords) {
    let best = 0;
    for (const p of pWords) best = Math.max(best, wordScore(q, p));
    total += best;
  }
  // How much of the query the phrase explains, and how much of the phrase the query covers.
  const recall = total / qWords.length;
  const covered = Math.min(1, total / pWords.length);
  return recall * 0.75 + covered * 0.25;
}

/** The way a phrase asks a setting to move: +1, -1 or 0. */
export function direction(text) {
  const t = normalise(text);
  for (const [re, d] of DIRECTION) if (re.test(t)) return d;
  return 0;
}

/** A number the person typed with the setting ("text 14", "volume 30%"). */
export function typedNumber(text) {
  const m = normalise(text).match(/(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

/**
 * Rank settings for a query. Returns [{ setting, score, nudge }], best first,
 * only those above `min`. `nudge` is +1/-1 when the words ask for a direction.
 */
export function match(settings, query, { min = 0.45, limit = 6, extraStop = null } = {}) {
  const extra = extraStop ? new Set(extraStop) : null;
  const qWords = words(query, extra);
  if (!qWords.length) return [];
  const named = String(qWords.filter((w) => !OFF.test(w) && !ON.test(w)));
  const dir = direction(query);
  const out = [];
  for (const s of settings) {
    let score = phraseScore(qWords, s.name, extra) * 1.05;
    for (const syn of s.synonyms || []) score = Math.max(score, phraseScore(qWords, syn, extra));
    // Its whole name and nothing else, whatever stands around it ("turn on night light").
    if (normalise(query) === normalise(s.name) || (named && String(words(s.name, extra)) === named))
      score = 1.2;
    if (score >= min) out.push({ setting: s, score, nudge: dir });
  }
  out.sort((a, b) => b.score - a.score || (a.setting.common || 99) - (b.setting.common || 99));
  return out.slice(0, limit);
}

/** Is the best match strong enough to answer without asking the model? */
export function confident(results) {
  if (!results.length) return false;
  const [a, b] = results;
  return a.score >= 0.8 && (!b || a.score - b.score >= 0.1);
}

const BEGINS = new RegExp(
  `^(?:${[
    "why|what|whats|which|who|whose|when|where|how|is|isnt|are|arent|was|were|does|doesnt|did|do i|do you|do we|should|has|have you|have i",
    "warum|wieso|weshalb|welche[rsnm]?|wer|wann|wo|wie (?!windows|ein mac|der mac|mac)|ist|sind|hast|hat|soll|sollte",
    "pourquoi|que|quoi|quel|quelle|quels|quelles|qui|quand|ou est|comment|est ce|est il|as tu|faut il",
    "por que|cual|cuales|quien|cuando|donde|como (?!windows|un mac|mac|o windows|um mac)|deberia",
    "porque|qual|quais|quem|quando|onde|devo",
  ].join("|")})\\b`,
);

/** Asked, not wished: "is this too bright?". "Can you make it brighter?" is a wish said politely. */
export function asks(text) {
  const t = normalise(text).replaceAll("-", " ");
  // Ears often leave the question mark out: then the way it begins tells.
  if (!/\?\s*$/.test(String(text)) && !BEGINS.test(t)) return false;
  return !/^(please |bitte )?(can|could|will|would) (you|we|i)\b|^(kannst|konntest|konnen|konnten) (du|sie|wir)\b|^(peux|pourrais) tu\b|^(pouvez|pourriez) vous\b|^(puedes|podrias|puede|podria)\b|^(pode|podes|poderia)\b/.test(
    t,
  );
}
