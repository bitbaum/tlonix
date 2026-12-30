// The music services a person uses here: a web app they added, or the program.
// "Play Aphex Twin" opens theirs at the artist; there they press play
// themselves, for Virgil has no way in and does not pretend to.

import { webApp } from "./apps.mjs";
import { launch, menuApps } from "./open.mjs";
import { addedWebApps, webLaunch } from "./webapps.mjs";

const q = encodeURIComponent;
// In this order, when there is more than one.
export const PLACES = [
  { id: "spotify", name: "Spotify", program: /^(com\.)?spotify(\.client)?(\.desktop)?$/i, open: (w) => `spotify:search:${q(w)}`, says: /spotify/ },
  { id: "spotify-web", name: "Spotify", open: (w) => `/search/${q(w)}/artists`, says: /spotify/ },
  { id: "youtube-music", name: "YouTube Music", open: (w) => `/search?q=${q(w)}`, says: /(?:youtube|yt) music/ },
  { id: "soundcloud", name: "SoundCloud", open: (w) => `/search?q=${q(w)}`, says: /sound ?cloud/ },
  { id: "bandcamp", name: "Bandcamp", open: (w) => `/search?q=${q(w)}`, says: /band ?camp/ },
  { id: "youtube", name: "YouTube", open: (w) => `/results?search_query=${q(w)}`, says: /youtube|yt/ },
];
const ON = new RegExp(`^(.+?) (?:on|in|from|auf|bei|sur|en|no|na) (${PLACES.map((p) => p.says.source).join("|")})$`, "i");

/** "aphex twin on spotify" → { what, on: [places] }, or null. */
export function placeSaid(text) {
  const m = ON.exec(String(text).trim());
  const on = m && PLACES.filter((p) => new RegExp(`^(?:${p.says.source})$`, "i").test(m[2]));
  return on?.length ? { what: m[1], on } : null;
}

export function musicPlaces({ added = addedWebApps, apps = menuApps, start } = {}) {
  return {
    /** The one to open: of those named, or of those the person has. */
    async mine(named) {
      const [web, menu] = await Promise.all([added(), apps()]);
      const has = (p) => (p.program ? menu.some((a) => p.program.test(String(a.file).split("/").pop())) : web.includes(p.id));
      // YouTube is there for films as well: only when they ask for it.
      if (named) return named.find(has) ?? named.find((p) => !p.program) ?? null;
      return PLACES.find((p) => p.id !== "youtube" && has(p)) ?? null;
    },
    async open(place, what) {
      if (place.program) return await launch("xdg-open", [place.open(what)], start);
      const { cmd, args } = await webLaunch(place.id, process.env, new URL(place.open(what), webApp(place.id).web).href);
      await launch(cmd, args, start);
    },
  };
}
