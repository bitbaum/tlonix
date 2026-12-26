// What Tlonix follows in research: one list, asked by two things.
//
//   scripts/library-watch.mjs   weekly, proposes papers for the Library in an issue
//   lib/frontier.ts             the Frontier page: what is new, as it is published
//
// `id` is the topic's name in an address and in the Frontier's data, so it
// never changes once published. `shelf` is the Library's letter where the
// shelf exists (site/library.html), null for a topic the Library has no shelf
// for. Phrases are searched quoted; context words in a title raise relevance;
// an excluded word drops the item (@bitbaum/sciencekit's `relevance`).

/**
 * @typedef {{ id: string, name: string, shelf: string | null,
 *   query: import("@bitbaum/sciencekit").ScienceQuery }} Topic
 */

/** @type {Topic[]} */
export const TOPICS = [
  {
    id: "self-improvement",
    name: "Intelligence explosion and recursive self-improvement",
    shelf: null,
    query: {
      phrases: [
        "recursive self-improvement",
        "intelligence explosion",
        "self-improving agent",
        "self-improving AI",
        "automated AI research",
      ],
      context: ["agent", "agents", "ai", "model", "models", "recursive"],
    },
  },
  {
    id: "computer-agents",
    name: "Agents that run computers",
    shelf: null,
    query: {
      phrases: [
        "computer use agent",
        "computer-use agent",
        "GUI agent",
        "OS agents",
        "operating system agent",
        "software engineering agent",
        "SWE-bench",
      ],
      context: ["agent", "agents", "desktop", "gui", "benchmark", "software"],
    },
  },
  {
    id: "open-worlds",
    name: "Open-endedness and generated worlds",
    shelf: null,
    query: {
      phrases: [
        "open-endedness",
        "open-ended learning",
        "open-ended evolution",
        "generative world model",
        "interactive world model",
        "procedural content generation",
      ],
      context: ["world", "worlds", "environment", "environments", "agents", "open ended"],
    },
  },
  {
    id: "reproducible-systems",
    name: "Declarative, reproducible systems",
    shelf: "E",
    query: {
      phrases: [
        "reproducible builds",
        "bit-for-bit reproducible",
        "NixOS",
        "Nix package manager",
        "GNU Guix",
        "functional package management",
        "declarative configuration",
        "hermetic build",
      ],
      context: ["reproducible", "build", "builds", "package", "packages", "nix", "deployment"],
    },
  },
  {
    id: "verifying-machines",
    name: "Machines that verify each other",
    shelf: "F",
    query: {
      phrases: [
        "verifiable computation",
        "zero-knowledge proof",
        "zkSNARK",
        "succinct argument",
        "Byzantine fault tolerance",
        "consensus protocol",
      ],
      context: ["proof", "proofs", "verifiable", "consensus", "zero knowledge", "snark"],
      // "consensus" in control theory: agents agreeing on a state, not machines on a ledger
      exclude: ["multiagent", "multi agent systems", "flocking", "formation control"],
    },
  },
  {
    id: "models-and-agents",
    name: "Models and agents",
    shelf: "G",
    query: {
      phrases: [
        "small language model",
        "on-device language model",
        "local LLM",
        "tool use",
        "function calling",
        "tool-augmented language model",
      ],
      context: ["language model", "llm", "llms", "agent", "agents", "model"],
      exclude: ["primate", "primates", "chimpanzee", "crow", "crows", "monkey", "hominin"],
    },
  },
  {
    id: "progress",
    name: "Acceleration and progress studies",
    shelf: null,
    query: {
      phrases: [
        "progress studies",
        "AI for science",
        "automated scientific discovery",
        "AI-driven scientific discovery",
        "transformative AI",
        "explosive growth",
      ],
      context: ["ai", "artificial intelligence", "growth", "science", "progress", "discovery"],
    },
  },
  {
    id: "minds-joined",
    name: "Minds joined (brain-computer interfaces)",
    shelf: "I",
    query: {
      phrases: [
        "brain-computer interface",
        "brain–computer interface",
        "neural interface",
        "speech neuroprosthesis",
        "intracortical",
      ],
      context: ["bci", "neural", "decoding", "speech", "implant", "cortex"],
    },
  },
  {
    id: "sky",
    name: "The sky and astronomy computation",
    shelf: "H",
    query: {
      phrases: [
        "planetary ephemerides",
        "ephemeris",
        "star catalog",
        "night sky brightness",
        "light pollution",
        "sky rendering",
      ],
      context: ["sky", "star", "stars", "planet", "planets", "ephemeris", "catalog", "telescope"],
    },
  },
  {
    id: "agent-security",
    name: "Security of AI agents",
    shelf: null,
    query: {
      phrases: [
        "prompt injection",
        "indirect prompt injection",
        "agent security",
        "LLM agent security",
        "agent sandboxing",
        "tool poisoning",
        "agent hijacking",
      ],
      context: ["agent", "agents", "llm", "llms", "security", "attack", "attacks", "defense"],
    },
  },
  {
    id: "post-quantum",
    name: "Cryptography after quantum computers",
    shelf: null,
    query: {
      phrases: [
        "post-quantum cryptography",
        "post-quantum signature",
        "quantum-safe",
        "quantum-resistant",
        "ML-KEM",
        "ML-DSA",
        "lattice-based cryptography",
        "harvest now, decrypt later",
      ],
      context: [
        "quantum",
        "cryptography",
        "cryptographic",
        "lattice",
        "signature",
        "key",
        "migration",
      ],
    },
  },
  {
    id: "verified-software",
    name: "Memory safety and proven software",
    shelf: null,
    query: {
      phrases: [
        "memory safety",
        "memory-safe language",
        "Rust verification",
        "verified compiler",
        "verified operating system",
        "seL4",
        "Lean 4",
        "translating C to Rust",
      ],
      context: [
        "rust",
        "verification",
        "verified",
        "proof",
        "kernel",
        "safety",
        "formal",
        "compiler",
      ],
    },
  },
  {
    id: "system-security",
    name: "Security of the operating system",
    shelf: null,
    query: {
      phrases: [
        "Linux kernel security",
        "application sandboxing",
        "capability-based security",
        "secure boot",
        "measured boot",
        "software supply chain security",
        "confidential computing",
        "trusted execution environment",
      ],
      context: [
        "kernel",
        "linux",
        "sandbox",
        "boot",
        "supply chain",
        "isolation",
        "os",
        "attestation",
      ],
    },
  },
  {
    id: "freedom-tech",
    name: "Money, privacy and the technologies of freedom",
    shelf: "D",
    query: {
      phrases: [
        "Bitcoin",
        "stablecoin",
        "central bank digital currency",
        "decentralized finance",
        "Lightning Network",
        "payment channel",
        "blockchain consensus",
        "proof of stake",
        "smart contract security",
        "financial privacy",
        "privacy-preserving payments",
        "censorship circumvention",
        "internet censorship",
        "censorship resistance",
        "mass surveillance",
        "anonymous communication",
        "end-to-end encryption",
        "self-sovereign identity",
      ],
      context: [
        "bitcoin",
        "blockchain",
        "ethereum",
        "stablecoin",
        "decentralized",
        "privacy",
        "private",
        "anonymous",
        "censorship",
        "surveillance",
        "encryption",
        "payment",
        "payments",
        "money",
        "currency",
      ],
      // the price of a coin is not what this topic is about
      exclude: [
        "price prediction",
        "price forecasting",
        "volatility",
        "trading",
        "hedging",
        "portfolio",
        "momentum",
        "federated learning",
        "ransomware",
        "aesthetics",
      ],
    },
  },
];
