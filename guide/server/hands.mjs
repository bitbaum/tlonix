// The hands Virgil has, for acts.mjs: what each kind of act looks at, does,
// and puts back. A setting is changed AND kept in one go: said is done.

import { say, sayChange } from "./catalogue.mjs";
import { driverFor } from "./drivers.mjs";
import { lane } from "./state.mjs";

/** Settings: { id, to }, live and in the settings file. */
export function settingHand(state, { driver = driverFor } = {}) {
  const keeps = (s) => s.keep !== false && Boolean(state.settingsFile);
  const file = (s, v) =>
    state.edit((data) => {
      if (v === undefined) delete data.settings[s.id];
      else data.settings[s.id] = v;
    });
  return {
    lane: (p) => lane(state.setting(p.do.id)),
    async see(p) {
      const s = state.setting(p.do.id);
      if (s.level !== "user") throw new Error(`${s.name} changes the system: it is proposed, built and approved`);
      p.do.to = await state.check(s.id, p.do.to);
      const d = driver(s);
      const kept = keeps(s) ? (await state.readSettings()).settings[s.id] : undefined;
      return { snap: await (d.snapshot ?? d.read).call(d, s), ...(kept === undefined ? {} : { kept }) };
    },
    now: (p) => driver(state.setting(p.do.id)).read(state.setting(p.do.id)),
    aim: (p) => p.do.to,
    // A screen has its own steps: 40 % may be read back as 39.
    close: (p, is, aim) => {
      const s = state.setting(p.do.id);
      return s.type === "number" && Math.abs(Number(is) - Number(aim)) <= Math.max(s.step || 0, (s.max - s.min) / 50);
    },
    async go(p) {
      const s = state.setting(p.do.id);
      await driver(s).apply(s, p.do.to);
      if (keeps(s)) await file(s, p.do.to);
    },
    async back(p) {
      const s = state.setting(p.do.id);
      const d = driver(s);
      await (d.restore ?? d.apply).call(d, s, p.was.snap);
      if (keeps(s)) await file(s, p.was.kept);
    },
    /** For the list of changes: "Text size 10 pt → 11 pt". */
    says: (p) => sayChange(state.setting(p.do.id), p.from, p.now ?? p.do.to),
    is: (p) => say(state.setting(p.do.id), p.now),
  };
}
