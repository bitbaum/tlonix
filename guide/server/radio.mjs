// What plays when somebody asks for music by name. In this order: their own
// files (ownmusic.mjs), the service they use, opened at the artist
// (musicplaces.mjs), a station that plays only that, and last a station with
// the same kind of music, which is said and never passed off as the artist.
//
// Live radio is for what our own Listening Room does not have. Stations
// come from Radio Browser (radio-browser.info), a free public directory kept
// by its listeners: no account, no key. It is told the word to look for and
// nothing else; the station itself then sees a listener, as any station does.
//
// The sound goes through ffmpeg and PipeWire, which Virgil carries already.
// A station counts as playing when its sound has arrived, not when it was
// asked for: one that stays silent is skipped and the next one is tried.

import { spawn } from "node:child_process";
import { artistNamed } from "./artists.mjs";
import { placeSaid } from "./musicplaces.mjs";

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

// "Exclusively Queen", "Queen Radio": all Queen. "Dancing Queen FM" is not.
const FILL = new Set("radio fm the channel station exclusively only just nonstop non stop hits best of music online web hd 24 7 and all in one".split(" "));
const onlyOf = (stations, name) => {
  const who = words(name).filter((w) => w !== "the").join(" ");
  return stations.filter((s) => words(s.name).filter((w) => !FILL.has(w)).join(" ") === who);
};
/** How the directory calls a kind of music. */
const tagsOf = (kind) => [...new Set([kind.replace(/ music$/, ""), { "intelligent dance music": "idm", "hip-hop": "hip hop", "contemporary r&b": "rnb", "rhythm and blues": "rnb", "electronic dance music": "edm" }[kind]].filter(Boolean))];

// From what plays now to something calmer or livelier that is still near it.
// The first line that fits a kind of music counts; the last fits all.
const NEAR_IT = [
  [/metal|hardcore|punk|grunge/, ["alternative rock", "soft rock"], ["metal", "hard rock"]],
  [/rock|indie/, ["soft rock", "acoustic"], ["hard rock", "punk"]],
  [/techno|house|trance|drum|electro|idm|intelligent|dance|edm/, ["ambient", "downtempo"], ["drum and bass", "techno"]],
  [/ambient|new age|downtempo|chill|lounge/, ["ambient", "meditation"], ["electronic", "house"]],
  [/jazz|blues|swing|soul|funk|bossa/, ["smooth jazz", "bossa nova"], ["swing", "funk"]],
  [/classical|baroque|opera|piano|romantic|symphon/, ["piano", "classical"], ["opera", "symphony"]],
  [/hip.?hop|rap|r&b|rnb|trap/, ["lofi", "soul"], ["hip hop", "trap"]],
  [/folk|country|acoustic|singer/, ["acoustic", "folk"], ["country", "bluegrass"]],
  [/./, ["chillout", "ambient"], ["dance", "80s"]],
];

const RATE = 48000;

export class Radio {
  constructor({ events, log = () => {}, find = findStations, start = spawn, patience = 9000, sure = 300, own = async () => [], places = null, who = artistNamed } = {}) {
    Object.assign(this, { events, log, find, start, patience, sure, own, places, who });
    this.line = ""; // what is playing, in a sentence
    this.now = null; // { name, country, tags, query }
    this.last = null;
    this.queue = [];
    this.procs = null;
    this.turn = 0;
    this.paused = false; // stopped by the person, not come to its end
    this.at = this.start0 = this.began = 0; // seconds into a file, and when it began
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
    const over = () => turn !== this.turn;
    const said = placeSaid(query);
    const what = said?.what ?? query;
    // Their own files, unless they named another place.
    const files = said ? [] : await this.own(what).catch((e) => (this.log(`own music: ${e.message}`), []));
    if (over()) return this.status();
    if (files.length) return await this.begin(files.map((f) => ({ ...f, tags: [], country: "", query })), "");
    const artist = await this.who(what).catch((e) => void this.log(`artists: ${e.message}`));
    if (over()) return this.status();
    // The service they use, for an artist; or the one they named, for anything.
    const place = (said || artist?.sure) && (await this.places?.mine(said?.on));
    if (over()) return this.status();
    if (place) return await this.elsewhere(place, artist?.name ?? what);
    if (artist?.sure) return await this.like(artist, query, over);
    const found = await this.find(what);
    if (over()) return this.status();
    if (found.length) return await this.begin(found.slice(0, 12).map((s) => ({ ...s, query })), "");
    if (artist) return (await this.places?.mine()) ? await this.play(artist.name) : await this.like(artist, query, over);
    // Somebody he does not know: the service they use may.
    const theirs = await this.places?.mine();
    if (over()) return this.status();
    if (theirs) return await this.elsewhere(theirs, what);
    return { playing: Boolean(this.now), none: `I know no artist and no radio station called "${what}"` };
  }

  async elsewhere(place, what) {
    await this.places.open(place, what);
    this.stop();
    return { playing: false, elsewhere: place.name, line: `${place.name} is open at ${what}. Press play there.` };
  }

  /** A station of that artist alone, or one with the same kind of music. */
  async like(artist, query, over) {
    const theirs = onlyOf(await this.find(artist.name), artist.name);
    if (over()) return this.status();
    if (theirs.length) return await this.begin(theirs.slice(0, 12).map((s) => ({ ...s, query })), "");
    for (const kind of artist.kinds.slice(0, 5)) {
      for (const tag of tagsOf(kind)) {
        const found = await this.find(tag);
        if (over()) return this.status();
        if (found.length) return await this.begin(found.slice(0, 12).map((s) => ({ ...s, query: tag })), `I have no recordings by ${artist.name} here. Instead, live radio with ${kind}: `);
      }
    }
    return { playing: Boolean(this.now), none: `I have no recordings by ${artist.name} here, and no station with music like that` };
  }

  /** What plays, in kinds of music: the artist's, or the station's own words. */
  async kinds() {
    const s = this.now ?? this.last;
    if (!s) return [];
    for (const name of [s.by, placeSaid(s.query ?? "")?.what ?? s.query]) {
      const a = name && (await this.who(name).catch(() => null));
      if (a?.kinds.length) return a.kinds;
    }
    return [s.query, ...(Array.isArray(s.tags) ? s.tags : [])].filter(Boolean);
  }

  /** how: "calm", "lively" or "like". Another station, chosen from what plays now. */
  async more(how) {
    const turn = ++this.turn;
    const over = () => turn !== this.turn;
    const on = this.now;
    const kinds = await this.kinds();
    if (over()) return this.status();
    const near = () => NEAR_IT.find(([re]) => kinds.some((k) => re.test(k.toLowerCase())))?.[how === "calm" ? 1 : 2] ?? NEAR_IT.at(-1)[how === "calm" ? 1 : 2];
    const tags = how === "like" ? [...new Set(kinds.slice(0, 5).flatMap(tagsOf))] : near();
    for (const tag of tags) {
      const found = (await this.find(tag)).filter((s) => s.name !== on?.name);
      if (over()) return this.status();
      const line = { calm: "Something calmer", lively: "Something livelier", like: "More like this" }[how];
      if (found.length) return await this.begin(found.slice(0, 12).map((s) => ({ ...s, query: tag })), `${line}, live radio with ${tag}: `);
    }
    return { playing: Boolean(this.now), none: "I found no station for that" };
  }

  async begin(queue, before) {
    [this.queue, this.before] = [queue, before];
    return await this.next();
  }

  /** The next station of the same kind, going round. */
  async next(byItself = false) {
    const turn = ++this.turn;
    if (!byItself) this.heard = 0;
    this.at = 0; // only a pause leaves a place to go on from
    for (let tries = Math.min(4, this.queue.length); tries > 0; tries--) {
      const s = this.queue.shift();
      this.queue.push(s);
      const from = s.from || 0;
      s.from = 0;
      if (await this.tune(s, turn, from)) {
        [this.paused, this.start0, this.began] = [false, from, Date.now()];
        this.now = this.last = { name: s.name, country: s.country, tags: s.tags, query: s.query, ...(s.path ? { file: true, by: s.by } : {}) };
        this.line = s.path ? `Playing ${s.name}${s.by ? ` by ${s.by}` : ""}, from your music.` : this.before ? `${this.before}${s.name}.` : `Playing ${s.name}, live radio.`;
        this.told();
        return this.status();
      }
      if (turn !== this.turn) return this.status();
      this.log(`radio: ${s.name} is silent, trying the next`);
    }
    this.now = null;
    this.told();
    return { playing: false, none: this.queue[0]?.path ? "your files are there, but they could not be played" : "the stations I tried are silent right now" };
  }

  async resume() {
    if (this.now || !this.last) return this.status();
    // Back to the one that was on, which went to the end of the round.
    this.queue.unshift(this.queue.pop());
    this.queue[0].from = this.at; // a file goes on where it was
    return await this.next(true);
  }

  /** The track before, of their own files. */
  async back() {
    this.queue.unshift(...this.queue.splice(-2));
    return await this.next();
  }

  stop() {
    this.turn++;
    if (this.now) this.at = this.now.file ? this.start0 + (Date.now() - this.began) / 1000 : 0;
    this.paused = true;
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
  tune(s, turn, at = 0) {
    this.end();
    return new Promise((resolve) => {
      const from = this.start("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", ...(s.path ? ["-protocol_whitelist", "file", ...(at ? ["-ss", at.toFixed(1)] : []), "-i", `file:${s.path}`] : ["-protocol_whitelist", "http,https,tcp,tls,crypto,hls,httpproxy", "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5", "-i", s.url]), "-vn", "-ac", "2", "-ar", String(RATE), "-f", "s16le", "-"], { stdio: ["ignore", "pipe", "ignore"] });
      const to = this.start("pw-cat", ["--playback", "--raw", "--rate", String(RATE), "--channels", "2", "--format", "s16", "--media-role", "Music", "-P", JSON.stringify({ "media.name": s.name, "application.name": "Virgil" }), "-"], { stdio: ["pipe", "ignore", "ignore"] });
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
      // Sound came, and the player took it: one that cannot play it is gone at once.
      from.stdout.once("data", () => setTimeout(() => settle(this.procs === mine), this.sure));
      from.stdout.pipe(to.stdin);
      to.stdin.on("error", () => {});
      to.on("exit", (code) => code && this.log(`radio: the sound program ended with ${code}`));
      const gone = () => {
        settle(false);
        if (this.procs !== mine) return;
        // It was playing and went away by itself: say so, do not pretend.
        this.end();
        this.now = null;
        // The end of a track of theirs: the next one, until all were heard.
        if (s.path && ++this.heard < this.queue.length) return void this.next(true).catch((e) => this.log(`next track: ${e.message}`));
        this.told();
      };
      // A file is read faster than it is heard: it ends when the sound does.
      from.on("error", gone).on("exit", (code) => (s.path && code === 0 ? undefined : gone()));
      to.on("error", gone).on("exit", gone);
    });
  }
}
