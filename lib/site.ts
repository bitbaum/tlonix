/**
 * What this server says about itself where the website's own files cannot:
 * in mail, on the two sign-up pages and in the Ask panel. The website itself
 * is site/, and its words live there.
 */
export const SITE = {
  name: "Tlonix",
  /** Where it is served. APP_URL in the box env overrides it (lib/http.ts). */
  url: "https://tlonix.orangecat.ch",
  /** The guide's name on the site; a visitor may call it something else. */
  guide: "Virgil",
  /** The one accent, night and day (site/style.css --accent, --accent-ink). */
  accent: "#b07d2b",
  accentNight: "#e8c07a",
  /** The ink on the accent (app/globals.css --on-accent), for an avatar drawn as an image. */
  onAccent: "#14100a",
} as const;
