// Curated creator app catalogue for Virgil, plus strict validation for
// arbitrary nixpkgs attribute paths so a brand-new user can discover popular
// apps or install any package from nixpkgs safely without shell injection.

export const NIXPKGS_ATTR_RE = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,63}$/;

export function isValidNixpkgAttr(value) {
  return typeof value === "string" && NIXPKGS_ATTR_RE.test(value) && !value.includes("..") && !value.endsWith(".");
}

export const CURATED_APPS = [
  // Everyday: what most people look for on a new computer. Each summary says
  // what it is to somebody who has never heard its name, and says so where
  // the program is not made by the service it opens.
  { attr: "zapzap", name: "WhatsApp", category: "everyday", summary: "Your WhatsApp chats in a window of their own (ZapZap, an independent app around WhatsApp Web)", aliases: ["whatsapp", "whats app", "zapzap", "wa"], tags: ["chat", "messaging", "messenger"] },
  { attr: "telegram-desktop", name: "Telegram", category: "everyday", summary: "The Telegram messenger", aliases: ["telegram", "tg"], tags: ["chat", "messaging", "messenger"] },
  { attr: "spotify", name: "Spotify", category: "everyday", summary: "Music and podcasts from Spotify", aliases: [], tags: ["music", "streaming", "podcasts", "audio"] },
  { attr: "discord", name: "Discord", category: "everyday", summary: "Voice and text chat in communities", aliases: [], tags: ["chat", "messaging", "voice", "gaming"] },
  { attr: "slack", name: "Slack", category: "everyday", summary: "Chat for work teams", aliases: [], tags: ["chat", "messaging", "work"] },
  { attr: "zoom-us", name: "Zoom", category: "everyday", summary: "Video calls and meetings", aliases: ["zoom", "zoom.us"], tags: ["video", "calls", "meetings", "work"] },
  { attr: "bitwarden-desktop", name: "Bitwarden", category: "everyday", summary: "A password manager that works on all your devices", aliases: ["bitwarden"], tags: ["passwords", "security"] },
  { attr: "localsend", name: "LocalSend", category: "everyday", summary: "Send files to a phone or computer nearby, like AirDrop", aliases: ["airdrop", "local send"], tags: ["files", "share", "phone"] },

  // Browsers & Privacy
  { attr: "firefox", name: "Firefox", category: "browsers", summary: "Open-source web browser", aliases: ["mozilla firefox"], tags: ["browser", "web", "internet"] },
  { attr: "chromium", name: "Chromium", category: "browsers", summary: "Open-source Chromium web browser", aliases: ["chrome"], tags: ["browser", "web", "app mode"] },
  { attr: "brave", name: "Brave", category: "browsers", summary: "Privacy-focused Chromium browser with built-in ad blocker", aliases: ["brave browser"], tags: ["browser", "web", "privacy"] },
  { attr: "librewolf", name: "LibreWolf", category: "browsers", summary: "Privacy-hardened fork of Firefox", aliases: ["libre wolf"], tags: ["browser", "web", "privacy"] },
  { attr: "tor-browser", name: "Tor Browser", category: "privacy", summary: "Anonymous web browsing over the Tor network", aliases: ["tor", "tor browser", "torbrowser"], tags: ["browser", "privacy", "anonymity", "security"] },
  { attr: "simplex-chat-desktop", name: "SimpleX Chat", category: "privacy", summary: "Private messenger with zero user identifiers", aliases: ["simplex", "simplex chat"], tags: ["chat", "messaging", "privacy", "encrypted"] },
  { attr: "signal-desktop", name: "Signal", category: "privacy", summary: "End-to-end encrypted messaging app", aliases: ["signal"], tags: ["chat", "messaging", "privacy", "encrypted"] },
  { attr: "element-desktop", name: "Element", category: "privacy", summary: "Encrypted Matrix chat client", aliases: ["element", "matrix"], tags: ["chat", "messaging", "privacy"] },
  { attr: "tailscale", name: "Tailscale", category: "privacy", summary: "Zero-config WireGuard mesh VPN", aliases: ["tailscale vpn"], tags: ["vpn", "networking", "mesh", "wireguard", "remote"] },
  { attr: "keepassxc", name: "KeePassXC", category: "privacy", summary: "Local offline password manager", aliases: ["keepass", "password manager"], tags: ["passwords", "security", "privacy"] },

  // Editors & IDEs
  { attr: "vscode", name: "Visual Studio Code", category: "editors", summary: "Popular code editor with rich extension ecosystem", aliases: ["vs code", "code", "visual studio code"], tags: ["editor", "ide", "coding", "development"] },
  { attr: "vscodium", name: "VSCodium", category: "editors", summary: "Community-driven telemetry-free build of VS Code", aliases: ["codium"], tags: ["editor", "ide", "coding", "open source"] },
  { attr: "zed-editor", name: "Zed", category: "editors", summary: "High-performance multiplayer code editor written in Rust", aliases: ["zed"], tags: ["editor", "ide", "coding", "fast"] },
  { attr: "neovim", name: "Neovim", category: "editors", summary: "Modern extensible Vim-based terminal editor", aliases: ["nvim", "vim"], tags: ["editor", "terminal", "coding"] },
  { attr: "helix", name: "Helix", category: "editors", summary: "Post-modern modal text editor with built-in LSP", aliases: ["hx"], tags: ["editor", "terminal", "coding"] },
  { attr: "emacs", name: "Emacs", category: "editors", summary: "Extensible customizable text editor and environment", aliases: ["gnu emacs"], tags: ["editor", "coding", "writing"] },
  { attr: "obsidian", name: "Obsidian", category: "editors", summary: "Local-first Markdown knowledge base and note taking", aliases: ["notes"], tags: ["notes", "markdown", "writing", "knowledge"] },

  // Creative: 3D, Graphics, Video, Audio
  { attr: "blender", name: "Blender", category: "creative", summary: "3D modeling, sculpting, animation, and rendering suite", aliases: ["3d"], tags: ["3d", "modeling", "animation", "rendering", "vfx", "creator"] },
  { attr: "gimp", name: "GIMP", category: "creative", summary: "Raster image editor and photo manipulation tool", aliases: ["photoshop"], tags: ["photo", "image", "graphics", "design", "creator"] },
  { attr: "inkscape", name: "Inkscape", category: "creative", summary: "Vector graphics and SVG illustration editor", aliases: ["illustrator", "svg"], tags: ["vector", "svg", "design", "illustration", "creator"] },
  { attr: "krita", name: "Krita", category: "creative", summary: "Digital painting, concept art, and illustration studio", aliases: ["painting"], tags: ["painting", "drawing", "illustration", "art", "creator"] },
  { attr: "darktable", name: "darktable", category: "creative", summary: "RAW photography workflow and virtual lighttable", aliases: ["lightroom", "raw"], tags: ["photo", "photography", "raw", "creator"] },
  { attr: "kdePackages.kdenlive", name: "Kdenlive", category: "creative", summary: "Free nonlinear multi-track video editor", aliases: ["kdenlive", "video editor"], tags: ["video", "editing", "film", "creator"] },
  { attr: "davinci-resolve", name: "DaVinci Resolve", category: "creative", summary: "Professional video editing, color grading, and post-production", aliases: ["davinci", "resolve", "davinci resolve"], tags: ["video", "editing", "color", "film", "creator"] },
  { attr: "obs-studio", name: "OBS Studio", category: "creative", summary: "Live streaming and screen recording studio", aliases: ["obs", "screen recorder"], tags: ["streaming", "recording", "video", "broadcast", "creator"] },
  { attr: "ardour", name: "Ardour", category: "creative", summary: "Digital audio workstation (DAW) for recording and mixing", aliases: ["daw"], tags: ["audio", "music", "daw", "recording", "mixing", "creator"] },
  { attr: "audacity", name: "Audacity", category: "creative", summary: "Multi-track audio editor and recorder", aliases: ["audio editor"], tags: ["audio", "podcast", "sound", "editing", "creator"] },
  { attr: "vlc", name: "VLC", category: "media", summary: "Versatile media player for almost any video or audio format", aliases: ["vlc media player"], tags: ["video", "audio", "media", "player"] },
  { attr: "mpv", name: "mpv", category: "media", summary: "Minimalist high-quality video player", aliases: ["mpv player"], tags: ["video", "media", "player"] },

  // Office & Productivity
  { attr: "libreoffice-qt6", name: "LibreOffice", category: "office", summary: "Complete office suite: Writer, Calc, Impress, Draw", aliases: ["libreoffice", "office", "word", "excel"], tags: ["documents", "spreadsheets", "slides", "office", "writing"] },
  { attr: "thunderbird", name: "Thunderbird", category: "office", summary: "Desktop email, calendar, and RSS client", aliases: ["email", "mail"], tags: ["email", "calendar", "office"] },
  { attr: "syncthing", name: "Syncthing", category: "office", summary: "Continuous peer-to-peer file synchronization without cloud servers", aliases: ["sync"], tags: ["files", "sync", "privacy", "p2p"] },

  // Gaming
  { attr: "steam", name: "Steam", category: "gaming", summary: "PC gaming store, launcher, and Proton compatibility layer", aliases: ["games"], tags: ["gaming", "games", "proton"] },
  { attr: "lutris", name: "Lutris", category: "gaming", summary: "Open gaming platform for Linux and Windows games", aliases: ["game launcher"], tags: ["gaming", "games"] },

  // Developer Toolchains & Containers
  { attr: "rustup", name: "Rust (rustup)", category: "dev", summary: "Rust toolchain installer (rustc, cargo, clippy, rustfmt)", aliases: ["rust", "cargo", "rustc"], tags: ["programming", "dev", "language", "compiler"] },
  { attr: "python3", name: "Python 3", category: "dev", summary: "Python 3 interpreter and standard library", aliases: ["python"], tags: ["programming", "dev", "language", "scripting", "ai"] },
  { attr: "go", name: "Go", category: "dev", summary: "Go programming language compiler and tools", aliases: ["golang"], tags: ["programming", "dev", "language", "compiler"] },
  { attr: "nodejs", name: "Node.js", category: "dev", summary: "JavaScript runtime and npm package manager", aliases: ["node", "node.js", "npm"], tags: ["programming", "dev", "javascript", "typescript"] },
  { attr: "pnpm", name: "pnpm", category: "dev", summary: "Fast disk-space efficient JavaScript package manager", aliases: [], tags: ["dev", "javascript", "node"] },
  { attr: "git", name: "Git", category: "dev", summary: "Distributed version control system", aliases: [], tags: ["dev", "vcs", "source control"] },
  { attr: "gh", name: "GitHub CLI", category: "dev", summary: "Official GitHub command-line tool", aliases: ["github cli", "github"], tags: ["dev", "git", "cli"] },
  { attr: "docker", name: "Docker", category: "dev", summary: "Container platform CLI and tooling", aliases: ["docker cli"], tags: ["containers", "dev", "devops"] },
  { attr: "podman", name: "Podman", category: "dev", summary: "Daemonless, rootless OCI container engine", aliases: ["containers"], tags: ["containers", "dev", "devops", "rootless"] },
  { attr: "ripgrep", name: "ripgrep", category: "dev", summary: "Ultra-fast recursive code search tool (rg)", aliases: ["rg"], tags: ["cli", "search", "dev"] },
  { attr: "fd", name: "fd", category: "dev", summary: "Simple, fast alternative to find", aliases: [], tags: ["cli", "search", "dev"] },
  { attr: "fzf", name: "fzf", category: "dev", summary: "Command-line fuzzy finder", aliases: [], tags: ["cli", "search", "dev"] },
  { attr: "jq", name: "jq", category: "dev", summary: "Lightweight command-line JSON processor", aliases: [], tags: ["cli", "json", "dev"] },

  // Terminals & Multiplexers
  { attr: "kitty", name: "Kitty", category: "terminals", summary: "GPU-accelerated modern terminal emulator", aliases: ["kitty terminal"], tags: ["terminal", "shell", "gpu"] },
  { attr: "ghostty", name: "Ghostty", category: "terminals", summary: "Fast, feature-rich native terminal emulator", aliases: ["ghostty terminal"], tags: ["terminal", "shell", "gpu"] },
  { attr: "alacritty", name: "Alacritty", category: "terminals", summary: "Minimalist GPU-accelerated terminal emulator", aliases: ["alacritty terminal"], tags: ["terminal", "shell", "gpu"] },
  { attr: "wezterm", name: "WezTerm", category: "terminals", summary: "GPU-accelerated Lua-configurable terminal and multiplexer", aliases: ["wezterm terminal"], tags: ["terminal", "shell", "gpu", "multiplexer"] },
  { attr: "zellij", name: "Zellij", category: "terminals", summary: "Modern terminal workspace and multiplexer", aliases: [], tags: ["terminal", "multiplexer", "panes"] },
  { attr: "tmux", name: "tmux", category: "terminals", summary: "Classic terminal multiplexer", aliases: [], tags: ["terminal", "multiplexer", "panes"] },
];

const BY_ALIAS = new Map();
for (const app of CURATED_APPS) {
  BY_ALIAS.set(app.attr.toLowerCase(), app.attr);
  BY_ALIAS.set(app.name.toLowerCase(), app.attr);
  for (const a of app.aliases || []) BY_ALIAS.set(a.toLowerCase(), app.attr);
}

/**
 * Resolve a friendly app name or alias ("obs", "kdenlive", "tor browser",
 * "simplex") to its canonical nixpkgs attribute path, or return the trimmed
 * input unchanged so arbitrary nixpkgs attribute paths pass through.
 */
export function resolveAppAttr(input) {
  if (typeof input !== "string") return input;
  const trimmed = input.trim();
  const hit = BY_ALIAS.get(trimmed.toLowerCase());
  return hit || trimmed;
}

/** What the window calls each shelf, in the order it shows them. */
export const SHELVES = [
  ["everyday", "Everyday"],
  ["browsers", "The web"],
  ["privacy", "Private and safe"],
  ["office", "Writing and mail"],
  ["creative", "Making things"],
  ["media", "Watching and listening"],
  ["gaming", "Games"],
  ["editors", "Writing code"],
  ["dev", "Tools for builders"],
  ["terminals", "Terminals"],
];

/** The catalogue as shelves, each app marked if this computer already has it. */
export function shelves(installed = []) {
  const have = new Set(installed);
  return SHELVES.map(([id, title]) => ({
    id,
    title,
    apps: CURATED_APPS.filter((a) => a.category === id).map(({ attr, name, summary }) => ({ attr, name, summary, installed: have.has(attr) })),
  })).filter((s) => s.apps.length);
}

/** Search the curated creator app catalogue by keyword and/or category. */
export function searchApps(query = "", { category = "", limit = 12 } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const cat = String(category || "").trim().toLowerCase();
  const pool = cat ? CURATED_APPS.filter((a) => a.category.toLowerCase().includes(cat)) : CURATED_APPS;
  if (!q) return pool.slice(0, limit).map(({ attr, name, category: c, summary }) => ({ attr, name, category: c, summary }));

  const terms = q.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const app of pool) {
    const hay = [app.attr, app.name, app.category, app.summary, ...(app.aliases || []), ...(app.tags || [])].join(" ").toLowerCase();
    let score = 0;
    if (app.attr.toLowerCase() === q || app.name.toLowerCase() === q || (app.aliases || []).some((a) => a.toLowerCase() === q)) score += 100;
    else if (app.attr.toLowerCase().startsWith(q) || app.name.toLowerCase().startsWith(q)) score += 40;
    for (const t of terms) {
      if (app.attr.toLowerCase().includes(t) || app.name.toLowerCase().includes(t)) score += 18;
      else if ((app.aliases || []).some((a) => a.toLowerCase().includes(t))) score += 15;
      else if (app.category.toLowerCase().includes(t) || (app.tags || []).some((x) => x.toLowerCase().includes(t))) score += 10;
      else if (hay.includes(t)) score += 5;
    }
    if (score > 0) scored.push({ score, app });
  }
  scored.sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name));
  return scored.slice(0, limit).map(({ app: { attr, name, category: c, summary } }) => ({ attr, name, category: c, summary }));
}
