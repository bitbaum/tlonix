// The heavy arithmetic of the studio (js/studio.js), away from the page so that nothing on it stutters: hearing the beats
// and harmony in a recording, and making the stretched, melted and cut sounds of a project. Recordings stay in memory here.
import { hear, makeSound } from "./vendor/soundkit.js";
const sources = new Map(); // id → { channels, rate }
onmessage = ({ data: { n, job, id, channels, rate, recipe, bpm } }) => {
  try {
    if (job === "source") { sources.set(id, { channels, rate }); postMessage({ n }); }
    else if (job === "forget") { sources.delete(id); postMessage({ n }); }
    else if (job === "hear") { const s = sources.get(id); postMessage({ n, out: hear(s.channels, s.rate) }); }
    else if (job === "make") { const out = makeSound(recipe, bpm, sources.get(recipe.source) ?? null); postMessage({ n, out }, [...new Set(out.channels.map((c) => c.buffer))]); }
  } catch (e) { postMessage({ n, error: String(e?.message || e) }); }
};
