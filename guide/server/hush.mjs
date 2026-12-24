// While somebody speaks to Virgil, what is playing goes down to a quarter, and
// comes back when they are done: he hears better, and so do they.
//
// Each playing program is turned down by itself; the computer's own volume is
// never touched. The old volumes are written down first, in memory
// (/run/user), so that they also come back after the service was killed.
// While any other program records, nothing is touched: it may be a call, or a
// recording that would have the dip in it.

import { readFile, rm, writeFile } from "node:fs/promises";
import { run as command } from "./drivers.mjs";
import { OURS } from "./listen.mjs";

const TO = 0.25;
const props = (n) => n.info?.props ?? {};

const nameOf = (n) => props(n)["application.name"] ?? props(n)["node.name"] ?? null;
const near = (a, b) => Math.abs(a - b) <= 0.02;
// A program that ended its sound meanwhile may start again at the volume it was
// turned down to (WirePlumber remembers it): looked after for a while.
const LATER = 20_000;
const LOOKS = 30;

/** From `pw-dump`: what plays now, or null when another program records. */
export function playing(dump) {
  const running = dump.filter((n) => n.info?.state === "running");
  const kind = (k) => running.filter((n) => props(n)["media.class"] === k);
  // Our own take, and meters that only listen to what the computer plays, are no recording.
  const others = kind("Stream/Input/Audio").filter((n) => props(n)["node.name"] !== OURS && String(props(n)["stream.capture.sink"]) !== "true");
  if (others.length) return null;
  // The number of a node is given again to another; its serial never is.
  return kind("Stream/Output/Audio").map((n) => ({ id: n.id, serial: props(n)["object.serial"], of: nameOf(n) }));
}

export class Hush {
  constructor({ file, run = command, log = () => {}, later = LATER }) {
    Object.assign(this, { file, run, log, later, turn: Promise.resolve() });
  }
  /** One after the other: "up" may be asked before "down" is through. */
  next(what) {
    this.turn = this.turn.then(what).catch((e) => this.log(`other sound: ${e.message}`));
    return this.turn;
  }
  dump = async () => JSON.parse(await this.run("pw-dump", []));
  volume = async (id) => Number(/Volume:\s*([\d.]+)/.exec(await this.run("wpctl", ["get-volume", String(id)]))?.[1]);
  set = (id, v) => this.run("wpctl", ["set-volume", String(id), v.toFixed(4)]);

  /** May be called again while it is down: only what began to play since is turned down. */
  down() {
    clearTimeout(this.look);
    return this.next(async () => {
      const already = (await readFile(this.file, "utf8").then(JSON.parse, () => null)) ?? [];
      const list = playing(await this.dump())?.filter((n) => !already.some((a) => a.serial === n.serial));
      if (!list?.length) return;
      const was = [];
      for (const n of list) {
        const v = await this.volume(n.id);
        // The next song of a program that is down already begins as low as the last one was.
        const known = n.of && already.find((a) => a.of === n.of && near(v, a.to));
        if (v > 0) was.push({ ...n, v: known ? known.v : v, to: known ? known.to : v * TO });
      }
      if (!was.length) return;
      await writeFile(this.file, JSON.stringify([...already, ...was]), { mode: 0o600 });
      await Promise.all(was.map((n) => this.set(n.id, n.to)));
    });
  }

  /** Also called when the service starts, for what an earlier one left. */
  up(looks = LOOKS) {
    clearTimeout(this.look);
    return this.next(async () => {
      const was = await readFile(this.file, "utf8").then(JSON.parse, () => null);
      if (!was) return;
      const dump = (await this.dump()).filter((n) => props(n)["media.class"] === "Stream/Output/Audio" || was.some((w) => w.id === n.id && w.serial === props(n)["object.serial"]));
      const gone = [];
      for (const n of was) {
        const same = dump.filter((d) => d.id === n.id && props(d)["object.serial"] === n.serial);
        const its = same.length ? same : n.of ? dump.filter((d) => nameOf(d) === n.of && !was.some((w) => w.serial === props(d)["object.serial"])) : [];
        if (!its.length && n.of && !was.some((w) => w !== n && w.of === n.of && dump.some((d) => props(d)["object.serial"] === w.serial))) gone.push(n);
        // Moved by hand meanwhile: that is what the person wants.
        for (const d of its) if (near(await this.volume(d.id), n.to)) await this.set(d.id, n.v);
      }
      if (!gone.length || looks <= 0) return void (await rm(this.file, { force: true }));
      await writeFile(this.file, JSON.stringify(gone), { mode: 0o600 });
      this.look = setTimeout(() => void this.up(looks - 1), this.later);
      this.look.unref?.();
    });
  }
}
