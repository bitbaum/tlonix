/**
 * Canonical Screen Registry for Tlonix's Ask panel.
 *
 * Matches `@bitbaum/ai-kit/navigator`'s `ScreenDefinition` shape so the guide
 * proactively suggests the right Tlonix page after an answer, preserving the
 * visitor's current locale prefix (`/de/`, `/fr/`, `/es/`, `/pt-BR/`) when present.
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

const LOCALE_PREFIX_RE = /^\/(de|fr|es|pt-BR)(?:\/|$)/;

export const TLONIX_SCREENS: readonly TlonixScreen[] = [
  {
    id: "install",
    label: "Install",
    page: "install.html",
    whenToUse: "Step-by-step installation, image download, and first boot",
    keywords: ["install", "download", "iso", "usb", "boot", "setup", "flash"],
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

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/** Deterministically suggest up to `limit` Tlonix pages relevant to a turn. */
export function suggestTlonixScreens(
  text: string,
  currentRoute?: string | null,
  limit = 2,
): SuggestedTlonixScreen[] {
  const words = wordsOf(text);
  if (words.length === 0) return [];
  const currentPage = normalizedPage(currentRoute);
  const prefix = localePrefixOf(currentRoute);

  return TLONIX_SCREENS.filter((s) => s.page !== currentPage)
    .map((screen) => {
      let score = 0;
      const hay = [screen.id, screen.label, screen.whenToUse, ...screen.keywords]
        .join(" ")
        .toLowerCase();
      for (const w of words) {
        if (screen.id === w) score += 6;
        else if (screen.label.toLowerCase().includes(w)) score += 4;
        else if (screen.keywords.some((k) => k === w || k.includes(w))) score += 3;
        else if (hay.includes(w)) score += 1;
      }
      return { screen, score };
    })
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ screen }) => ({
      id: screen.id,
      label: screen.label,
      href: `${screen.translated ? prefix : ""}/${screen.page}`,
      reason: screen.whenToUse,
    }));
}
