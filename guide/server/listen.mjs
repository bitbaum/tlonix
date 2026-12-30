// One take of the microphone: open while the key is held (or, tapped, until
// the person stops talking), and closed for certain after a minute. The sound
// stays in memory: it is written to no disk.

import { spawn } from "node:child_process";
import { finishedSpeaking, hearLevel, levelOf, PAUSE_START } from "../shared/pause.mjs";

const RATE = 16_000;
export const OURS = "virgil-take"; // how the take is called among all that sounds (hush.mjs)
const LONGEST = 60_000;
export const DONE_AFTER_MS = 2000; // the same as in the window

/** Raw sound as a file any recogniser knows. */
export function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** How loud a piece of sound is, 0 to 1. */
export const loudness = (pcm) => levelOf(Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2) / 32768));

const record = () => spawn("pw-record", ["--raw", "--rate", String(RATE), "--channels", "1", "--format", "s16", "--latency", "20ms", "--media-role", "Communication", "-P", `{ node.name = "${OURS}" }`, "-"], { stdio: ["ignore", "pipe", "ignore"] });

/**
 * Starts at once. level(0..1) is told about ten times a second, from the first
 * real sample on; ended() once, when the take closed by itself.
 */
export class Recording {
  constructor({ level = () => {}, ended = () => {}, start = record, now = Date.now, longest = LONGEST, patience = 0 }) {
    Object.assign(this, { now, onEnd: ended, chunks: [], tapped: false, open: true, loudest: 0, part: Buffer.alloc(0), pause: PAUSE_START });
    this.p = start();
    this.gone = new Promise((resolve) => {
      this.p.on("error", (e) => resolve((this.error = e)));
      this.p.on("close", () => resolve(null));
    });
    // Gone without being asked: no microphone, or it was unplugged.
    void this.gone.then(() => this.open && this.end());
    this.p.stdout.on("data", (d) => {
      if (!this.open) return;
      this.chunks.push(d);
      this.part = Buffer.concat([this.part, d]);
      if (this.part.length < RATE / 5) return; // 100 ms
      const loud = loudness(this.part);
      this.part = Buffer.alloc(0);
      this.loudest = Math.max(this.loudest, loud);
      level(loud);
      this.pause = hearLevel(this.pause, loud, this.now());
      if (this.tapped && finishedSpeaking(this.pause, DONE_AFTER_MS)) this.end();
    });
    this.timer = setTimeout(() => this.end(), longest);
    // In a conversation: closed again when nobody begins to speak.
    if (patience) this.wait(patience);
  }
  wait(ms) {
    clearTimeout(this.waiting);
    this.waiting = setTimeout(() => !this.spoke && this.end(), ms);
  }
  /** Whether somebody has begun to speak, by the same rule that hears them stop. */
  get spoke() {
    return finishedSpeaking(this.pause, 0);
  }
  end() {
    if (!this.open) return;
    this.close();
    this.onEnd();
  }
  close() {
    this.open = false;
    clearTimeout(this.timer);
    clearTimeout(this.waiting);
    this.p.kill("SIGTERM");
  }
  /** What was recorded up to now. */
  soFar() {
    const all = Buffer.concat(this.chunks);
    this.chunks = [all];
    return all.subarray(0, all.length & ~1);
  }
  /** Closed, and what was recorded. */
  stop() {
    this.close();
    const all = this.soFar();
    this.chunks = [];
    return all;
  }
}
