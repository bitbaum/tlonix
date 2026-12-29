export type Option = { value: string | number; label: string; detail?: string };

export type Setting = {
  id: string;
  name: string;
  group: string;
  synonyms?: string[];
  type: "number" | "toggle" | "choice" | "color" | "list" | "package" | "info";
  confirm?: number;
  after?: "login";
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  invert?: boolean;
  options?: Option[];
  optionsFrom?: string;
  level: "user" | "system";
  common?: number;
  keep?: boolean;
  /** Done, not set: opening something. */
  action?: boolean;
  pattern?: string;
};

export type Value = { value?: any; said?: string; error?: string };

export type CardItem = { id: string; name: string; from: string; to: string; value: any; keep: boolean; source: string; after?: "login"; confirmUntil?: number };
export type MoodOnCard = { id: string; name: string; say: string; level: number };
export type Card = { items: CardItem[]; sentence: string; mood?: MoodOnCard | null; failed?: { id: string; name: string; error: string }[]; reverted?: string[] };
export type Mood = { id: string; name: string; synonyms: string[]; say: string };

/** Something in the person's name that waits for their yes (server/products.mjs). */
export type Ask = { id: string; product: string; title: string; lines: string[]; hard: boolean; status: "waits" | "doing" | "done" | "failed" | "no"; said?: string; over?: boolean };
/** A program on trial, without being installed (server/trying.mjs). */
export type Trial = { id: string; name: string; attr: string; status: "looking" | "loading" | "asks" | "open" | "over" | "failed"; about: string; size: string; notes: string[]; line: string; gone?: boolean };
/** A World he is writing: its picture at dusk, noon, night and in snow. `drafts`: all that are kept; `looking`: fresh eyes are on it. */
export type Draft = { id: string; name: string; png: string; version?: number; drafts?: number[]; day?: boolean; looking?: boolean } | null;
/** Ideas for a World, to choose from. */
export type Sketches = { items: { n: number; name: string; idea: string; png?: string; drawing?: boolean; failed?: boolean }[] } | null;
/** What a model used: tokens, and dollars where the price is known (server/model/used.mjs). */
export type Use = { in: number; cached: number; out: number; usd: number | null; plan?: boolean };
export type SpentView = { months: { month: string; models: (Use & { model: string; answers: number })[] }[]; world: (Use & { id: string; model: string; answers: number }) | null };
/** His own desktop, as he sees it now (server/desk.mjs). */
export type DeskView = { on: boolean; png?: string; at?: number };
/** This computer on the person's page at tlonix.com, while a code waits; `picture` is that page, for a phone. */
export type TlonixView = { linked: boolean; name: string; code?: string; picture?: string };
/** This computer on the person's Loki account. `said` is the state in words, the same as in the chat. */
export type LokiView = { agent: boolean; key: boolean; running: boolean; known: boolean | null; name: string; said: string; code?: string; page?: string; trouble?: string };
export type HelpersView = { said: string; missing?: boolean; error?: string; level?: string; folders?: string[]; levels?: { id: string; name: string; means: string[]; stillPossible: string[] }[]; weak?: string[]; notes?: string[]; running?: number };
export type AccountView = { signedIn: boolean; name: string; asking: boolean; shut?: boolean };
/** Their mailbox. MailAbout: what an address needs before it can be connected. */
export type MailView = { connected: boolean; address?: string; place?: string; shut?: string };
/** Their calendars, without their links. */
export type CalendarsView = { calendars: { id: string; name: string; place: string }[]; shut?: string };
export type MailAbout = { ok: boolean; not?: string; name?: string; page?: string; need?: string; servers?: boolean };
export type Proposal = {
  id: string;
  kind: "install" | "timezone" | "language" | "chargeLimit" | "printing" | "terminal" | "localModel" | "edit" | "undo";
  value: string;
  status: "proposed" | "building" | "built" | "failed" | "switching" | "switched" | "refused" | "cancelled";
  sentence: string;
  file: string;
  lines: string;
  progress?: string;
  closure?: string[];
  otherChanges?: number;
  files?: string[];
  risk?: { level: "ordinary" | "careful" | "data"; why?: string };
};

export type Recent = { commit: string; at: number; text: string; undoable: boolean };
/** Settings that belong together, and their page (or pages) of System Settings. */
export type Place = { id: string; name: string; screen?: string; settings: string[]; screens?: Record<string, string> };
/** A page of Virgil's window that stands behind an area of Settings. */
export type MemoryView = { on: boolean; items: { id: string; text: string; at: number; here: boolean }[] };
export type AreaPage = "memory" | "worlds" | "desktop" | "keys" | "apps" | "models" | "speech" | "setup" | "recent";
/** One of the eight doors of Settings (catalogue.json): `says` are the settings whose values it shows. */
export type Area = { id: string; name: string; about: string; places: string[]; pages: AreaPage[]; says: string[] };
/** A page of KDE's System Settings on this computer (server/pages.mjs). */
export type SystemPage = { id: string; name: string; about: string; words: string[] };
/** This computer in a few facts (server/computer.mjs). */
export type Computer = {
  memory: { total: number; free: number };
  disk: { total: number; free: number } | null;
  battery: { percent: number | null; status: string | null } | null;
  version: string | null;
  /** By name; null: not known. */
  failed: string[] | null;
  /** Versions from before this one that the start menu offers. */
  earlier: number;
  struggles: { kind: "stopped" | "slow" | "closed"; at: number; cause: string; busiest: string[] }[] | null;
};
export type Group = { id: string; name: string };

/** Something Virgil noticed and offers to look into: one line, and the words it would act on. */
/** What speech is heard with (server/speech.mjs). */
export type SpeechModel = { id: string; name: string; note: string; maker: string; here: boolean; why: string | null; download: number; disk: number };
export type SpeechView = {
  /** A model's id, "online", "given" (the configuration's own), or null: not chosen yet. */
  now: string | null;
  best: string;
  free: number;
  metered: boolean;
  given: boolean;
  job: { id: string; stage: "download" | "engine"; done: number; total: number } | null;
  trouble: { id: string; message: string } | null;
  models: SpeechModel[];
  vendor: string | null;
  vendors: { id: string; label: string; keyUrl?: string; keyHint?: string }[];
};
/** The models that think on this computer (server/think.mjs), with what was measured (scripts/measure-model.mjs). */
export type ThinkModel = { id: string; name: string; note: string; maker: string; right: number; of: number; seconds: number; first: number; memory: number; here: boolean; why: string | null; download: number; disk: number };
export type ThinkView = {
  best: string | null;
  free: number;
  metered: boolean;
  job: { id: string; stage: "engine" | "download"; done: number; total: number } | null;
  trouble: { id: string; message: string } | null;
  models: ThinkModel[];
};
/** An online model as OpenRouter's public list has it (server/compare.mjs): dollars for a million tokens. */
export type Priced = { id: string; name: string; maker: string; reads: number | null; input: number; output: number; pictures: boolean; since: number | null };
export type Offer = { id: string; text: string; ask: string; open?: "apps" | "speech" | "setup"; action?: "update" | "fetch" };
export type App = {
  /** A nixpkgs package (installed by a build), or a web app (`id` and `web`). */
  attr?: string;
  id?: string;
  web?: string;
  name: string;
  summary: string;
  maker?: string;
  openSource?: boolean;
  home?: string;
  tradeoff?: string;
  /** The service it opens, when it is not made by them (ZapZap: WhatsApp). */
  notMadeBy?: string;
  installed: boolean;
};
/** What is playing now, or was. */
export type Playing = { playing: boolean; name?: string; country?: string; tags?: string[]; query?: string; file?: boolean; by?: string; last?: { name: string; file?: boolean } };
/** Which model answers: the choices, the pick ("" is automatic), and the person's own. */
/** The person's ChatGPT plan (server/model/chatgpt.mjs). */
export type ChatGptView = { signedIn: boolean; name: string; asking: boolean; shut?: boolean; models: { id: string; name: string }[] };
export type EngineSettings = { order: string[]; off: string[]; switching: boolean };
export type EngineStatus = { id: string; name: string; state: string; enabled: boolean };
export type AnswerEngine = { label?: string; notice?: string; unavailable?: boolean };
export type Models = { name: string; pick: string; own: { vendor: string; model: string; key: string } | null; kept: { vendor: string; model: string } | null; keys?: { vendor: string; models: string[] }[]; given: { kind: string; model: string; pays?: boolean }[]; claudePlan?: string; chatgpt?: ChatGptView | null; instead?: string | null; served: string | null; label?: string; engines?: EngineStatus[]; engineSettings?: EngineSettings; choices: string[]; vendors: { id: string; label: string; keyUrl?: string; keyHint?: string; modelExample?: string }[] };
export type Shelf = { id: string; title: string; apps: App[] };
