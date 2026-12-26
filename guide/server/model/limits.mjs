// How far one answer may go. A question takes one or two rounds; a report
// reads a dozen pages first. The person's own key pays for each round, so
// there is an end: then the model is asked to finish with what it has.
export const ROUNDS = 30;
export const TOKENS = 12_000; // of one round: a report, or a World, is written in one
// How much of the conversation goes along, in letters (about four to a word
// piece). The newest first; the person's own key pays for it each time.
export const PAST = 160_000;
export const PAST_SMALL = 3_000; // a model on this computer reads 4096 pieces, prompt and answer included
export const TIME = 10 * 60_000;
export const LONG = 25 * 60_000; // a World: each draft is written, drawn and looked at, and it takes several
export const LOOK = 90_000; // fresh eyes on one draft (maker.mjs)
const SAME = 3; // the same call, with the same words: it is going in a circle

export class Limits {
  constructor({ rounds = ROUNDS, time = TIME, now = Date.now } = {}) {
    Object.assign(this, { rounds, time, now, start: now(), calls: new Map(), round: 0, circle: false });
  }
  /** Notes a call; a circle ends the tools. */
  call(name, input) {
    const k = `${name} ${JSON.stringify(input ?? {})}`;
    const n = (this.calls.get(k) ?? 0) + 1;
    this.calls.set(k, n);
    if (n >= SAME) this.circle = true;
    if (/(make_world|sketch_worlds)$/.test(name)) this.time = Math.max(this.time, LONG);
  }
  /** Before each round: whether it may still use tools. */
  next() {
    return ++this.round < this.rounds && !this.circle && this.now() - this.start < this.time;
  }
}
