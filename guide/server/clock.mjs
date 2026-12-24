// Timers and alarms, kept and rung by KClock's own service, as the clock in
// the bar does. The bus starts it when it is asked for.

import { call, getProp, setProp } from "./dbus.mjs";

const DEST = "org.kde.kclockd";
const KIND = { timer: "Timer", alarm: "Alarm" };
const path = (kind, id = "") => `/${KIND[kind]}s${id ? `/${id}` : ""}`;
const iface = (kind) => `org.kde.kclock.${KIND[kind]}`;
const model = (kind) => `${iface(kind)}Model`;
// Its paths have the name of a thing without dashes; asked to remove one, it wants them back.
const braced = (id) => `{${id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")}}`;
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

async function ids(kind) {
  const ask = () => call(DEST, path(kind), "org.freedesktop.DBus.Introspectable", "Introspect");
  // The service leaves when nothing is left to ring. Asked just then it does
  // not answer; asked once more, the bus starts it again.
  const [xml] = await ask().catch(() => settle(400).then(ask));
  return [...xml.matchAll(/<node name="([0-9a-f]{32})"/g)].map((m) => m[1]);
}

/** One of them as a person knows it: { seconds } or { at: "07:30", on }. Null when it is gone. */
async function one(kind, id) {
  try {
    if (kind === "timer") return { seconds: await getProp(DEST, path(kind, id), iface(kind), "length") };
    const [h, m, on, days] = await Promise.all(["hours", "minutes", "enabled", "daysOfWeek"].map((k) => getProp(DEST, path(kind, id), iface(kind), k)));
    return { at: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, on, ...(days ? { days } : {}) };
  } catch (e) {
    if ((await ids(kind)).includes(id)) throw e;
    return null;
  }
}

/** { seconds } or { at: "07:30" }. kind: "timer" or "alarm". */
export function clockHand(kind) {
  // The one this act made: known by its name, or as the one that was not there before.
  const mine = async (p) => {
    if (p.made) return p.made;
    for (const id of await ids(kind)) if (!p.was.ids.includes(id)) return id;
    return null;
  };
  return {
    lane: () => "clock",
    async see(p) {
      const all = await ids(kind);
      if (kind === "alarm")
        for (const id of all) {
          const v = await one(kind, id);
          // The same alarm is there already: switched on, not doubled.
          if (v && v.at === p.do.at && !v.days) return (p.made = id), { ids: all, on: v.on };
        }
      return { ids: all };
    },
    async now(p) {
      const id = await mine(p);
      return id ? await one(kind, id) : null;
    },
    aim: (p) => (kind === "timer" ? { seconds: p.do.seconds } : { at: p.do.at, on: true }),
    async go(p) {
      if (p.made) return void (await setProp(DEST, path(kind, p.made), iface(kind), "enabled", "b", true));
      if (kind === "timer") await call(DEST, path(kind), model(kind), "addTimer", "isbsb", [p.do.seconds, "", false, "", true]);
      else {
        const [h, m] = p.do.at.split(":").map(Number);
        await call(DEST, path(kind), model(kind), "addAlarm", "siiisii", ["", h, m, 0, "", 5, 5]);
      }
      for (let i = 0; i < 40 && !(p.made = await mine(p)); i++) await settle(25);
      if (!p.made) throw new Error("the clock service did not take it");
    },
    async back(p) {
      const id = await mine(p);
      if (!id) return;
      if (p.was.on !== undefined) return void (await setProp(DEST, path(kind, id), iface(kind), "enabled", "b", p.was.on));
      await call(DEST, path(kind), model(kind), `remove${KIND[kind]}`, "s", [braced(id)]);
      for (let i = 0; i < 40 && (await ids(kind)).includes(id); i++) await settle(25);
    },
  };
}
