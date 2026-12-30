// Virgil's app catalogue, plus strict validation for arbitrary nixpkgs
// attribute paths so a brand-new user can discover popular apps or install
// any package from nixpkgs safely without shell injection.

import { readFileSync } from "node:fs";
import { normalise } from "../shared/match.mjs";

export const NIXPKGS_ATTR_RE = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,63}$/;

export function isValidNixpkgAttr(value) {
  return typeof value === "string" && NIXPKGS_ATTR_RE.test(value) && !value.includes("..") && !value.endsWith(".");
}

// The apps Virgil offers by name live in ../apps.json, written for people:
// who makes each one, whether its code is open, its own page, and the one
// thing worth knowing before choosing it. `need` groups the apps that answer
// the same wish ("whatsapp": WhatsApp's own web app, ZapZap, Signal), so the
// window shows the choices side by side instead of picking one.
const ALL = JSON.parse(readFileSync(new URL("../apps.json", import.meta.url), "utf8")).apps;

/** Apps from nixpkgs, installed by a system build after the person's yes. */
export const CURATED_APPS = ALL.filter((a) => a.attr);
/** Web apps: a menu entry that opens the address in a window of its own. */
export const WEB_APPS = ALL.filter((a) => a.web);
const key = (a) => a.attr || a.id;

const BY_ALIAS = new Map();
for (const app of CURATED_APPS.toReversed()) {
  BY_ALIAS.set(app.attr.toLowerCase(), app.attr);
  BY_ALIAS.set(app.name.toLowerCase(), app.attr);
  for (const a of app.aliases || []) BY_ALIAS.set(a.toLowerCase(), app.attr);
}

/**
 * Resolve a friendly app name or alias ("obs", "kdenlive", "tor browser",
 * "simplex") to its canonical nixpkgs attribute path, or return the trimmed
 * input unchanged so arbitrary nixpkgs attribute paths pass through.
 */
export function resolveAppAttr(input) {
  if (typeof input !== "string") return input;
  const trimmed = input.trim();
  const hit = BY_ALIAS.get(trimmed.toLowerCase());
  return hit || trimmed;
}

const REMOVE = /^(?:please |bitte |virgil,? )*(?:(?:can|could) you (?:please )?)?(?:(?:remove|uninstall|delete|get rid of|entferne|deinstalliere|losche|supprime|desinstalle|enleve|elimina|desinstala|quita|remova|remove|desinstale|apague) (.+?)|(.+?) (?:entfernen|deinstallieren|loschen))(?: again| wieder)?(?: please| bitte)?$/;
/** "Remove Kdenlive", in five languages: which of these installed packages is meant, or null. */
export function removeWish(text, installed) {
  const t = normalise(text).replace(/[.\s]+$/, "");
  const m = REMOVE.exec(t);
  const name = (m?.[1] ?? m?.[2])?.replace(/^(?:the |das |den |die |le |la |el |o |a )?(?:app |program |programm |programme |programa )?/, "");
  if (!name) return null;
  const called = (attr) => [attr, attr.split(".").at(-1), CURATED_APPS.find((a) => a.attr === attr)?.name ?? attr].map((n) => normalise(n));
  const hits = installed.filter((attr) => called(attr).includes(name));
  return hits.length === 1 ? hits[0] : null;
}

/** What the window calls each shelf, in the order it shows them. */
export const SHELVES = [
  ["everyday", "Everyday"],
  ["browsers", "The web"],
  ["privacy", "Private and safe"],
  ["office", "Writing and mail"],
  ["creative", "Making things"],
  ["media", "Watching and listening"],
  ["gaming", "Games"],
  ["editors", "Writing code"],
  ["dev", "Tools for builders"],
  ["terminals", "Terminals"],
  ["bitbaum", "From bitbaum, who make Tlonix"],
];

/** What the window and the model are told about an app. */
export function card(a) {
  return {
    ...(a.attr ? { attr: a.attr } : { id: a.id, web: a.web }),
    name: a.name,
    category: a.category,
    summary: a.summary,
    maker: a.maker,
    openSource: a.openSource,
    home: a.home,
    ...(a.tradeoff ? { tradeoff: a.tradeoff } : {}),
    ...(a.notMadeBy ? { notMadeBy: a.notMadeBy } : {}),
  };
}

/** The other apps that answer the same wish as these, after them. */
export function withChoices(apps, limit = 4) {
  const out = [...apps];
  const seen = new Set(out.map(key));
  for (const a of apps) {
    const full = ALL.find((x) => key(x) === key(a));
    for (const n of full?.need || []) {
      for (const b of ALL) if ((b.need || []).includes(n) && !seen.has(key(b))) {
        seen.add(key(b));
        out.push(card(b));
      }
    }
  }
  return out.slice(0, Math.max(limit, apps.length));
}

/**
 * The apps an answer names, in the order it names them, so that the choices
 * under it are the ones it talks about. A name counts as it is written
 * ("Signal", not "signal"), whole or by its first word when people call it
 * that ("WhatsApp" for WhatsApp Web, unless ZapZap's own name is meant).
 */
export function namedIn(text) {
  const words = String(text || "");
  const at = (name) => {
    const m = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").exec(words);
    return m ? m.index : -1;
  };
  const found = [];
  for (const a of ALL) {
    const first = a.name.split(" ")[0];
    const spoken = first !== a.name && first.length > 4 && (a.aliases || []).some((x) => x.toLowerCase() === first.toLowerCase());
    const i = Math.max(at(a.name), spoken ? at(first) : -1);
    if (i >= 0) found.push([i, card(a)]);
  }
  return found.sort((x, y) => x[0] - y[0]).map(([, a]) => a);
}

/** What stands under an answer that looked for apps: those it names, else those it found. */
export function choicesUnder(text, looked = []) {
  const named = namedIn(text);
  return (named.length ? named : looked).slice(0, 8);
}

export function webApp(id) {
  return WEB_APPS.find((a) => a.id === id) || null;
}

/** The catalogue as shelves, each app marked if this computer already has it. */
export function shelves(installed = []) {
  const have = new Set(installed);
  return SHELVES.map(([id, title]) => ({
    id,
    title,
    apps: ALL.filter((a) => a.category === id).map((a) => ({ ...card(a), keywords: [...(a.aliases || []), ...(a.tags || [])], installed: have.has(key(a)) })),
  })).filter((s) => s.apps.length);
}

/** Whether these words are the name of an app, or one people know it by. */
export function isAppName(words) {
  const q = String(words || "").trim().toLowerCase();
  return Boolean(q) && ALL.some((a) => [a.name, a.attr, a.id, ...(a.aliases || [])].some((n) => n && n.toLowerCase() === q));
}

// Words of everyday sentences, in the languages of the site: they name no app.
// Without this "why is it slow?" offers Visual Studio Code, for its "is".
const PLAIN = new Set(
  `a about again all also am an and file files any anything app apps are as at back be because best better big bigger but buy by can change changes come could day did do does doing done down else find for from get
  getting give go goes good got had has have hello help here hey hi how i if in install into is it its just know let like little look looking make me more much my need new next no not now of off ok on one open
  or our out over please program put remove right say see set she should show slow slowly small so some something start still stop tell than thank thanks that the their them then there these they thing
  things this those time to today tomorrow too try turn up us use used uses using very virgil want was way we well were what when where which who why will with work working would yes you your
  aber alle als am auch auf aus bei bin bist bitte da das dein deine dem den der des die dies diese dieser doch du ein eine einen einer es etwas für ganz geht gibt gut habe haben hat hier ich ihr im in ist
  ja jetzt kann kannst kein keine könnte langsam mach mache machen man mehr mein meine mir mit möchte muss nach nein nicht noch nur ob oder programm schon sehr sein sich sie sind so soll um und uns vom von
  war warum was weg welche wenn wer wie will wir wo zu zum zur
  avec ce ces cette comment dans de des du elle en est et fait il je la le les leur ma mais mes moi mon ne nous ou où par pas peux plus pour pourquoi quand que quel quelle qui sa se ses son sont sur te toi
  ton tu un une vous veux
  al algo como con cual cuando del donde el ella ellos esta este esto hay las lo los mas más mi muy necesito nos o para pero por porque puedes qué quiero ser si sin sobre su sus tengo una uno y yo
  ao aos as com da do dos e ela ele em eu isso isto mais meu minha na não no nos os para pelo posso preciso quero sem seu sua tem uma você`
    .split(/\s+/),
);

/** The words of a sentence that can name an app or what it is for. */
const telling = (q) => (q.match(/[\p{L}\p{N}+#]+/gu) || []).filter((w) => w.length > 1 && !PLAIN.has(w));
/** From the start of a word ("tele" in Telegram), or anywhere for a word long enough to mean it ("office" in LibreOffice). */
const holds = (text, t) => {
  for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) if (t.length > 4 || i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1])) return true;
  return false;
};

// The apps by the makers of Tlonix are found by their names, or when their whole
// purpose is said ("lab report"), never by one word of what they are about: "pay
// the rent tomorrow" is not a wish for OrangeCat. Virgil knows them all and
// judges for himself (model/prompt.mjs).
const says = (words, q) => words.some((tag) => new RegExp(`(?<![\\p{L}\\p{N}])${tag}(?![\\p{L}\\p{N}])`, "iu").test(q));

/** Search the curated creator app catalogue by keyword and/or category. */
export function searchApps(query = "", { category = "", limit = 12 } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const cat = String(category || "").trim().toLowerCase();
  const pool = cat ? ALL.filter((a) => a.category.toLowerCase().includes(cat)) : ALL;
  if (!q) return pool.slice(0, limit).map(card);

  const terms = telling(q);
  const scored = [];
  for (const app of pool) {
    const name = (app.attr || app.id).toLowerCase();
    const hay = [name, app.name, app.category, app.summary, ...(app.aliases || []), ...(app.tags || [])].join(" ").toLowerCase();
    let score = 0;
    if (name === q || app.name.toLowerCase() === q || (app.aliases || []).some((a) => a.toLowerCase() === q)) score += 100;
    else if (name.startsWith(q) || app.name.toLowerCase().startsWith(q)) score += 40;
    // Of ours the whole name: "my cat is ill" is not a wish for Catbot.
    if (app.category === "bitbaum") score += (says([app.name, ...(app.aliases || [])], q) ? 30 : 0) + (says(app.tags || [], q) ? 20 : 0);
    else for (const t of terms) {
      if (holds(name, t) || holds(app.name.toLowerCase(), t)) score += 18;
      else if ((app.aliases || []).some((a) => holds(a.toLowerCase(), t))) score += 15;
      else if (holds(app.category.toLowerCase(), t) || (app.tags || []).some((x) => holds(x.toLowerCase(), t))) score += 10;
      else if (holds(hay, t)) score += 5;
    }
    if (score > 0) scored.push({ score, app });
  }
  scored.sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name));
  return scored.slice(0, limit).map(({ app }) => card(app));
}
