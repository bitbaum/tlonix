// What Virgil plays, told to the desktop the way every player tells it
// (MPRIS): the control in the bar, the media keys and a headset's button
// then work for it. The name is on the bus only once something has played.

import dbus from "dbus-next";
import { sessionBus } from "./dbus.mjs";

const { Interface } = dbus.interface;
const { Variant } = dbus;
export const NAME = "org.mpris.MediaPlayer2.virgil";
const PATH = "/org/mpris/MediaPlayer2";

/** The player's state in MPRIS's words. Stopped by the person is "Paused": Play goes on. */
export function told(radio) {
  const s = radio.status();
  const t = s.playing ? s : s.last;
  const more = radio.queue.length > 1;
  return {
    PlaybackStatus: s.playing ? "Playing" : t && radio.paused ? "Paused" : "Stopped",
    Metadata: t
      ? { "mpris:trackid": new Variant("o", "/com/tlonix/Guide/Track"), "xesam:title": new Variant("s", t.name), "xesam:artist": new Variant("as", t.file ? [t.by].filter(Boolean) : ["Live radio"]) }
      : { "mpris:trackid": new Variant("o", "/org/mpris/MediaPlayer2/TrackList/NoTrack") },
    CanGoNext: Boolean(t && more),
    CanGoPrevious: Boolean(t?.file && more),
    CanPlay: Boolean(t),
    CanPause: Boolean(t),
  };
}

const READ = (signature) => ({ signature, access: "read" });
const CALL = () => ({ inSignature: "", outSignature: "" }); // dbus-next writes into it: one for each

class Root extends Interface {
  constructor(raise) {
    super("org.mpris.MediaPlayer2");
    Object.assign(this, { raise, Identity: "Virgil", DesktopEntry: "tlonix-guide", CanQuit: false, CanRaise: true, HasTrackList: false, SupportedUriSchemes: [], SupportedMimeTypes: [] });
  }
  Raise() {
    this.raise();
  }
  Quit() {}
}
Root.configureMembers({
  methods: { Raise: CALL(), Quit: CALL() },
  properties: { Identity: READ("s"), DesktopEntry: READ("s"), CanQuit: READ("b"), CanRaise: READ("b"), HasTrackList: READ("b"), SupportedUriSchemes: READ("as"), SupportedMimeTypes: READ("as") },
});

class Player extends Interface {
  constructor(radio, log) {
    super("org.mpris.MediaPlayer2.Player");
    Object.assign(this, { radio, log, Rate: 1, MinimumRate: 1, MaximumRate: 1, Volume: 1, CanSeek: false, CanControl: true }, told(radio));
  }
  // Answered at once; the sound follows when it is there.
  act(what) {
    Promise.resolve(this.radio[what]()).catch((e) => this.log(`player: ${e.message}`));
  }
  Play() {
    this.act("resume");
  }
  Pause() {
    if (this.radio.now) this.act("stop");
  }
  Stop() {
    this.Pause();
  }
  PlayPause() {
    this.act(this.radio.now ? "stop" : "resume");
  }
  Next() {
    if (this.CanGoNext) this.act("next");
  }
  Previous() {
    if (this.CanGoPrevious) this.act("back");
  }
}
Player.configureMembers({
  methods: { Play: CALL(), Pause: CALL(), Stop: CALL(), PlayPause: CALL(), Next: CALL(), Previous: CALL() },
  properties: { PlaybackStatus: READ("s"), Metadata: READ("a{sv}"), Rate: READ("d"), MinimumRate: READ("d"), MaximumRate: READ("d"), Volume: READ("d"), CanGoNext: READ("b"), CanGoPrevious: READ("b"), CanPlay: READ("b"), CanPause: READ("b"), CanSeek: READ("b"), CanControl: READ("b") },
});

/** Announce the radio from its first sound on. A bus that came back is told anew. */
export function announce(radio, events, { raise = () => {}, log = () => {}, bus = sessionBus } = {}) {
  let on = null;
  let player = null;
  const tell = async () => {
    if (!radio.last) return;
    const b = bus();
    if (on !== b) {
      on = b;
      player = new Player(radio, log);
      b.export(PATH, new Root(raise));
      b.export(PATH, player);
      await b.requestName(NAME, 0);
      return;
    }
    const now = told(radio);
    Object.assign(player, now);
    Interface.emitPropertiesChanged(player, now);
  };
  events.on("playing", () => void tell().catch((e) => ((on = null), log(`the desktop is not told what plays: ${e.message}`))));
}
