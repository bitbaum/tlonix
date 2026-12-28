import { SITE } from "@/lib/site";

/**
 * What a profile may hold, checked in one place: the routes, /me and the
 * tests read these and nothing else. Everything a person can type is bounded
 * here, before it reaches the database.
 */

/** The languages /me offers, each in its own name. The site's active ones first. */
export const LANGUAGES: ReadonlyArray<readonly [tag: string, name: string]> = [
  ["en", "English"],
  ["ru", "Русский"],
  ["de", "Deutsch"],
  ["fr", "Français"],
  ["es", "Español"],
  ["pt-BR", "Português"],
  ["ja", "日本語"],
  ["zh", "中文"],
  ["ko", "한국어"],
  ["ar", "العربية"],
  ["it", "Italiano"],
  ["rm", "Rumantsch"],
  ["nl", "Nederlands"],
  ["pl", "Polski"],
  ["uk", "Українська"],
  ["tr", "Türkçe"],
  ["he", "עברית"],
  ["hi", "हिन्दी"],
];
const LANGUAGE_TAGS = new Set(LANGUAGES.map(([tag]) => tag));
export const MAX_LANGUAGES = 8;
export const MAX_NAME = 80;
/** How many works one person may keep in "My library". The Library has 120. */
export const MAX_SAVED = 500;
export const MAX_FLAKE_URL = 200;

export const HARDWARE_PROFILES = ["full", "light"] as const;
export type HardwareProfile = (typeof HARDWARE_PROFILES)[number];

/** "auto" is the system's own default: the desktop decides by what the computer can draw. */
export const SKY_LOOKS = ["auto", "full", "calm", "still"] as const;
export type SkyLook = (typeof SKY_LOOKS)[number];

export const TERMINALS = [
  ["kitty-zellij", "Kitty + Zellij"],
  ["ghostty", "Ghostty"],
  ["alacritty", "Alacritty"],
  ["wezterm", "WezTerm"],
  ["konsole", "Konsole"],
] as const;
export type TerminalChoice = (typeof TERMINALS)[number][0];
const TERMINAL_IDS = new Set<string>(TERMINALS.map(([id]) => id));

/**
 * What was once offered on /me and may still be in a saved profile. The page
 * now asks one thing (a model on this computer, or not): the others wrote
 * lines no computer could build, because an address and a model were missing.
 */
export const AI_PROVIDERS = [
  ["none", "None chosen here"],
  ["local", "Local (Ollama)"],
  ["openai", "OpenAI"],
  ["anthropic", "Anthropic"],
  ["gemini", "Gemini"],
  ["openrouter", "OpenRouter"],
  ["deepseek", "DeepSeek"],
  ["groq", "Groq"],
  ["local-compat", "Local llama.cpp / vLLM"],
] as const;
export type AiProviderChoice = (typeof AI_PROVIDERS)[number][0];
const AI_PROVIDER_IDS = new Set<string>(AI_PROVIDERS.map(([id]) => id));

export const BACKUP_BACKENDS = [
  ["none", "Not set yet"],
  ["external-drive", "External drive"],
  ["home-nas", "Home NAS / server"],
  ["vps", "Own VPS"],
  ["s3", "S3-compatible bucket"],
  ["ipfs", "IPFS (encrypted pins)"],
] as const;
export type BackupBackend = (typeof BACKUP_BACKENDS)[number][0];
const BACKUP_IDS = new Set<string>(BACKUP_BACKENDS.map(([id]) => id));

export const WORLD_CHOICES = [
  ["lake", "Lake of stars"],
  ["foundry", "The steam works"],
  ["brutalist", "Rain quarter"],
  ["village", "Hearth lane"],
  ["babel", "The Library of Babel"],
  ["cathedral", "Biomechanical cathedral"],
  ["cyclical", "The cyclical night"],
  ["doorway", "The lit doorway"],
  ["forking", "The garden of forking paths"],
  ["garden", "Molecule garden"],
  ["neurons", "Neuron forest"],
  ["playa", "Uqbar"],
  ["playground", "The playground"],
  ["rotorelief", "The wheel over the sea"],
] as const;
const WORLD_IDS = new Set<string>(WORLD_CHOICES.map(([id]) => id));

/** Optional Tlonix machine & taste preferences stored on /me. */
export interface MachinePrefs {
  flakeUrl: string;
  hardwareProfile: HardwareProfile;
  skyLook: SkyLook;
  terminal: TerminalChoice;
  aiProvider: AiProviderChoice;
  backupBackend: BackupBackend;
  favoriteWorlds: string[];
}

export const DEFAULT_MACHINE_PREFS: MachinePrefs = {
  flakeUrl: "",
  hardwareProfile: "full",
  skyLook: "auto",
  terminal: "kitty-zellij",
  aiProvider: "none",
  backupBackend: "none",
  favoriteWorlds: [],
};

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

/** Validate and normalise optional machine preferences sent from /me. */
export function normaliseMachinePrefs(value: unknown): MachinePrefs | null {
  if (value === undefined || value === null) return { ...DEFAULT_MACHINE_PREFS };
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;

  let flakeUrl = "";
  if (raw.flakeUrl !== undefined && raw.flakeUrl !== null) {
    if (typeof raw.flakeUrl !== "string") return null;
    const trimmed = raw.flakeUrl.trim();
    if (trimmed.length > MAX_FLAKE_URL || INVISIBLE.test(trimmed)) return null;
    if (trimmed && !/^(https:\/\/|git@|github:|gitlab:|codeberg:)/i.test(trimmed)) return null;
    flakeUrl = trimmed;
  }

  const hardwareProfile =
    raw.hardwareProfile === undefined
      ? DEFAULT_MACHINE_PREFS.hardwareProfile
      : HARDWARE_PROFILES.includes(raw.hardwareProfile as HardwareProfile)
        ? (raw.hardwareProfile as HardwareProfile)
        : null;
  if (!hardwareProfile) return null;

  const skyLook =
    raw.skyLook === undefined
      ? DEFAULT_MACHINE_PREFS.skyLook
      : SKY_LOOKS.includes(raw.skyLook as SkyLook)
        ? (raw.skyLook as SkyLook)
        : null;
  if (!skyLook) return null;

  const terminal =
    raw.terminal === undefined
      ? DEFAULT_MACHINE_PREFS.terminal
      : typeof raw.terminal === "string" && TERMINAL_IDS.has(raw.terminal)
        ? (raw.terminal as TerminalChoice)
        : null;
  if (!terminal) return null;

  const aiProvider =
    raw.aiProvider === undefined
      ? DEFAULT_MACHINE_PREFS.aiProvider
      : typeof raw.aiProvider === "string" && AI_PROVIDER_IDS.has(raw.aiProvider)
        ? (raw.aiProvider as AiProviderChoice)
        : null;
  if (!aiProvider) return null;

  const backupBackend =
    raw.backupBackend === undefined
      ? DEFAULT_MACHINE_PREFS.backupBackend
      : typeof raw.backupBackend === "string" && BACKUP_IDS.has(raw.backupBackend)
        ? (raw.backupBackend as BackupBackend)
        : null;
  if (!backupBackend) return null;

  let favoriteWorlds: string[] = [];
  if (raw.favoriteWorlds !== undefined) {
    if (!Array.isArray(raw.favoriteWorlds) || raw.favoriteWorlds.length > WORLD_CHOICES.length) {
      return null;
    }
    if (!raw.favoriteWorlds.every((id) => typeof id === "string" && WORLD_IDS.has(id))) {
      return null;
    }
    const picked = new Set(raw.favoriteWorlds as string[]);
    favoriteWorlds = WORLD_CHOICES.map(([id]) => id).filter((id) => picked.has(id));
  }

  return {
    flakeUrl,
    hardwareProfile,
    skyLook,
    terminal,
    aiProvider,
    backupBackend,
    favoriteWorlds,
  };
}

/**
 * The lines a person's choices come to, for their configuration.nix. Every
 * line names an option the Tlonix module has and a value it accepts
 * (lib/config-truth.test.ts reads distro/modules/tlonix.nix and fails
 * otherwise), and only what differs from the system's own default is
 * written: a line nobody chose is a line to keep up for nothing.
 */
export function renderFlakeSnippet(prefs: MachinePrefs): string {
  const lines = ["tlonix.enable = true;", `tlonix.terminal = "${prefs.terminal}";`];
  if (prefs.skyLook !== "auto") lines.push(`tlonix.sky.look = "${prefs.skyLook}";`);
  if (prefs.hardwareProfile === "light") lines.push("tlonix.light.enable = true;");
  if (prefs.aiProvider === "local") lines.push("tlonix.ai.local.enable = true;");
  return lines.join("\n");
}

/**
 * A model served by somebody else, for the desktop: the three lines, with the
 * address the provider really has (the caller takes it from the one list of
 * vendors, @bitbaum/ai-kit's). The key is not part of a configuration.
 */
export function renderProviderSnippet(url: string, model: string): string {
  return [
    "tlonix.guide.provider = {",
    '  kind = "openai-compat";',
    `  url = "${url}";`,
    `  model = "${model}";`,
    "};",
  ].join("\n");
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
