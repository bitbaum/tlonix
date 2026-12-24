// How far one answer may go. A question takes one or two rounds; a report
// reads a dozen pages first. The person's own key pays for each round, so
// there is an end: then the model is asked to finish with what it has.
export const ROUNDS = 30;
export const TOKENS = 12_000; // of one round: a report, or a World, is written in one
export const TIME = 10 * 60_000;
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
  }
  /** Before each round: whether it may still use tools. */
  next() {
    return ++this.round < this.rounds && !this.circle && this.now() - this.start < this.time;
  }
}
