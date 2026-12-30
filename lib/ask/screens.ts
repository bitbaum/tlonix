import { matchScreensForQuery, type ScreenDefinition } from "@bitbaum/ai-kit/navigator";

/**
 * Canonical Screen Registry for Tlonix's Ask panel.
 *
 * Uses `@bitbaum/ai-kit/navigator`'s `matchScreensForQuery` so the guide
 * shares the exact same screen-suggestion ranking as every Bitbaum product,
 * preserving the visitor's current locale prefix (`/de/`, `/fr/`, `/es/`, `/pt-BR/`)
 * when present.
 */

export interface TlonixScreen {
  id: string;
  label: string;
  page: string;
  whenToUse: string;
  keywords: readonly string[];
  translated?: boolean;
}

export interface SuggestedTlonixScreen {
  id: string;
  label: string;
  href: string;
  reason: string;
}

const LOCALE_PREFIX_RE = /^\/(ru|de|fr|es|pt-BR|ja|zh|ko|ar)(?:\/|$)/;

export const TLONIX_SCREENS: readonly TlonixScreen[] = [
  {
    id: "install",
    label: "Install",
    page: "install.html",
    whenToUse: "Download the preview USB installer ISO, or add Tlonix to NixOS in three commands",
    keywords: ["install", "download", "iso", "usb", "boot", "setup", "flash", "luks"],
    translated: true,
  },
  {
    id: "apps",
    label: "Apps & switching",
    page: "apps.html",
    whenToUse:
      "Terminals (Kitty + Zellij, Ghostty, Alacritty) and running or replacing Photoshop, Office, Ableton, Steam, and more",
    keywords: [
      "apps",
      "software",
      "photoshop",
      "adobe",
      "office",
      "excel",
      "word",
      "ableton",
      "steam",
      "games",
      "gaming",
      "terminal",
      "kitty",
      "zellij",
      "ghostty",
      "alacritty",
      "wezterm",
      "alternatives",
      "windows",
      "macos",
      "switch",
      "figma",
      "vscode",
      "cursor",
      "davinci",
    ],
    translated: true,
  },
  {
    id: "sovereignty",
    label: "Technologies of freedom",
    page: "sovereignty.html",
    whenToUse:
      "Where your data and backups live if your laptop is lost, plus private networks, open AI, robotics, and energy",
    keywords: [
      "cypherpunk",
      "freedom",
      "privacy",
      "simplex",
      "tor",
      "mesh",
      "meshtastic",
      "reticulum",
      "ipfs",
      "backup",
      "backups",
      "lost",
      "stolen",
      "reincarnation",
      "secrets",
      "age",
      "bitcoin",
      "lightning",
      "nostr",
      "starlink",
      "robotics",
      "ros",
      "drones",
      "energy",
      "substrata",
      "orangecat",
      "libhaven",
      "zk",
      "encryption",
    ],
    translated: true,
  },
  {
    id: "music",
    label: "Klangy (music)",
    page: "music.html",
    whenToUse:
      "Klangy, the music app: free recordings found by feeling, mixing two that fit, making a track from a sentence",
    keywords: [
      "music",
      "klangy",
      "audio",
      "soundkit",
      "listen",
      "classical",
      "ambient",
      "electronic",
      "studio",
      "tracks",
      "dj",
      "synth",
    ],
    translated: true,
  },
  {
    id: "guide",
    label: "The Guide (Virgil)",
    page: "guide.html",
    whenToUse: "See how Virgil helps run your system safely with explicit approval",
    keywords: ["guide", "virgil", "ai", "assistant", "voice", "agent", "local"],
    translated: true,
  },
  {
    id: "technology",
    label: "How it works",
    page: "technology.html",
    whenToUse: "NixOS layers, atomic generations, rollbacks, and the store",
    keywords: ["technology", "nixos", "rollback", "generations", "update", "breaks", "store"],
    translated: true,
  },
  {
    id: "hardware",
    label: "Hardware",
    page: "hardware.html",
    whenToUse: "Open laptops, home nodes, displays, and supported machines",
    keywords: ["hardware", "laptop", "device", "gpu", "display", "node", "robot"],
  },
  {
    id: "manual",
    label: "Manual",
    page: "manual.html",
    whenToUse: "Configuration, keys, shortcuts, and troubleshooting",
    keywords: ["manual", "config", "keys", "shortcut", "troubleshoot", "help", "docs"],
    translated: true,
  },
  {
    id: "whitepaper",
    label: "White paper",
    page: "whitepaper.html",
    whenToUse: "Architecture, trust model, and threat model",
    keywords: ["whitepaper", "security", "trust", "threat", "architecture", "paper"],
    translated: true,
  },
  {
    id: "worlds",
    label: "Worlds",
    page: "worlds.html",
    whenToUse: "Explore the live-sky desktop environments and daily worlds",
    keywords: ["worlds", "desktop", "wallpaper", "sky", "theme", "night"],
  },
  {
    id: "orbis",
    label: "The Orbis",
    page: "orbis.html",
    whenToUse: "How Tlonix machines check and verify each other's builds",
    keywords: ["orbis", "verify", "reproducible", "mesh", "network"],
  },
  {
    id: "mission",
    label: "Mission & Roadmap",
    page: "mission.html",
    whenToUse: "Why Tlonix exists, build order, funding, and what is planned",
    keywords: ["mission", "roadmap", "planned", "funding", "why", "contribute"],
    translated: true,
  },
  {
    id: "glossary",
    label: "Glossary",
    page: "glossary.html",
    whenToUse: "Plain-language definitions of Tlonix and NixOS terms",
    keywords: ["glossary", "meaning", "term", "definition", "words"],
    translated: true,
  },
];

function localePrefixOf(currentRoute?: string | null): string {
  if (!currentRoute) return "";
  const m = LOCALE_PREFIX_RE.exec(currentRoute);
  return m ? `/${m[1]}` : "";
}

function normalizedPage(route?: string | null): string {
  if (!route) return "";
  const stripped = route.replace(LOCALE_PREFIX_RE, "/").replace(/^\/+/, "");
  return stripped || "index.html";
}

const NAVIGATOR_SCREENS: ScreenDefinition[] = TLONIX_SCREENS.map((s) => ({
  id: s.id,
  label: s.label,
  href: `/${s.page}`,
  whenToUse: s.whenToUse,
  keywords: [...s.keywords],
}));

const SCREEN_BY_ID = new Map<string, TlonixScreen>(TLONIX_SCREENS.map((s) => [s.id, s]));

/** Deterministically suggest up to `limit` Tlonix pages relevant to a turn. */
export function suggestTlonixScreens(
  text: string,
  currentRoute?: string | null,
  limit = 2,
): SuggestedTlonixScreen[] {
  const currentPage = normalizedPage(currentRoute);
  const prefix = localePrefixOf(currentRoute);
  const matched = matchScreensForQuery(
    NAVIGATOR_SCREENS,
    text,
    currentPage ? `/${currentPage}` : undefined,
    limit,
  );
  return matched
    .map((m) => {
      const screen = SCREEN_BY_ID.get(m.id);
      if (!screen || screen.page === currentPage) return null;
      return {
        id: screen.id,
        label: screen.label,
        href: `${screen.translated ? prefix : ""}/${screen.page}`,
        reason: screen.whenToUse,
      };
    })
    .filter((item): item is SuggestedTlonixScreen => item !== null);
}
