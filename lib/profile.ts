import { SITE } from "@/lib/site";

/**
 * What a profile may hold, checked in one place: the routes, /me and the
 * tests read these and nothing else. Everything a person can type is bounded
 * here, before it reaches the database.
 */

/** The languages /me offers, each in its own name. The site's five first. */
export const LANGUAGES: ReadonlyArray<readonly [tag: string, name: string]> = [
  ["en", "English"],
  ["de", "Deutsch"],
  ["fr", "Français"],
  ["es", "Español"],
  ["pt-BR", "Português (Brasil)"],
  ["it", "Italiano"],
  ["rm", "Rumantsch"],
  ["nl", "Nederlands"],
  ["pl", "Polski"],
  ["ru", "Русский"],
  ["uk", "Українська"],
  ["tr", "Türkçe"],
  ["ar", "العربية"],
  ["he", "עברית"],
  ["hi", "हिन्दी"],
  ["zh", "中文"],
  ["ja", "日本語"],
  ["ko", "한국어"],
];
const LANGUAGE_TAGS = new Set(LANGUAGES.map(([tag]) => tag));
export const MAX_LANGUAGES = 8;
export const MAX_NAME = 80;
/** How many works one person may keep in "My library". The Library has 120. */
export const MAX_SAVED = 500;

// Control and format characters (bidi overrides included): never part of a name.
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/;

/** A display name: trimmed, at most 80 characters, no control characters. "" clears it. */
export function normaliseName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim().replace(/\s+/g, " ");
  if (name.length > MAX_NAME || INVISIBLE.test(name)) return null;
  return name;
}

/**
 * The avatar's one character: a single letter, digit or symbol as a person
 * sees it (one grapheme, so "É" and a flag are one), upper-cased where the
 * script has cases. "" or null clears it. Anything longer is refused.
 */
export function normaliseInitial(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const text = value.normalize("NFC").trim();
  if (!text || text.length > 16 || INVISIBLE.test(text) || /\s/.test(text)) return undefined;
  if (graphemes(text) !== 1) return undefined;
  if (!/[\p{L}\p{N}\p{S}]/u.test(text)) return undefined;
  // Upper case where it stays one character ("ß" would become "SS").
  const upper = text.toLocaleUpperCase();
  return graphemes(upper) === 1 ? upper : text;
}

function graphemes(text: string): number {
  return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
}

/** Languages from the list above, each once, in the list's order, at most eight. */
export function normaliseLanguages(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > LANGUAGES.length) return null;
  if (!value.every((tag) => typeof tag === "string" && LANGUAGE_TAGS.has(tag))) return null;
  const chosen = new Set(value as string[]);
  const ordered = LANGUAGES.map(([tag]) => tag).filter((tag) => chosen.has(tag));
  return ordered.length > MAX_LANGUAGES ? null : ordered;
}

/**
 * A Library entry's id as the page emits it in `data-work-id`: short,
 * lower-case letters, digits and dashes ("a01"). The server keeps nothing
 * else about a saved work; the title comes from the page.
 */
export function isWorkId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(value);
}

const xml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The avatar for a chosen initial: a small SVG as a data: address, so the
 * account menu (which shows an image or the name's initials) shows the
 * person's own letter, and no image is ever fetched or stored. The colours
 * are the site's accent and the ink on it (lib/site.ts).
 */
export function avatarFor(initial: string | null): string | null {
  if (!initial) return null;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" fill="${SITE.accentNight}"/>` +
    `<text x="32" y="33" text-anchor="middle" dominant-baseline="central" ` +
    `font-family="system-ui,sans-serif" font-size="30" font-weight="600" fill="${SITE.onAccent}">` +
    `${xml(initial)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
