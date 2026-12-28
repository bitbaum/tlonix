// Talking with Virgil aloud: how a conversation ends, and what a model is told
// about words that were spoken and not typed.

import { normalise } from "../shared/match.mjs";
import { unfold } from "../shared/reflex.mjs";

// Said alone, or after the last wish: "darker, that is all".
const ALL = "thats all|that is all|thats it|that will be all|thatll be all|stop listening|goodbye|good bye|das wars|das war s|das war alles|das ist alles|hor auf zuzuhoren|auf wiedersehen|cest tout|c est tout|ce sera tout|au revoir|arrete decouter|eso es todo|nada mas|deja de escuchar|e tudo|isso e tudo|e so isso|para de ouvir";
// Only alone: in a longer sentence it is politeness.
const ALONE = "thanks|thank you|bye|bye bye|im done|danke|danke schon|vielen dank|tschuss|ich bin fertig|merci|gracias|muchas gracias|adios|obrigado|obrigada|tchau";
const AROUND = "(?:(?:ok|okay|no|nein|non|nao|alright|thanks|thank you|danke|merci|gracias|obrigado|obrigada|virgil|for now|for today|fur heute|pour aujourdhui|por hoy|por hoje|please|bitte) ?)*";
const WHOLE = new RegExp(`^${AROUND}(?:${ALL}|${ALONE}) ?${AROUND}$`);
const PART = new RegExp(`^${AROUND}(?:${ALL}) ?${AROUND}$`);
const plain = (t) => normalise(t).replace(/[.-]/g, " ").replace(/\s+/g, " ").trim();

/** Whether these words end the conversation, and what is left to do of them. */
export function farewell(words) {
  if (WHOLE.test(plain(words))) return { over: true, words: "" };
  const m = /^(.*\S)\s*[,.;!]\s*([^,.;!]+)[.!]*\s*$/s.exec(words);
  if (m && PART.test(plain(m[2]))) return { over: true, words: m[1] };
  return { over: false, words };
}

const NOTHING = { settings: [], moods: [], knows: () => false };
/** "yes", "no" or "undo" when these words are that and nothing else; or null. */
export function shortAnswer(words) {
  const { acts, rest } = unfold(words, NOTHING, { ended: true });
  const act = acts.length === 1 && !rest ? acts[0].action.act : null;
  return ["yes", "no", "undo"].includes(act) ? act : null;
}
/** Whether he ended with a question, so that a yes or no is the answer to it. */
export const isQuestion = (text) => /[?？]["”»’)\s]*$/.test(text || "");

/** Beside every spoken wish, for the model. */
export const SPOKEN = `

(Said aloud, in a conversation without a window. Your answer stands on one line of the screen: one or two short sentences, at most 200 characters, no lists, no markup, no links. What you change stays without a Keep button; "undo" takes it back. For "look into", "report" or "compare", research and write the report; then say only what came out. Choices of apps and changes that wait for a yes open the window by themselves. The words were heard by a machine: read a wrong word kindly, and ask when two things could be meant. If the words were clearly not said to you, but by people to each other or by a film, call no tool and answer with a single "-".)`;

/** What he is doing now, for work that takes a while. "" for what is quick. */
export function stepLine(name, input = {}) {
  if (name === "search_web") return `Searching the web: ${String(input?.query ?? "").slice(0, 80)}`;
  if (name === "world_guide" && input?.plan) return String(input.plan).slice(0, 200);
  if (name === "world_guide" || name === "sketch_worlds" || name === "make_world") return "Making a World";
  if (/^desk_/.test(name)) return "Working on his own desktop";
  if (name === "read_page") {
    try {
      return `Reading ${new URL(input.url).host.replace(/^www\./, "")}`;
    } catch {
      return "Reading a page";
    }
  }
  if (name === "my_products" || name === "use_product") return "Looking into your account";
  if (name === "calendar") return "Looking into your calendar";
  if (name === "mail") return "Looking into your mail";
  return name === "write_report" ? "Writing the report" : "";
}

/** The model's sign for words that were not meant for him. */
export const isAside = (text) => /^\s*["“]?[-–—]["”]?\.?\s*$/.test(text || "");
