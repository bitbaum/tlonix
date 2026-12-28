/**
 * The questions the guide offers before anything is asked: those of the page
 * the visitor is on. Each one must have an answer on the site (starters.test.ts
 * looks it up), and none may ask for a verdict in Tlonix's name.
 */
export interface PageStarters {
  /** The word beside the guide's name. */
  label: string;
  /** What the page is about, as it reads after "Ask about". */
  about: string;
  starters: readonly string[];
}

export const DEFAULT_STARTERS: readonly string[] = [
  "What is Tlonix, in plain words?",
  "How does it run on weak or old laptops?",
  "What works today, and what is only planned?",
  "What does Virgil do on my computer?",
];

/** About one paper of the Frontier; the first is what a paper picked from the list is asked. */
export const PAPER_STARTERS = [
  "What is this paper about, in plain words?",
  "What did the authors find, and how sure can we be?",
  "What is new here, compared with what came before?",
  "What are its limits and open questions?",
] as const;

/** How many of the papers on the screen are offered. */
export const OFFERED_PAPERS = 3;
export const paperStarter = (title: string): string => `Explain “${title}” in plain words`;

const tech = (label: string, about: string, starters: readonly string[]): PageStarters => ({
  label,
  about,
  starters,
});

export const PAGE_STARTERS: Readonly<Record<string, PageStarters>> = {
  "index.html": { label: "Start", about: "Tlonix", starters: DEFAULT_STARTERS },
  "library.html": {
    label: "Library",
    about: "books and ideas",
    starters: [
      "Why do we want what other people want? What does Girard say?",
      "What problem did Satoshi Nakamoto's Bitcoin paper solve?",
      "What is Popper's idea of how knowledge grows?",
      "What is the strongest case for Hoppe's view of democracy, and against it?",
    ],
  },
  "frontier.html": {
    label: "Frontier",
    about: "new research",
    starters: [
      "Where do the papers on the Frontier come from?",
      "What does “preprint, not peer reviewed” mean?",
    ],
  },
  "start.html": {
    label: "First steps",
    about: "your first hour",
    starters: [
      "Can I try Tlonix without changing my computer?",
      "What do I need before I install it?",
      "What is a good first change to make with Virgil?",
      "How do I go back if I don't like it?",
    ],
  },
  "install.html": {
    label: "Install",
    about: "installing",
    starters: [
      "I'm switching from Windows for the first time. Can you walk me through it?",
      "Can an older laptop with 4 GB RAM run Tlonix?",
      "How do I install Tlonix on top of NixOS?",
      "How do I turn off Secure Boot to boot from USB?",
    ],
  },
  "apps.html": {
    label: "Apps",
    about: "apps",
    starters: [
      "How do I run or replace Photoshop on Tlonix?",
      "How do I switch between Kitty + Zellij and Ghostty?",
      "Do Steam games and Office work on Tlonix?",
      "What private messengers run cleanly on Tlonix?",
    ],
  },
  "hardware.html": {
    label: "Hardware",
    about: "hardware",
    starters: [
      "Which laptop has Tlonix been checked on?",
      "Can I use a second-hand computer?",
      "Can I buy a computer with Tlonix on it?",
      "What does Tlonix cost?",
    ],
  },
  "technology.html": {
    label: "Technology",
    about: "how it works",
    starters: [
      "What happens when an update breaks something?",
      "How does Tlonix run on weak or old laptops?",
      "How does Tlonix compare with macOS and NixOS?",
      "What works in Tlonix today?",
    ],
  },
  "manual.html": {
    label: "Manual",
    about: "using Tlonix",
    starters: [
      "How do I roll back a bad system update?",
      "What network calls does Tlonix make on its own?",
      "How do I switch between Full and Light profiles?",
      "How does the flake layout work?",
    ],
  },
  "guide.html": {
    label: "Virgil",
    about: "Virgil",
    starters: [
      "Which AI models and providers can Virgil use?",
      "How does Virgil's Keep and Undo approval work?",
      "Can Virgil run completely offline with Ollama?",
      "What settings can Virgil change today?",
    ],
  },
  "worlds.html": {
    label: "Worlds",
    about: "Worlds",
    starters: [
      "How do Full, Calm, and Still looks work?",
      "How do Worlds change each day?",
      "How can I make a World of my own?",
      "Does the sky send my exact location?",
    ],
  },
  "sky.html": {
    label: "The sky",
    about: "the sky",
    starters: [
      "How is the live sky computed?",
      "What data leaves my computer for weather?",
      "How do I install just the sky wallpaper?",
      "How do Full, Calm, and Still looks save CPU?",
    ],
  },
  "music.html": {
    label: "Music",
    about: "music",
    starters: [
      "What can I do in Klangy?",
      "How do I mix two pieces that fit?",
      "Can Klangy make new music?",
      "Is all the music free to share?",
    ],
  },
  "sovereignty.html": {
    label: "Freedom tech",
    about: "technologies of freedom",
    starters: [
      "Where are my files and secrets kept if my laptop is lost?",
      "How does Tlonix stay model-agnostic?",
      "How do SimpleX, Tor, and IPFS work on Linux?",
      "What are Lightning and zero-knowledge proofs for?",
    ],
  },
  "mission.html": {
    label: "Mission",
    about: "where it is going",
    starters: [
      "What is Tlonix for, in one paragraph?",
      "What comes after the first laptop?",
      "Which principles does Tlonix hold to?",
      "What is only an idea so far?",
    ],
  },
  "thesis.html": {
    label: "Thesis",
    about: "the twelve claims",
    starters: [
      "What are the twelve claims, briefly?",
      "What would prove the thesis wrong?",
      "Why Nix and not the alternatives?",
      "What speaks against agents operating computers?",
    ],
  },
  "whitepaper.html": {
    label: "White paper",
    about: "the white paper",
    starters: [
      "What are the real limits of rollback?",
      "How does the change loop protect my system?",
      "What works today versus what is planned?",
      "How is trust verified outside the vendor?",
    ],
  },
  "orbis.html": {
    label: "Orbis",
    about: "the Orbis",
    starters: [
      "What is the Orbis, in plain words?",
      "How would machines pay each other?",
      "How can a build done elsewhere be checked?",
      "What is still unsolved in the Orbis?",
    ],
  },
  "spiral.html": {
    label: "Spiral",
    about: "the spiral",
    starters: [
      "Why is the sign of Tlonix a spiral?",
      "What are the two films from 1926?",
      "How is the spiral drawn from circles?",
    ],
  },
  "contribute.html": {
    label: "Contribute",
    about: "joining in",
    starters: [
      "What is a small first thing I could do?",
      "How can I help without writing code?",
      "How do I get Tlonix working on my own laptop and share it?",
      "Under which licence is Tlonix?",
    ],
  },
  "glossary.html": {
    label: "Glossary",
    about: "a word",
    starters: [
      "What is a generation?",
      "What is a flake?",
      "What does declarative mean?",
      "What is the Nix store?",
    ],
  },
  "log.html": {
    label: "Log",
    about: "what changed",
    starters: [
      "What can a World be made from?",
      "What changed in the Library?",
      "What is the Frontier?",
    ],
  },
  "privacy.html": {
    label: "Privacy",
    about: "privacy",
    starters: [
      "What does this site store about me?",
      "Where do my questions to Virgil go?",
      "Does the site use cookies or trackers?",
    ],
  },
  "tech-energy.html": tech("Energy", "energy", [
    "Why does abundant energy matter for progress?",
    "What are the three pillars of modern energy?",
    "What does Tlonix have to do with energy?",
  ]),
  "tech-fabrication.html": tech("Making things", "making things", [
    "How does a digital design become an object?",
    "Why does it help to produce locally?",
    "What does Tlonix have to do with fabrication?",
  ]),
  "tech-intelligence.html": tech("Open intelligence", "open AI", [
    "Why does it matter that AI models are open?",
    "What is a self-improving system that can be verified?",
    "How does Tlonix use open intelligence?",
  ]),
  "tech-linux.html": tech("Linux", "Linux", [
    "What is Linux, and why does nobody own it?",
    "How do the Linux distributions differ?",
    "Why is Tlonix built on Linux?",
  ]),
  "tech-messaging.html": tech("Messaging", "private messaging", [
    "What does end-to-end encryption protect, and what not?",
    "What is metadata, and why does it matter?",
    "Why does private speech matter for an open society?",
  ]),
  "tech-money.html": tech("Money", "money", [
    "What is Lightning for?",
    "What does a zero-knowledge proof prove?",
    "Why does financial freedom matter for builders?",
  ]),
  "tech-networks.html": tech("Networks", "networks", [
    "How do you stay connected when the internet is cut?",
    "What are the four layers of network independence?",
    "What are Tor and WireGuard for?",
  ]),
  "tech-reincarnation.html": tech("Reincarnation", "reincarnation", [
    "How does a system come back on another computer?",
    "What are the three layers instead of one disk?",
    "What do I have to back up myself?",
  ]),
  "tech-robotics.html": tech("Robotics", "robotics", [
    "Why should a robot's software be reproducible?",
    "Why does open robotics matter?",
    "What does Tlonix have to do with robots?",
  ]),
  "tech-storage.html": tech("Storage", "storage", [
    "What does it mean to name a file by its content?",
    "How do IPFS and BitTorrent keep files available?",
    "How does the Nix store use this?",
  ]),
};

/** The page a route is: without its language, and with the ending a clean address leaves out. */
export function pageKey(route: string | null | undefined): string {
  if (!route) return "";
  const page =
    route
      .split(/[?#]/)[0]
      ?.replace(/^\/(ru|de|fr|es|pt-BR|ja|zh|ko|ar)(?:\/|$)/, "/")
      .replace(/^\/+/, "") || "index.html";
  return page.includes(".") ? page : `${page}.html`;
}
