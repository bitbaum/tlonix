// Free models are often overloaded. The one the person chose is asked first;
// when it refuses before a word was said or a thing was done, the next free one
// takes over, so that an answer comes. Which one wrote it stands under it.
import { classify } from "./outof.mjs";

const BUSY = new Set([404, 408, 429, 500, 502, 503, 504, 529]);

export class Falls {
  /** make(id): a provider for that model. ids: the chosen one first. */
  constructor(ids, make, { log = () => {}, most = 4 } = {}) {
    Object.assign(this, { ids: ids.slice(0, most), make, log, made: new Map(), now: null });
  }
  at(id) {
    if (!this.made.has(id)) this.made.set(id, this.make(id));
    return this.made.get(id);
  }
  async available() {
    return this.at(this.ids[0]).available();
  }
  warm() {}
  stop() {
    this.stopped = true;
    this.now?.stop();
  }
  async ask(text, onEvent, ...rest) {
    let began = false;
    let first = null;
    this.stopped = false;
    for (const id of this.ids) {
      this.now = this.at(id);
      const r = await this.now.ask(text, (ev) => ((began = true), onEvent(ev)), ...rest);
      const limit = classify(r);
      // A shared free-tier cap or a credit refusal applies across variants.
      if (limit.until || limit.kind === "credit" || limit.kind === "limit") return r;
      if (r.ok || r.stopped || this.stopped || began || !BUSY.has(r.status)) return r.ok || r.stopped || !first ? r : first;
      first ??= r;
      this.log(`${id} refused (${r.status}): the next free model is asked`);
    }
    return { ...first, error: "all free models are overloaded just now. Try again in a few minutes, or choose another model at the top left" };
  }
  close() {
    this.stop();
    this.made.clear();
  }
  look(q) {
    return (this.now ?? this.at(this.ids[0])).look(q);
  }
}
