// Live radio, for the music our own Listening Room does not have. Stations
// come from Radio Browser (radio-browser.info), a free public directory kept
// by its listeners: no account, no key. It is told the word to look for and
// nothing else; the station itself then sees a listener, as any station does.
//
// The sound goes through ffmpeg and PipeWire, which Virgil carries already.
// A station counts as playing when its sound has arrived, not when it was
// asked for: one that stays silent is skipped and the next one is tried.

import { spawn } from "node:child_process";

const DIRECTORIES = ["https://de1.api.radio-browser.info", "https://all.api.radio-browser.info"];
const words = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

/** The stations that really are about these words, best first. The directory's
 *  own order puts a Christmas station first for "jazz": anybody may tag. */
export function rank(list, query) {
  const want = words(query);
  if (!want.length) return [];
  const seen = new Set();
  return list
    .map((s) => {
      const tags = String(s.tags || "").split(",").map((t) => words(t).join(" ")).filter(Boolean);
      const name = words(s.name);
      const named = want.every((w) => name.includes(w));
      const tagged = tags.includes(want.join(" "));
      if (!named && !tagged) return null;
      let score = Math.log10(1 + Number(s.votes || 0)) + Math.log10(1 + Number(s.clickcount || 0));
      if (named) score += 4;
      if (tagged) score += 3 - Math.min(3, tags.length / 4); // one of thirty tags says little
      if (String(s.url_resolved).startsWith("https:")) score += 1;
      if (Number(s.bitrate) >= 96) score += 0.5;
      return { score, id: s.stationuuid, name: String(s.name).replace(/\s+/g, " ").trim().slice(0, 80), url: s.url_resolved, country: s.country || "", tags: tags.slice(0, 3) };
    })
    .filter((s) => s && /^https?:\/\//.test(s.url || ""))
    .sort((a, b) => b.score - a.score)
    .filter((s) => !seen.has(s.name.toLowerCase()) && seen.add(s.name.toLowerCase()));
}

export async function findStations(query, { fetch: f = fetch } = {}) {
  const q = words(query).join(" ").slice(0, 60);
  if (!q) return [];
  const ask = async (key) => {
    let last;
    for (const host of DIRECTORIES) {
      try {
        const r = await f(`${host}/json/stations/search?${new URLSearchParams({ [key]: q, hidebroken: "true", order: "votes", reverse: "true", limit: "60" })}`, { headers: { "user-agent": "Tlonix/0.2" }, signal: AbortSignal.timeout(6000) });
        if (r.ok) return await r.json();
        last = new Error(`the station directory answered ${r.status}`);
      } catch (e) {
        last = e;
      }
    }
    throw new Error(`the radio directory cannot be reached (${last.message})`);
  };
  const [tagged, named] = await Promise.all([ask("tag"), ask("name")]);
  return rank([...tagged, ...named], q);
}

const RATE = 48000;

export class Radio {
  constructor({ events, log = () => {}, find = findStations, start = spawn, patience = 9000 } = {}) {
    Object.assign(this, { events, log, find, start, patience });
    this.now = null; // { name, country, tags, query }
    this.last = null;
    this.queue = [];
    this.procs = null;
    this.turn = 0;
  }

  status() {
    return this.now ? { playing: true, ...this.now } : { playing: false, ...(this.last ? { last: this.last } : {}) };
  }

  told() {
    this.events?.emit("playing", this.status());
  }

  /** Play the best station for the words. Resolves once there is sound. */
  async play(query) {
    const turn = ++this.turn;
    const found = await this.find(query);
    if (turn !== this.turn) return this.status();
    if (!found.length) return { playing: Boolean(this.now), none: `no radio station plays "${query}"` };
    this.queue = found.slice(0, 12).map((s) => ({ ...s, query }));
    return await this.next();
  }

  /** The next station of the same kind, going round. */
  async next() {
    const turn = ++this.turn;
    for (let tries = Math.min(4, this.queue.length); tries > 0; tries--) {
      const s = this.queue.shift();
      this.queue.push(s);
      if (await this.tune(s, turn)) {
        this.now = this.last = { name: s.name, country: s.country, tags: s.tags, query: s.query };
        this.told();
        return this.status();
      }
      if (turn !== this.turn) return this.status();
      this.log(`radio: ${s.name} is silent, trying the next`);
    }
    this.now = null;
    this.told();
    return { playing: false, none: "the stations I tried are silent right now" };
  }

  async resume() {
    if (this.now || !this.last) return this.status();
    // Back to the one that was on, which went to the end of the round.
    this.queue.unshift(this.queue.pop());
    return await this.next();
  }

  stop() {
    this.turn++;
    this.end();
    this.now = null;
    this.told();
    return this.status();
  }

  end() {
    const p = this.procs;
    this.procs = null;
    for (const x of p || []) x.kill("SIGTERM");
  }

  /** Start one station; true when its sound has arrived. */
  tune(s, turn) {
    this.end();
    return new Promise((resolve) => {
      const from = this.start("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "http,https,tcp,tls,crypto,hls,httpproxy", "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5", "-i", s.url, "-vn", "-ac", "2", "-ar", String(RATE), "-f", "s16le", "-"], { stdio: ["ignore", "pipe", "ignore"] });
      const to = this.start("pw-cat", ["--playback", "--rate", String(RATE), "--channels", "2", "--format", "s16", "--media-role", "Music", "-P", JSON.stringify({ "media.name": s.name, "application.name": "Virgil radio" }), "-"], { stdio: ["pipe", "ignore", "ignore"] });
      const mine = (this.procs = [from, to]);
      let settled = false;
      const settle = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok && this.procs === mine) this.end();
        resolve(ok && turn === this.turn);
      };
      const timer = setTimeout(() => settle(false), this.patience);
      from.stdout.once("data", () => settle(true));
      from.stdout.pipe(to.stdin);
      to.stdin.on("error", () => {});
      const gone = () => {
        settle(false);
        if (this.procs !== mine) return;
        // It was playing and went away by itself: say so, do not pretend.
        this.end();
        this.now = null;
        this.told();
      };
      for (const p of mine) p.on("error", gone).on("exit", gone);
    });
  }
}
