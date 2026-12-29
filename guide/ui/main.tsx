// Virgil's window (DESIGN.md §9). One line to say what you want, and nothing
// else until there is something to show. Then, in this order: the
// conversation with the steps Virgil took, what changed (Keep · Undo), what
// waits for approval, and, while typing, the settings the words name as live
// controls. The window is exactly as tall as that content.

import { StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ChatHistory, ChatMessage, ChatThread, Composer, DEFAULT_CHAT_APP_LABELS, DEFAULT_THREAD_LABELS, ThinkingRow, useAttachments, useDictation, type ChatMessageData, type ThinkingStep } from "@bitbaum/chatkit/react";
import { deriveTitle, filterConversations, newId, type ConversationSummary } from "@bitbaum/chatkit";
import type { Attachment } from "@bitbaum/chatkit";
import type { AnotherAnswer, ComposerHandle, RichRenderers } from "@bitbaum/chatkit/react";
import katex from "katex";
import "@bitbaum/chatkit/styles.css";
import "./styles.css";
import { OFF, ON, direction, match, normalise, typedNumber } from "../shared/match.mjs";
import { LEVEL_STEP, matchMoods } from "../shared/moods.mjs";
import { ago, api, stream, transcribe } from "./api";
import { Desks } from "./desks";
import { AppRow, Apps } from "./apps";
import { CodingHelpers } from "./helpers";
import { Keys } from "./keys";
import { readFile } from "./files";
import { DraftPicture, SketchCards, used as spentWords, WhatItTakes } from "./making";
import { freeOnline, modelName, ModelMenu, Models as ModelsPage, USAGE } from "./models";
import { Setup } from "./setup";
import { Speech } from "./speech";
import { Control, fmt } from "./controls";
import { NowPlaying } from "./playing";
import { PlaceView } from "./place";
import { MemoryPage } from "./memory";
import { Account, LokiHere, CalendarsBox, Mailbox, BEHIND, findPages, Privacy, SettingsArea, SettingsHome, SystemPages, ThisComputer, type Asked } from "./settings";
import { Pages, Rail, RailButton, type Page, Me } from "./rail";
import type { AccountView, HelpersView, LokiView, CalendarsView, MailView, TlonixView, MemoryView, AnswerEngine, Area, AreaPage, Ask, DeskView, Draft, SystemPage, Models, Playing, Place, App, Card, CardItem, Mood, Offer, Option, Proposal, Trial, Recent, Setting, Sketches, SpeechView, ThinkView, Use, Value } from "./types";

type Said = { text: string; attachments: Attachment[]; page?: string };
/** An attachment as the file the paperclip would have read. */
const asFile = (a: Attachment) =>
  a.kind === "image"
    ? new File([Uint8Array.from(atob(a.dataBase64), (c) => c.charCodeAt(0))], a.name, { type: a.mimeType })
    : new File([a.content], a.name, { type: "text/plain" });

const LONG = 2000; // letters: longer than any wish that is done without a model
// Formulas, drawn by the browser itself from what KaTeX makes of them.
const RENDERERS: RichRenderers = {
  math: (tex, { display }) => {
    try {
      return <span dangerouslySetInnerHTML={{ __html: katex.renderToString(tex, { displayMode: display, output: "mathml", throwOnError: true, strict: false, trust: false }) }} />;
    } catch {
      return null; // half written, or not TeX: its own letters are shown
    }
  },
};
// Pictures, screenshots and text files, as chatkit reads and shrinks them; the
// service passes them to whichever model answers.
const ATTACH = { maxFiles: 4, maxImageEdge: 1568, readFile };
// Six Worlds a day, a different six tomorrow: the picker stays small however
// many Worlds there are.
/** Made here, from a sentence (server/maker.mjs). */
const isOwn = (id: unknown) => String(id).startsWith("my-");

function todaysSix<T>(all: T[]): T[] {
  if (all.length <= 6) return all;
  const day = Math.floor(Date.now() / 86400000);
  return Array.from({ length: 6 }, (_, i) => all[(day + i) % all.length]!);
}

type Suggestion = { value: unknown; label: string } | null;

function suggest(s: Setting, cur: unknown, query: string, nudge: number): Suggestion {
  const q = normalise(query);
  if (s.level !== "user") return null;
  if (s.type === "number") {
    const n = typedNumber(q);
    const c = Number(cur);
    let target: number | null = null;
    if (n !== null && n >= s.min! && n <= s.max!) target = n;
    else if (nudge && Number.isFinite(c)) {
      const big = Math.max(s.step!, Math.round((s.max! - s.min!) / 10 / s.step!) * s.step!);
      const step = s.id === "textSize" || s.id === "cursorSize" ? s.step! : big;
      target = Math.min(s.max!, Math.max(s.min!, c + nudge * step));
    }
    if (target === null || target === c) return null;
    return { value: target, label: `→ ${fmt(s, target)}` };
  }
  if (s.type === "toggle") {
    if (ON.test(q)) return cur !== true ? { value: true, label: "Turn on" } : null;
    if (OFF.test(q)) return cur !== false ? { value: false, label: "Turn off" } : null;
    return { value: !cur, label: cur ? "Turn off" : "Turn on" };
  }
  if ((s.type === "choice" || s.type === "color") && s.options) {
    const hit = s.options.find((o) => o.value !== cur && (q.includes(normalise(o.label)) || q.split(" ").includes(normalise(String(o.value)))));
    if (hit) return { value: hit.value, label: `→ ${hit.label}` };
  }
  return null;
}

// What Virgil is doing, in the person's words: one line per tool call.
const short = (v: unknown, n = 48) => {
  const t = String(v ?? "");
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
function stepFor(name: string, input: any): ThinkingStep {
  switch (name) {
    case "installed_apps":
      return { label: "Looking at what is installed" };
    case "search_web":
      return { label: "Searching the web", detail: short(input?.query) };
    case "sketch_worlds":
      return { label: "Sketching three ideas" };
    case "world_guide":
    case "make_world":
      return { label: "Making a World", detail: short(String(input?.name || "")) };
    case "desk_open":
    case "desk_act":
    case "desk_look":
      return { label: "Working on his own desktop", detail: short(String(input?.url || "")) };
    case "my_products":
    case "use_product":
      return { label: "Looking into your account", detail: short(String(input?.name || "").replace(/^(orangecat|loki)_/, "").replaceAll("_", " ")) };
    case "calendar":
      return { label: input?.do === "add" ? "Filling in an appointment" : "Looking into your calendar" };
    case "mail":
      return { label: input?.do === "send" || input?.do === "draft" ? "Writing a mail" : "Looking into your mail" };
    case "loki_here":
      return { label: "Looking at Loki on this computer" };
    case "tlonix_here":
      return { label: "Looking at this computer's page at tlonix.com" };
    case "remember":
      return { label: "Remembering", detail: short(input?.words) };
    case "forget":
      return { label: "Forgetting" };
    case "read_page":
      return { label: "Reading", detail: short(String(input?.url || "").replace(/^https?:\/\/(www\.)?/, "")) };
    case "write_report":
      return { label: "Writing the report", detail: short(input?.title) };
    case "system_status":
      return { label: "Looking at the machine" };
    case "read_config":
      return input?.file ? { label: "Reading the configuration", detail: short(input.file) } : { label: "Finding the right file" };
    case "nix_option":
      return { label: "Checking an option", detail: short(input?.path) };
    case "search_packages":
    case "search_apps":
      return { label: "Searching for programs", detail: short(input?.query) };
    case "list_changes":
      return { label: "Reading what changed lately" };
    case "look_at_screen":
      return { label: input?.what === "screen" ? "Looking at your screen" : "Looking at the window you were in" };
    case "coding_helpers":
      return { label: input?.do === "set" ? "Setting what coding helpers may reach" : "Looking at what coding helpers may reach" };
    case "look_up_law":
      return { label: input?.do === "read" ? "Reading the law" : "Looking up the law", detail: short(input?.do === "read" ? "" : [input?.ideas ?? []].flat(2).join(" "), 80) };
    case "terminal":
      return { label: input?.do === "read" ? "Reading your terminal" : input?.do === "run" ? "In your terminal" : "Moving the windows", detail: short(input?.line, 80) };
    case "propose_config_edit":
      return { label: "Writing the change", detail: short(input?.summary, 80) };
    case "propose_system_change":
      return { label: "Preparing the change", detail: short(input?.value) };
    case "propose_undo":
      return { label: "Taking it back" };
    case "preview":
      return { label: "Applying it" };
    case "show_setting":
      return { label: "Showing you where it is" };
    case "keep":
      return { label: "Keeping it" };
    case "undo":
      return { label: "Putting it back" };
    case "play_music":
      return { label: "Music", detail: short(input?.what) };
    case "open_app":
      return { label: "Opening it", detail: short(input?.name) };
    case "list_worlds":
      return { label: "Looking at the Worlds" };
    default:
      return { label: "Reading your settings", detail: short(input?.query ?? input?.id) };
  }
}

const PROVIDER: Record<string, string> = { ollama: "a model on this computer", "openai-compat": "your model", local: "a model on this computer", "api-key": "your Anthropic key", "claude-cli": "your Claude Code" };
const EXAMPLES = ["bigger text", "play some jazz", "why is it slow?"];
const CHAT_LABELS = { ...DEFAULT_CHAT_APP_LABELS, today: "Chats", yesterday: "Chats", earlier: "Chats", noChats: "Nothing yet. What you say to Virgil is kept here, on this computer." };
const THREAD_LABELS = { ...DEFAULT_THREAD_LABELS, thinking: "Working", thought: "Worked", thoughtFor: "Worked for {time}" };
const NOBODY: ReadonlySet<string> = new Set();
const WAVE = (
  <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <path d="M3.500 8.500v3M7.200 5.500v9M10.900 3.500v13M14.600 6.500v7M17.500 9v2" />
  </svg>
);
// What a person can ask for, in their words. The first row needs no model.
const HELP: { what: string; say: string[]; model: boolean }[] = [
  { what: "Change how it looks and feels", say: ["bigger text", "darker", "a different World", "make it feel like autumn"], model: false },
  { what: "Make a World for your desktop, from a few words or your pictures", say: ["make me a World", "a World of one evening"], model: true },
  { what: "Play something", say: ["play some jazz", "something calm", "stop the music"], model: false },
  { what: "Get an app", say: ["apps", "whatsapp", "I need something to edit photos"], model: false },
  { what: "Fix something", say: ["why is it slow?", "the sound does not work"], model: true },
  { what: "Ask about this computer", say: ["what is filling the disk?", "what changed lately?"], model: true },
  { what: "Choose what Virgil thinks and hears with", say: ["models", "microphone"], model: false },
  { what: "Speak, or use the keys", say: ["keys"], model: false },
  { what: "Go back", say: ["undo the last change", "recent"], model: true },
];
// The Tlonix mark (site/img/brand/mark.svg), drawn here so it takes the accent.
const MARK = "M3.000 50.000a47.000 47.000 0 1 0 94.000 0a47.000 47.000 0 1 0 -94.000 0ZM25.501 43.610a33.840 33.840 0 1 0 67.680 0a33.840 33.840 0 1 0 -67.680 0ZM43.084 44.423a24.365 24.365 0 1 0 48.730 0a24.365 24.365 0 1 0 -48.730 0ZM53.994 48.632a17.543 17.543 0 1 0 35.085 0a17.543 17.543 0 1 0 -35.085 0ZM59.204 52.846a12.631 12.631 0 1 0 25.261 0a12.631 12.631 0 1 0 -25.261 0ZM60.951 55.305a9.094 9.094 0 1 0 18.188 0a9.094 9.094 0 1 0 -18.188 0ZM61.371 55.829a6.548 6.548 0 1 0 13.096 0a6.548 6.548 0 1 0 -13.096 0ZM61.791 55.131a4.714 4.714 0 1 0 9.429 0a4.714 4.714 0 1 0 -9.429 0Z";
const STAR = "M66.51 46.64 C68.20 53.43 68.20 53.43 74.99 55.13 C68.20 56.83 68.20 56.83 66.51 63.62 C64.81 56.83 64.81 56.83 58.02 55.13 C64.81 53.43 64.81 53.43 66.51 46.64Z";
// A conversation left alone this long starts fresh the next time.
const FORGET_AFTER = 30 * 60 * 1000;
// Quiet for this long after speaking means the person is done.
const DONE_AFTER_MS = 2000;

function App() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [moods, setMoods] = useState<Mood[]>([]);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState<Said | null>(null); // said in the launcher, or a file's "Ask Virgil", on its way here
  const box = useRef<ComposerHandle>(null);
  const [waiting, setWaiting] = useState<{ id: string; text: string; attachments: Attachment[]; on?: Asked; chat: string }[]>([]); // written while he answers
  // Held here, not by the field: the small window and the large one draw a
  // field each, and what waits for its question must be in both.
  const files = useAttachments(ATTACH);
  const [card, setCard] = useState<Card>({ items: [], sentence: "" });
  const [recent, setRecent] = useState<Recent[]>([]);
  const [trials, setTrials] = useState<Record<string, Trial>>({}); // programs used without installing them
  const [asks, setAsks] = useState<Record<string, Ask>>({}); // in the person's name, waiting for their yes
  const [draft, setDraft] = useState<Draft>(null);
  const [sketches, setSketches] = useState<Sketches>(null);
  const [desk, setDesk] = useState<DeskView>({ on: false });
  const [memory, setMemory] = useState<MemoryView | null>(null);
  const [account, setAccount] = useState<AccountView | null>(null);
  const [loki, setLoki] = useState<LokiView | null>(null);
  const [tlonix, setTlonix] = useState<TlonixView | null>(null);
  const [calendars, setCalendars] = useState<CalendarsView | null>(null);
  const [mail, setMail] = useState<MailView | null>(null);
  const [helpers, setHelpers] = useState<HelpersView | null>(null);
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  // The answer being given, and in which conversation: it goes on there while
  // another one is read.
  const [running, setLive] = useState<{ chat: string; asked: string; text: string; steps: ThinkingStep[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [speech, setSpeech] = useState<SpeechView | null>(null);
  const [listenKeys, setListenKeys] = useState("");
  const [pressed, setPressed] = useState(0); // the speaking shortcut, each press
  const [released, setReleased] = useState(0); // and each time it was held and let go
  const [tapped, setTapped] = useState(false); // or only tapped: the take ends when the talking does
  const cancelTake = useRef<() => boolean>(() => false);
  const [fresh, setFresh] = useState(false);
  const [model, setModel] = useState<{ name: string }>({ name: "none" });
  const [offered, setOffered] = useState(false);
  // The answer whose doing can be taken back with one press: the newest one only.
  const [undoable, setUndoable] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [appHits, setAppHits] = useState<App[]>([]);
  // The apps Virgil looked up while answering, shown under his answer as
  // choices with Get, Add and Ask, so a wish for an app ends in a choice.
  const [appChoices, setAppChoices] = useState<App[]>([]);
  const [panel, setPanel] = useState<null | "worlds" | "desktop" | "recent" | "help" | "apps" | "chats" | "memory" | "speech" | "setup" | "keys" | "models" | "settings">(null);
  // Settings (settings.tsx): which door is open, and KDE's own pages behind it all.
  const [areas, setAreas] = useState<Area[]>([]);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [systemPages, setSystemPages] = useState<SystemPage[]>([]);
  // Asked from a page: the answer stands above the line, and the page stays.
  const [aside, setAside] = useState(false);
  // This conversation, and the ones before it (kept by the service, on this computer).
  const chatId = useRef(newId("c"));
  const openPage = useRef<(id: string) => void>(() => {}); // a page of the settings, asked for from the desktop
  const openTalk = useRef<(id: string, apps: App[]) => void>(() => {}); // a conversation held aloud, to be seen here
  const [chats, setChats] = useState<{ list: ConversationSummary[]; state: "loading" | "ready" | "error" }>({ list: [], state: "loading" });
  const [playing, setPlaying] = useState<Playing>({ playing: false });
  const [models, setModels] = useState<Models | null>(null);
  const [thinking, setThinking] = useState<ThinkView | null>(null);
  // Where a setting lives, shown under the conversation (place.tsx): the
  // setting it is about. Virgil's changes open it, and so do the person's.
  const [places, setPlaces] = useState<Place[]>([]);
  const [shownSetting, setShownSetting] = useState<string | null>(null);
  // The quick window of Meta+Space, or Virgil as an app window (shell/guide-shell.py).
  const [mode, setMode] = useState<"popup" | "app">("popup");
  // Wide enough for the side bar to stand beside the conversation; narrower,
  // it lies over it and closes once something is chosen (styles.css, 860px).
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 860px)").matches);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 860px)");
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const [folded, setFolded] = useState(() => localStorage.getItem("rail") === "folded");
  const [over, setOver] = useState(false);
  const tellHeight = useRef<() => void>(() => {});
  const byId = useMemo(() => new Map(settings.map((s) => [s.id, s])), [settings]);
  const abort = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLElement | null>(null);
  const convoRef = useRef<HTMLDivElement | null>(null);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const asideRef = useRef<HTMLDivElement | null>(null);
  const hiddenAt = useRef(0);
  // What each of the person's messages carried, so Retry sends it again.
  const carried = useRef(new Map<string, Attachment[]>());
  const seen = useRef(new Map<string, ChatMessageData>()); // versions this window has shown

  const hits = useMemo(() => (query.trim() ? match(settings, query, { limit: panel === "settings" ? 6 : 3 }) : []), [settings, query, panel]);
  const moodHits = useMemo(() => (query.trim() ? (matchMoods(moods, query, { limit: 2 }) as { mood: Mood; score: number }[]) : []), [moods, query]);
  const place = mode === "app" && shownSetting ? places.find((p) => p.settings.includes(shownSetting)) : undefined;
  const typing = Boolean(query.trim());
  const live = running?.chat === chatId.current ? running : null;
  // The conversation he answers in, as it stood when another one was opened.
  const busy = useRef<string | null>(null);
  const thread = useRef(messages);
  thread.current = messages;
  const left = useRef<{ chat: string; messages: ChatMessageData[] } | null>(null);
  const leave = useCallback(() => {
    if (busy.current === chatId.current) left.current = { chat: chatId.current, messages: thread.current };
  }, []);
  const talking = messages.length > 0 || live !== null;
  const app = mode === "app";
  // The app window shows one thing at a time: the conversation, or a page.
  const page = app && Boolean((panel && panel !== "chats") || (place && !talking));
  const placeSettings = useMemo(() => (place ? place.settings.flatMap((id) => byId.get(id) ?? []) : []), [place, byId]);
  const area = panel === "settings" ? areas.find((a) => a.id === areaId) : undefined;
  const areaSettings = useMemo(() => (area ? places.filter((p) => area.places.includes(p.id)).flatMap((p) => p.settings.flatMap((id) => byId.get(id) ?? [])) : []), [area, places, byId]);
  // In a conversation a setting's place stands under the words; from anywhere
  // else it is a page of Settings, with the way back in view.
  const askedFrom = useRef<string | null>(null);
  const inSettings = useRef(true);
  inSettings.current = mode === "app" && (panel === "settings" || (messages.length === 0 && live === null));
  const show = useCallback(
    (id: string) => {
      const at = places.find((p) => p.settings.includes(id));
      // An answer asked for from a page stays on it: marked there, or not at all.
      if (askedFrom.current) return void (at && askedFrom.current === areas.find((a) => a.places.includes(at.id))?.id && setShownSetting(id));
      const behind = inSettings.current && at ? areas.find((a) => a.places.includes(at.id)) : undefined;
      setPanel(behind ? "settings" : null);
      setAreaId(behind?.id ?? null);
      setShownSetting(id);
    },
    [places, areas],
  );
  const showNow = useRef(show);
  showNow.current = show;
  const shownIds = useMemo(() => {
    const ids = new Set<string>(hits.map((h) => h.setting.id));
    if (panel === "worlds") for (const id of ["world", "wallpaperLook"]) if (byId.has(id)) ids.add(id);
    if (byId.has("deskStyle")) ids.add("deskStyle");
    for (const i of card.items) ids.add(i.id);
    for (const s of placeSettings) ids.add(s.id);
    for (const s of areaSettings) ids.add(s.id);
    if (panel === "settings" && !areaId) for (const a of areas) for (const id of a.says) if (byId.has(id)) ids.add(id);
    return [...ids];
  }, [hits, card, panel, byId, placeSettings, areaSettings, areas, areaId]);

  const loadValues = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const r = await api<{ values: Record<string, Value> }>("/api/values", { ids }).catch(() => null);
    // One without an answer says so: left open, it would shimmer for ever, and be asked for again at once.
    const none = Object.fromEntries(ids.map((id) => [id, { error: "it did not answer" }]));
    setValues((v) => ({ ...none, ...v, ...r?.values }));
  }, []);

  const loadOptions = useCallback(
    async (id: string) => {
      const s = byId.get(id);
      if (!s?.optionsFrom || options[id]) return;
      const r = await api<{ options: Option[] }>(`/api/options?id=${encodeURIComponent(id)}`).catch(() => null);
      if (r) setOptions((o) => ({ ...o, [id]: r.options }));
    },
    [byId, options],
  );

  const refreshPlace = useCallback(() => void loadValues(placeSettings.map((s) => s.id)), [loadValues, placeSettings]);

  // Whether this computer is on their Loki account is looked up when they look.
  useEffect(() => {
    if (area?.id === "virgil") api<LokiView>("/api/loki").then(setLoki).catch(() => {});
    if (area?.id === "privacy") api<HelpersView>("/api/helpers").then(setHelpers).catch(() => {});
  }, [area?.id]);
  const refreshArea = useCallback(() => void loadValues(areaSettings.map((s) => s.id)), [loadValues, areaSettings]);

  const loadRecent = useCallback(async () => {
    const r = await api<{ recent: Recent[] }>("/api/recent").catch(() => null);
    if (r) setRecent(r.recent);
  }, []);

  const loadInfo = useCallback(() => {
    api<{ settings: Setting[]; places: Place[]; areas: Area[]; moods: Mood[]; speech: SpeechView; listenShortcut: string; welcome: boolean; model: string; models: Models; thinking: ThinkView; playing: Playing }>("/api/catalogue")
      .then((c) => {
        setSettings(c.settings);
        setPlaces(c.places || []);
        setAreas(c.areas || []);
        setMoods(c.moods || []);
        setSpeech(c.speech);
        setListenKeys(c.listenShortcut);
        setModels(c.models ?? null);
        setThinking(c.thinking ?? null);
        setPlaying(c.playing ?? { playing: false });
        setFresh(c.welcome);
        setModel({ name: c.model });
      })
      .catch(() => {});
    api<{ offers: Offer[] }>("/api/offers")
      .then((r) => setOffers(r.offers || []))
      .catch(() => {});
  }, []);

  const loadStanding = useCallback(() => {
    loadInfo();
    api<Card>("/api/pending").then(setCard).catch(() => {});
    api<DeskView>("/api/desk").then(setDesk).catch(() => {});
    api<MemoryView>("/api/memory").then(setMemory).catch(() => {});
    api<AccountView & { asks: Ask[] }>("/api/account")
      .then(({ asks, ...a }) => (setAccount(a), setAsks(Object.fromEntries(asks.map((x) => [x.id, x])))))
      .catch(() => {});
    api<LokiView>("/api/loki").then(setLoki).catch(() => {});
    api<TlonixView>("/api/tlonix").then(setTlonix).catch(() => {});
    api<CalendarsView>("/api/calendars").then(setCalendars).catch(() => {});
    api<MailView>("/api/mail").then(setMail).catch(() => {});
    api<{ trying: Trial[] }>("/api/trying").then((r) => setTrials(Object.fromEntries(r.trying.map((t) => [t.id, t])))).catch(() => {});
    api<{ proposals: Proposal[] }>("/api/system")
      .then((r) => setProposals(Object.fromEntries(r.proposals.map((p) => [p.id, p]))))
      .catch(() => {});
    loadRecent();
  }, [loadInfo, loadRecent]);
  useEffect(loadStanding, [loadStanding]);

  useEffect(() => {
    const missing = shownIds.filter((id) => !(id in values));
    loadValues(missing);
    for (const id of shownIds) loadOptions(id);
  }, [shownIds, values, loadValues, loadOptions]);

  // The window is as tall as its content: the page says how tall that is in
  // its title, and the window program follows (shell/guide-shell.py).
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const tell = () => {
      const pad = parseFloat(getComputedStyle(el.parentElement!).paddingTop) + parseFloat(getComputedStyle(el.parentElement!).paddingBottom);
      document.title = `Virgil ${Math.ceil(el.getBoundingClientRect().height + pad)}`;
    };
    tellHeight.current = tell;
    const ro = new ResizeObserver(tell);
    ro.observe(el);
    tell();
    return () => ro.disconnect();
  }, []);

  // An app the words name is offered while they are typed, with no model.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) return void setAppHits([]);
    const t = setTimeout(() => {
      api<{ apps: App[] }>(`/api/apps?q=${encodeURIComponent(q)}`)
        .then((r) => setAppHits(r.apps.slice(0, 4)))
        .catch(() => {});
    }, 120);
    return () => clearTimeout(t);
  }, [query]);

  // The newest thing is in view: a word of the answer, a step, a card to approve.
  // What waits for a yes comes before everything else.
  const stands = Object.values(proposals)
    .map((p) => p.id + p.status)
    .join();
  useEffect(() => {
    if (app) return; // one column that scrolls: chatkit's thread follows the question
    for (const el of [bodyRef.current, convoRef.current]) if (el) el.scrollTop = el.scrollHeight;
    bodyRef.current?.querySelector(".g-proposal")?.scrollIntoView({ block: "nearest" });
  }, [messages, live, stands, card.items.length]);
  // In the one column: what now waits for a yes comes into view, once.
  // (On a page it stands above the line, which is always in view.)
  useEffect(() => {
    if (page) dockRef.current?.querySelector(".g-proposal:last-of-type, .g-note")?.scrollIntoView({ block: "nearest" });
    else if (app) bodyRef.current?.querySelector(".g-proposal, .g-changed")?.scrollIntoView({ block: "nearest" });
  }, [stands, card.items.length, note]);
  // The answer beside a page follows its own end, never the page.
  useEffect(() => {
    if (asideRef.current) asideRef.current.scrollTop = asideRef.current.scrollHeight;
  }, [messages, live]);
  // Another page begins at its top; the conversation, and a page left for a
  // moment of typing, are where they were.
  const spot = app ? `${page ? `${panel ?? place?.id}/${areaId ?? ""}` : "chat"}${page && typing ? "?" : ""}` : "";
  const spots = useRef(new Map<string, number>());
  const lastSpot = useRef(spot);
  useLayoutEffect(() => {
    const el = splitRef.current;
    if (!el || lastSpot.current === spot) return;
    const back = spot === "chat" || lastSpot.current === `${spot}?`;
    lastSpot.current = spot;
    el.scrollTop = back ? (spots.current.get(spot) ?? 0) : 0;
  }, [spot]);
  // A letter typed anywhere goes to the line; Escape first closes the side bar lying over the page.
  const overNow = useRef(false);
  overNow.current = app && !wide && over;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape" && overNow.current) {
        e.preventDefault();
        e.stopPropagation();
        return setOver(false);
      }
      const at = e.target as HTMLElement;
      if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.altKey || e.metaKey || at.closest?.("input:not([type=range]), textarea, select, [contenteditable]")) return;
      (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);

  // The service tells the window what changed elsewhere (the model's previews, builds).
  useEffect(() => {
    const over = new AbortController();
    (async () => {
      while (!over.signal.aborted) {
        try {
          await stream("/api/events", undefined, (ev, data) => {
            if (ev === "pending") {
              setCard(data);
              if ((data as Card).reverted?.length) {
                setNote(`${(data as Card).reverted!.join(", ")} went back, because nobody said to keep it.`);
                setValues({});
              }
              setValues((v) => {
                const next = { ...v };
                for (const i of (data as Card).items) next[i.id] = { ...(next[i.id] || {}), value: i.value, said: i.to };
                return next;
              });
            } else if (ev === "memory") setMemory(data);
            else if (ev === "account") setAccount(data);
            else if (ev === "loki") setLoki(data);
            else if (ev === "tlonix") setTlonix(data);
            else if (ev === "calendars") setCalendars(data);
            else if (ev === "mail") setMail(data);
            else if (ev === "helpers") setHelpers(data);
            else if (ev === "account-trouble") setNote(data.message);
            else if (ev === "desk") setDesk(data);
            else if (ev === "draft") {
              const d = data as Draft;
              setDraft(d);
              if (d) setSketches(null);
              if (d) setSettings((all) => all.map((s) => (s.id === "world" && !s.options?.some((o) => o.value === d.id) ? { ...s, options: [...(s.options ?? []), { value: d.id, label: d.name }] } : s)));
            }
            else if (ev === "sketches") setSketches(data);
            else if (ev === "trying") setTrials(({ [data.id]: _, ...t }) => (data.gone ? t : { ...t, [data.id]: data }));
            else if (ev === "ask") setAsks(({ [data.id]: _, ...a }) => (data.over ? a : { ...a, [data.id]: data }));
            else if (ev === "playing") setPlaying(data);
            else if (ev === "speech") setSpeech(data);
            else if (ev === "thinking") setThinking(data);
            else if (ev === "models") {
              setModels(data);
              setModel({ name: (data as Models).name });
            }
            else if (ev === "listen") takePress();
            else if (ev === "released") setReleased((n) => n + 1);
            else if (ev === "tapped") setTapped(true);
            else if (ev === "show") showNow.current(String(data.id));
            else if (ev === "said")
              api<Said>("/api/said", {})
                .then((r) => (r.page ? openPage.current(r.page) : (r.text || r.attachments.length) && setSaid(r)))
                .catch(() => {});
            else if (ev === "chat")
              api<{ id: string | null; apps: App[] }>("/api/chat/shown", {})
                .then((r) => r.id && openTalk.current(r.id, r.apps))
                .catch(() => {});
            else if (ev === "recent") loadRecent();
            else if (ev === "system") {
              setProposals((p) => ({ ...p, [data.id]: data }));
              // Open, but behind another window: the desktop says that it waits.
              if (data.status === "built" && !document.hasFocus()) api("/api/system/unseen", { id: data.id }).catch(() => {});
            }
          }, over.signal);
        } catch {
          /* the service restarted: try again */
        }
        if (!over.signal.aborted) await new Promise((r) => setTimeout(r, 1000));
        // What happened in between was not heard: a build that ended must not go on turning here.
        if (!over.signal.aborted) (setValues({}), loadStanding());
      }
    })();
    return () => over.abort();
  }, [loadRecent, loadStanding]);

  // Nothing moves while the person works in another window (styles.css, data-away).
  // What comes in gently is there at once instead: standing still at its first
  // moment it would be invisible, and a card could wait for a yes unseen.
  useEffect(() => {
    const arrive = () => {
      if (!document.documentElement.hasAttribute("data-away")) return;
      for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
    };
    const look = () => {
      document.documentElement.toggleAttribute("data-away", !document.hasFocus());
      arrive();
    };
    look();
    for (const e of ["focus", "blur"]) window.addEventListener(e, look);
    document.addEventListener("animationstart", arrive, true);
    return () => {
      ["focus", "blur"].forEach((e) => window.removeEventListener(e, look));
      document.removeEventListener("animationstart", arrive, true);
    };
  }, []);

  // Called by the window program when it is shown or hidden.
  useEffect(() => {
    (window as any).__guide = {
      mode(m: "popup" | "app") {
        document.documentElement.dataset.mode = m;
        setMode(m);
      },
      shown() {
        if (hiddenAt.current && Date.now() - hiddenAt.current > FORGET_AFTER) {
          leave();
          setMessages([]);
          setSketches(null);
          chatId.current = newId("c");
          setAppChoices([]);
          setNote(null);
        }
        hiddenAt.current = 0; // becoming the app window is no new beginning
        setValues({});
        loadInfo();
        loadRecent();
        api("/api/warm", {}).catch(() => {});
        takePress();
        (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus();
      },
      /** Escape: a take is thrown away first; only then does the window close. */
      escape: () => cancelTake.current(),
      // The conversation stays: an answer or a build may finish while the
      // person is elsewhere, and is there when they come back.
      hidden() {
        cancelTake.current(); // never a microphone left open behind a closed window
        hiddenAt.current = Date.now();
        setQuery("");
        setPanel(null);
        setShownSetting(null);
        setAside(false);
        setProposals((p) => Object.fromEntries(Object.entries(p).filter(([, x]) => ["proposed", "building", "built", "switching"].includes(x.status))));
      },
    };
  }, [loadInfo, loadRecent]);

  // The shortcut was pressed: taken from the service once, so that a press
  // told twice (a window just starting, and its events) counts once.
  function takePress() {
    api<{ listen: boolean; tapped?: boolean }>("/api/listen/taken", {})
      .then((r) => {
        if (!r.listen) return;
        if (r.tapped) setTapped(true); // told before this window was there
        setPressed((n) => n + 1);
      })
      .catch(() => {});
  }

  const change = useCallback(
    async (id: string, value: unknown) => {
      setValues((v) => ({ ...v, [id]: { ...(v[id] || {}), value } }));
      try {
        const t0 = performance.now();
        await api("/api/preview", { id, value });
        (window as any).__lastApplyMs = Math.round(performance.now() - t0);
        setNote(null);
      } catch (e) {
        setNote((e as Error).message);
        loadValues([id]);
      }
    },
    [loadValues],
  );

  const applyMood = useCallback(async (id: string, level = 1) => {
    setNote(null);
    try {
      const t0 = performance.now();
      const r = await api<{ card: Card }>("/api/mood", { id, level });
      (window as any).__lastMoodMs = Math.round(performance.now() - t0);
      setCard(r.card);
      setValues({});
    } catch (e) {
      setNote((e as Error).message);
    }
  }, []);

  const propose = useCallback(async (kind: string, value: string) => {
    setNote(null);
    try {
      const p = await api<Proposal>("/api/system/propose", { kind, value });
      setProposals((x) => ({ ...x, [p.id]: p }));
    } catch (e) {
      setNote((e as Error).message);
    }
  }, []);

  const printing = useCallback(async () => {
    setNote(null);
    try {
      const r = await api<{ opened?: string; proposal?: Proposal }>("/api/printing", {});
      if (r.proposal) setProposals((x) => ({ ...x, [r.proposal!.id]: r.proposal! }));
      else setNote("This computer can find printers. Their page in System Settings is open.");
    } catch (e) {
      setNote((e as Error).message);
    }
  }, []);

  const used = useCallback(() => {
    if (!fresh) return;
    setFresh(false);
    api("/api/welcome/dismiss", {}).catch(() => {});
  }, [fresh]);

  // `where`: asked in other words, after this message (null: the first), or
  // this question again. Without it, at the end of the conversation.
  const ask = useCallback(async (text: string, attachments: Attachment[] = [], on?: Asked, where: { after?: string | null; again?: string; other?: string } = {}) => {
    // One answer at a time: the next question waits its turn, in sight. (What
    // is plain never comes here: "brighter" is done while he still answers.)
    if (busy.current) return setWaiting((w) => [...w, { id: newId("w"), text, attachments, on, chat: chatId.current }]);
    const mine = (busy.current = chatId.current);
    askedFrom.current = on ? (on.area ?? "") : null;
    setNote(null);
    const id = `${Date.now()}`;
    const t0 = Date.now();
    // The thread draws what went with the words: pictures small, files by name.
    const shown = attachments.map((a) => (a.kind === "image" ? { kind: "image" as const, name: a.name, previewUrl: `data:${a.mimeType};base64,${a.dataBase64}` } : { kind: "text" as const, name: a.name }));
    if (attachments.length) carried.current.set(where.again ?? `u${id}`, attachments);
    // What follows that place gives way; it stays reachable as a version.
    if (where.again) setMessages((m) => m.slice(0, m.findIndex((x) => x.id === where.again) + 1));
    else setMessages((m) => [...(where.after === undefined ? m : where.after === null ? [] : m.slice(0, m.findIndex((x) => x.id === where.after) + 1)), { id: `u${id}`, role: "user", content: text, ...(shown.length ? { attachments: shown } : {}) }]);
    setAppChoices([]);
    setSending(true);
    setAside(Boolean(on));
    if (!on) setPanel(null);
    setLive({ chat: mine, asked: text, text: "", steps: [] });
    let acc = "";
    let by = ""; // the model that answered
    let engine: AnswerEngine = {};
    let took: { used?: Use; drew?: boolean } = {}; // and what it used
    const steps: ThinkingStep[] = [];
    const ctl = new AbortController();
    abort.current = ctl;
    let failed: string | null = null;
    try {
      await stream(
        "/api/ask",
        { text, attachments, chat: chatId.current, id, ...where, ...(on ? { on } : {}) },
        (ev, data) => {
          if (ev === "done") {
            by = data.model || "";
            engine = { label: data.label, notice: data.notice, unavailable: data.unavailable };
            if (data.label && !where.other) setModels((m) => (m ? { ...m, served: by || null, label: data.label } : m));
          }
          if (ev === "done" && data.used) took = { used: data.used, drew: data.drew };
          if (ev === "text") {
            acc += data.text;
            setLive({ chat: mine, asked: text, text: acc, steps: [...steps] });
          } else if (ev === "reset") {
            acc = "";
            setLive({ chat: mine, asked: text, text: acc, steps: [...steps] });
          } else if (ev === "tool") {
            steps.push(stepFor(String(data.name || ""), data.input));
            setLive({ chat: mine, asked: text, text: acc, steps: [...steps] });
          } else if (ev === "error") failed = "Virgil couldn’t get an answer.";
          else if (ev === "done" && !data.ok && !data.stopped && !data.unavailable) failed = "Virgil couldn’t get an answer.";
          // The final words come from the service: the model's line, checked
          // against what was really changed, and the changes themselves.
          else if (ev === "done" && typeof data.text === "string" && data.text) {
            acc = data.text;
            if (chatId.current !== mine) return;
            setOffered(data.offer === "localModel");
            // The apps the answer talks about, as choices under it.
            if (Array.isArray(data.apps)) setAppChoices(data.apps);
            // He kept or forgot something about the person: one press takes it back.
            if (data.undo) setUndoable(`a${id}`);
          }
        },
        ctl.signal,
      );
    } catch {
      if (!ctl.signal.aborted) failed = "Virgil couldn’t reach the guide service.";
    }
    busy.current = null;
    left.current = null;
    askedFrom.current = null;
    setLive(null);
    setSending(false);
    if (chatId.current !== mine) return; // another conversation is open by now
    const did = steps.length ? { thinking: { steps, durationMs: Date.now() - t0 } } : {};
    const answer: ChatMessageData & AnswerEngine & { model?: string } = failed ? { id: `a${id}`, role: "assistant", content: acc, failed: true, failure: { message: failed }, ...did } : { id: `a${id}`, role: "assistant", content: acc || (ctl.signal.aborted ? "Stopped." : "I have no answer to that."), ...(by ? { model: by } : {}), ...engine, ...took, ...did };
    setMessages((m) => [...m, answer]);
    // Beside an earlier one: how many there are now, as it was kept.
    if (where.again || where.after !== undefined) {
      const kept = await api<{ chat: { messages: ChatMessageData[] } | null }>(`/api/chat?id=${encodeURIComponent(mine)}`).catch(() => null);
      const versions = new Map(kept?.chat?.messages.map((m) => [m.id, m.versions]));
      if (chatId.current === mine) setMessages((m) => m.map((x) => (versions.get(x.id) ? { ...x, versions: versions.get(x.id) } : x)));
    }
  }, []);

  // The quick window is one line and a card: the place opens in the app window.
  const showFrom = useCallback(
    (id: string) => {
      show(id);
      if (mode === "popup") api("/api/window", {}).catch(() => {});
    },
    [mode, show],
  );

  const loadChats = useCallback(() => {
    api<{ chats: ConversationSummary[] }>("/api/chats")
      .then((r) => setChats({ list: r.chats, state: "ready" }))
      .catch(() => setChats((c) => ({ ...c, state: "error" })));
  }, []);
  // The search: titles at once, and a moment later what was said in them.
  const [holding, setHolding] = useState<{ words: string; ids: string[] }>({ words: "", ids: [] });
  const looking = useRef<{ words: string; timer?: number }>({ words: "" });
  const searchChats = useCallback(
    (list: ConversationSummary[], query: string) => {
      const words = query.trim();
      if (words !== looking.current.words) {
        clearTimeout(looking.current.timer);
        looking.current = { words };
        if (words.length > 1)
          looking.current.timer = window.setTimeout(() => {
            api<{ ids: string[] }>(`/api/chats/holding?words=${encodeURIComponent(words)}`)
              .then(({ ids }) => words === looking.current.words && setHolding({ words, ids }))
              .catch(() => {}); // the titles are still searched
          }, 200);
      }
      const titled = filterConversations(list, query);
      return words && holding.words === words ? list.filter((c) => titled.includes(c) || holding.ids.includes(c.id)) : titled;
    },
    [holding],
  );
  // In the app window the chats are always in view, so the list follows them.
  useEffect(() => {
    if (mode === "app" && !sending) loadChats();
  }, [mode, sending, loadChats]);
  const togglePanel = (p: typeof panel) => {
    if (p === "chats") loadChats();
    setPanel((now) => (now === p ? null : p));
  };
  // The quick window closes when another one comes to the front (the browser,
  // for a key): what must outlive that happens in the window that stays.
  const stay = () => {
    if (mode === "popup") api("/api/window", {}).catch(() => {});
  };
  const openModels = () => {
    setAside(false);
    setPanel("models");
    stay();
  };
  const newChat = () => {
    leave();
    chatId.current = newId("c");
    setMessages([]);
    setSketches(null);
    setAppChoices([]);
    toChat();
    setNote(null);
  };
  /** From a page back to the conversation. */
  const toChat = () => {
    setPanel(null);
    setShownSetting(null);
    setAside(false);
    setOver(false);
  };
  const openChat = async (id: string) => {
    if (id === chatId.current && talking) return toChat();
    leave();
    if (left.current?.chat === id) {
      chatId.current = id;
      setAppChoices([]);
      setMessages(left.current.messages);
      return toChat();
    }
    try {
      const { chat } = await api<{ chat: { messages: ChatMessageData[] } | null }>(`/api/chat?id=${encodeURIComponent(id)}`);
      if (!chat) throw new Error("That conversation is gone.");
      chatId.current = id;
      setAppChoices([]);
      setMessages(chat.messages);
      toChat();
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  openTalk.current = async (id, apps) => {
    hiddenAt.current = 0; // the window coming up must not begin a new one over it
    leave();
    if (id === chatId.current) chatId.current = ""; // read again: more was said since
    await openChat(id);
    setAppChoices(apps);
  };
  // Shown at once; the list the service has is read again after.
  const changeChat = (path: string, body: { id: string; title?: string; pinned?: boolean }) =>
    api(path, body)
      .catch((e) => setNote(e.message))
      .then(loadChats);
  const useModels = (path: string, body: unknown) => {
    api<Models>(path, body)
      .then((m) => {
        setModels(m);
        setModel({ name: m.name });
      })
      .catch((e) => setNote(e.message));
  };

  const openSettings = useCallback(
    (id: string | null) => {
      setPanel("settings");
      setAreaId(id);
      setShownSetting(null);
      setAside(false);
      setQuery("");
      api<{ pages: SystemPage[] }>("/api/pages").then((r) => setSystemPages(r.pages)).catch(() => {});
      if (mode === "popup") api("/api/window", {}).catch(() => {});
    },
    [mode],
  );
  openPage.current = openSettings;
  // Where a question is asked from. A page of the app window keeps its place;
  // the quick window and the help page's examples lead to the conversation.
  const here = useRef<Asked | undefined>(undefined);
  here.current = mode !== "app" || !panel || panel === "help" || panel === "chats" ? undefined : panel === "settings" ? { ...(areaId ? { area: areaId } : {}), ...(shownSetting ? { setting: shownSetting } : {}) } : { area: areas.find((a) => a.pages.includes(panel as AreaPage))?.id };

  const onSend = useCallback(
    (text: string, attachments: Attachment[] = [], how: "typed" | "spoken" = "typed", aloud = false) => {
      const t = text.trim();
      if (!t && !attachments.length) return false;
      used();
      if (!aloud) setQuery(""); // said to the line: what stands half written here stays
      // A picture or a file goes to the model with the words, whatever they say.
      const at = here.current;
      if (attachments.length || t.length > LONG) return void ask(t, attachments, at);
      // The service reads it: what is plain is done at once, the rest is for a model.
      void (async () => {
        type Took = { text: string; changed: string[]; undo: boolean; tried: boolean; page?: { page: NonNullable<typeof panel>; area?: string; setting?: string }; get?: string; print?: boolean; rest: string };
        const id = `${Date.now()}`;
        const r = await api<Took>("/api/take", { text: t, how, chat: chatId.current, id }).catch((e) => void setNote((e as Error).message));
        if (!r) return;
        if (r.print) return void printing();
        // The ways to have an app are shown as if its name had been typed.
        if (r.get) return void setQuery(r.get);
        if (r.page?.page === "settings") return r.page.setting ? showFrom(r.page.setting) : openSettings(r.page.area ?? null);
        if (r.page) return void setPanel(r.page.page);
        setNote(null);
        if (r.text) {
          setMessages((m) => [...m, { id: `u${id}`, role: "user", content: t }, { id: `a${id}`, role: "assistant", content: r.text }]);
          setUndoable(r.undo ? `a${id}` : null);
          setAppChoices([]);
          setValues({});
        }
        if (r.changed.length === 1 && !r.rest) show(r.changed[0]!);
        // On a page, the answer and its Undo stand above the line there.
        if (r.text && mode === "app" && (at || inSettings.current)) setAside(true);
        if (r.rest) ask(r.rest, [], at);
      })();
    },
    [ask, used, show, showFrom, openSettings, printing, mode],
  );

  // What was written while he answered goes out when he is done, one by one.
  useEffect(() => {
    if (sending || busy.current) return;
    const next = waiting.find((w) => w.chat === chatId.current); // of another one: when it is open again
    if (!next) return;
    setWaiting((all) => all.filter((w) => w !== next));
    ask(next.text, next.attachments, next.on);
  }, [sending, waiting, messages, ask]);

  // Said in the launcher: the same as said here, once the settings are known.
  useEffect(() => {
    if (!said || !settings.length) return;
    const { text, attachments } = said;
    // Files without a word wait in the field for the question.
    if (attachments.length && !text) {
      setSaid(null);
      files.addFiles(attachments.map(asFile));
      return box.current?.focus();
    }
    setSaid(null);
    onSend(text, attachments, "spoken", true);
  }, [said, settings, onSend]);

  // Speaking with the keys: one press listens, the next one is "I am done",
  // and what was said is done without touching anything else.
  // Held down, a pause is only a pause; tapped, it means "I am done".
  const take = useDictation({ onText: (t) => void onSend(t, [], "spoken"), prefer: "server", transcribe, showServerDetail: true, endAfterPauseMs: tapped ? DONE_AFTER_MS : null });
  const listening = take.status === "listening";
  cancelTake.current = () => {
    if (take.status === "idle") return false;
    take.cancel();
    return true;
  };
  const answered = useRef(0);
  const letGo = useRef(0);
  useEffect(() => {
    if (!speech || answered.current === pressed) return;
    answered.current = pressed;
    letGo.current = released; // an older letting go is not about this press
    if (!speech.now) return setPanel("speech");
    if (listening) return take.stop();
    if (take.status !== "idle") return;
    setPanel(null);
    setNote(null);
    take.clearProblem();
    api("/api/speech/warm", {}).catch(() => {});
    take.start();
  }, [pressed, speech, listening, take]);
  // The next press may be a hold again.
  const busyTaking = take.status !== "idle";
  useEffect(() => {
    if (busyTaking) return () => setTapped(false);
  }, [busyTaking]);
  // Held and let go: done, as soon as the microphone was really open.
  useEffect(() => {
    if (!listening || letGo.current === released) return;
    letGo.current = released;
    take.stop();
  }, [released, listening, take]);

  const stop = useCallback(() => {
    abort.current?.abort();
    api("/api/stop", {}).catch(() => {});
  }, []);

  const keep = async () => {
    const r = await api<{ kept: number; commit?: string }>("/api/keep", {}).catch((e) => setNote(e.message));
    if (r && r.kept) setNote("Kept. “Undo that” takes it back.");
  };
  const confirmScreens = async () => {
    await api("/api/confirm", {}).catch((e) => setNote(e.message));
    setNote("Kept.");
  };
  const putBack = async (ids: string[]) => {
    await api("/api/put-back", { ids }).catch((e) => setNote(e.message));
    setValues({});
  };
  const undo = async () => {
    await api("/api/undo", {}).catch((e) => setNote(e.message));
    setValues({});
  };
  const takeBack = async () => {
    const id = undoable;
    setUndoable(null);
    const r = await api<{ text: string }>("/api/take/undo", {}).catch((e) => ({ text: (e as Error).message }));
    setMessages((m) => [...m, { id: `${id}-back`, role: "assistant", content: r.text }]);
    setValues({});
  };
  const nudgeCard = (dir: 1 | -1) => {
    if (card.mood) return applyMood(card.mood.id, card.mood.level + dir * LEVEL_STEP);
    const [only] = card.items;
    const s = only && byId.get(only.id);
    if (card.items.length === 1 && s && s.type === "number" && card.items[0]!.source === "window") {
      const step = s.id === "textSize" ? s.step! : Math.max(s.step!, Math.round((s.max! - s.min!) / 20 / s.step!) * s.step!);
      const before = Number(values[s.id]?.value ?? only.value);
      change(s.id, Math.min(s.max!, Math.max(s.min!, before + dir * step * (s.invert ? -1 : 1))));
    } else ask(dir > 0 ? "A bit more." : "A bit less.", [], here.current);
  };

  // A card of screen changes only: its one question is "keep this display setup?".
  const onlyScreens = card.items.length > 0 && card.items.every((i) => i.confirmUntil);
  // Only the settings the words are clearly about get a "→ value" chip.
  const lead = hits[0]?.score ?? 0;
  const aimed = new Set(hits.filter((h) => h.score >= lead - 0.12).map((h) => h.setting.id));
  const world = byId.get("world");
  const skyLook = byId.get("wallpaperLook");
  const deskStyle = byId.get("deskStyle");
  const open = Object.values(proposals);
  const standing = open.length + Object.keys(trials).length + Object.keys(asks).length + (loki?.code ? 1 : 0) + (tlonix?.code ? 1 : 0) + (desk.on && desk.png ? 1 : 0) + (draft || sketches ? 1 : 0); // cards that wait for a yes, of both kinds
  const getApp = (attr: string) => {
    setQuery("");
    setPanel(null);
    propose("install", attr);
  };
  const removeApp = (attr: string) => {
    setQuery("");
    setPanel(null);
    propose("remove", attr);
  };
  const webApp = async (id: string, remove: boolean) => {
    try {
      const r = await api<{ sentence: string }>("/api/webapp", { id, remove });
      setNote(r.sentence);
      const flip = (hits: App[]) => hits.map((h) => (h.id === id ? { ...h, installed: !remove } : h));
      setAppHits(flip);
      setAppChoices(flip);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  // "Ask": the choice is talked through before anything is installed.
  const askAbout = (app: App) => {
    setQuery("");
    setPanel(null);
    used();
    ask(`Tell me about ${app.name} before I choose: who makes it, what to watch out for, and what else would do the same.`);
  };
  const appActions = { onGet: getApp, onRemove: removeApp, onWeb: webApp, onAsk: askAbout };
  const offer = !typing && !talking && !card.items.length && !standing && !panel ? offers.find((o) => !sessionStorage.getItem(`offer:${o.id}`) && !localStorage.getItem(`offer:${o.id}`)) : undefined;
  const speaking = take.status !== "idle" || Boolean(take.problem);
  const quiet = !speaking && !typing && !talking && !card.items.length && !standing && !panel && !note;
  // A conversation reads like one: what was said above, where you say the
  // next thing at the bottom. The quick window, empty, stays one line.
  const chat = talking || mode === "app";
  const empty = app && !talking && !page;
  const railShown = app && (wide ? !folded : over);
  const foldRail = () => {
    if (!wide) return setOver(!over);
    localStorage.setItem("rail", folded ? "open" : "folded");
    setFolded(!folded);
  };
  // The microphone, before chatkit hears of the press: with nothing to hear
  // with, the choice opens instead; else the model is read while one speaks.
  const onMic = (e: MouseEvent) => {
    if (!speech || !(e.target as Element).closest?.(".ck-mic")) return;
    if (speech.now) return void api("/api/speech/warm", {}).catch(() => {});
    e.stopPropagation();
    setPanel("speech");
  };

  const composer = (
    <>
      {waiting.some((w) => w.chat === chatId.current) ? (
        <ul className="ck-app-queue" aria-label={CHAT_LABELS.queued}>
          {waiting.filter((w) => w.chat === chatId.current).map((w) => (
            <li key={w.id}>
              <span className="ck-app-queue-text">
                <span className="ck-truncate">{[w.text, ...w.attachments.map((a) => a.name)].filter(Boolean).join(" · ")}</span>
                <small>{sending && !live ? "Sends when the answer in your other chat is done" : CHAT_LABELS.queued}</small>
              </span>
              <button type="button" className="ck-icon-btn" onClick={() => setWaiting((all) => all.filter((x) => x.id !== w.id))} aria-label={CHAT_LABELS.unqueue(w.text)} title={CHAT_LABELS.unqueue(w.text)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    <Composer
      handleRef={box}
      value={query}
      onValueChange={setQuery}
      onSend={onSend}
      placeholder={panel === "settings" ? "Find a setting, or ask" : page ? "Ask about this page, or anything" : "Ask Virgil"}
      ariaLabel="Say what you want"
      sending={sending && live !== null}
      onStop={stop}
      queue
      // As in ChatGPT: while the box is empty its round button listens, and what is said is sent.
      emptyAction={speech ? { label: "Speak to Virgil", icon: WAVE, onPress: () => (setTapped(true), setPressed((n) => n + 1)) } : undefined}
      stagedPosition="above"
      density="compact"
      layout="inline"
      autoFocus
      attach={ATTACH}
      attachments={files}
      attachmentOnlyText="Look at what I attached."
      voice={{ transcribe, showServerDetail: true, endAfterPauseMs: DONE_AFTER_MS }}
    />
    </>
  );

  const mark = (
    <svg
      className={sending || open.some((p) => p.status === "building" || p.status === "switching") ? "g-mark busy" : "g-mark"}
      viewBox="0 0 100 100"
      aria-hidden="true"
      // Dragging Virgil's mark moves the quick window (the desktop does the move).
      onMouseDown={(e) => {
        if (mode !== "popup" || e.button !== 0) return;
        e.preventDefault();
        document.title = "Virgil move";
        setTimeout(() => tellHeight.current(), 60);
      }}
    >
      <path fillRule="evenodd" d={MARK} />
      <path className="g-star" d={STAR} />
    </svg>
  );
  const history = (slot?: ReactNode) => (
    <ChatHistory
         // One list under one heading, as in ChatGPT, the newest first: the days are not told apart.
      conversations={(running && !chats.list.some((c) => c.id === running.chat) ? [{ id: running.chat, title: deriveTitle(running.asked || "") ?? "New chat", updatedAt: new Date().toISOString() }, ...chats.list] : chats.list).map((c, i) => ({ ...c, updatedAt: new Date(Date.now() - i).toISOString() }))}
      state={chats.state}
      activeId={page ? null : chatId.current}
      busyIds={running ? new Set([running.chat]) : NOBODY}
      search={searchChats}
      onOpen={openChat}
      onNew={newChat}
      onRename={(id, title) => changeChat("/api/chat/rename", { id, title })}
      onPin={(id, pinned) => changeChat("/api/chat/pin", { id, pinned })}
      onRemove={(id) => {
        if (id === chatId.current) newChat();
        if (id === busy.current) stop();
        setWaiting((all) => all.filter((w) => w.chat !== id));
        changeChat("/api/chat/remove", { id });
      }}
      onRetry={loadChats}
      labels={CHAT_LABELS}
      slot={slot}
    />
  );
  const useUpdate = (o: Offer) => {
    api("/api/update/apply", {}).catch(() => {});
    sessionStorage.setItem(`offer:${o.id}`, "1");
    setOffers((all) => [...all]);
    setNote("Using the update now. Apps you have open keep running.");
  };
  // In the side bar it is in sight also in the middle of a chat, until it is used.
  const update = offers.find((o) => o.action === "update" && !sessionStorage.getItem(`offer:${o.id}`));
  // A place of the side bar, or of the menu at its foot.
  const goTo = (p: Page) => {
      setAside(false);
      if (p === "settings") {
        setOver(false);
        return openSettings(null);
      }
      setShownSetting(null);
      setPanel(p);
      setOver(false);
    };
  const truth = model.name === "none" ? "Settings only: no AI model yet" : "Virgil can make mistakes. Check important info.";
  const without: Page[] = world ? [] : ["worlds"];
  // The way here, each step a way back: Settings › Look › Worlds.
  const behind = page && panel && panel in BEHIND ? areas.find((a) => a.pages.includes(panel as AreaPage)) : undefined;
  const crumbs: { name: string; go?: () => void }[] =
    panel === "settings" || behind
      ? [{ name: "Settings", ...(area || behind ? { go: () => openSettings(null) } : {}) }, ...(area ? [{ name: area.name }] : []), ...(behind ? [{ name: behind.name, go: () => openSettings(behind.id) }, { name: BEHIND[panel as AreaPage].name }] : [])]
      : panel === "help" ? [{ name: "Help" }] : [];
  // On the settings page: KDE's own pages the words find. One that is named so
  // stands first, before settings that only resemble the words.
  const pageHits = typing && panel === "settings" ? findPages(systemPages, query) : [];
  const pagesNamed = pageHits.some((p) => p.name.toLowerCase().startsWith(query.trim().toLowerCase()));
  const foundPages = pageHits.length ? (
    <div className="g-group">
      <h2>In System Settings</h2>
      <SystemPages pages={pageHits} onTrouble={setNote} />
    </div>
  ) : null;
  /** An answer anew: this one, or the last. The first stays, as a version. */
  const retry = (answer?: ChatMessageData, other?: string) => {
    if (busy.current) return setNote("Still answering in your other chat. Stop it there, or wait a moment.");
    const upTo = answer ? messages.findIndex((m) => m.id === answer.id) : messages.length;
    const question = messages.slice(0, upTo).findLast((m) => m.role === "user");
    if (question) ask(question.content, carried.current.get(question.id), here.current, { again: question.id, ...(other ? { other } : {}) });
  };
  /** One of the person's own messages in other words; asked anew from there. */
  const edit = (message: ChatMessageData, text: string) => {
    if (busy.current) return setNote("Still answering in your other chat. Stop it there, or wait a moment.");
    const at = messages.findIndex((m) => m.id === message.id);
    ask(text, carried.current.get(message.id), here.current, { after: messages[at - 1]?.id ?? null });
  };
  const showVersion = async (message: string) => {
    if (busy.current) return setNote("Still answering in your other chat. Stop it there, or wait a moment.");
    const open = chatId.current;
    try {
      const { chat } = await api<{ chat: { messages: ChatMessageData[] } }>("/api/chat/version", { id: open, message });
      if (chatId.current !== open) return;
      setAppChoices([]);
      setUndoable(null);
      // What this window still knows of a message (its steps, its pictures) stays with it.
      for (const m of messages) seen.current.set(m.id, m);
      setMessages(chat.messages.map((m) => ({ ...seen.current.get(m.id), ...m })));
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const settingsCtx = {
    areas,
    places,
    byId,
    values,
    options,
    onChange: change,
    onPropose: propose,
    onTrouble: setNote,
    onAsk: (words: string, on: Asked) => {
      if (model.name !== "none") return void ask(words, [], on);
      openModels();
      setNote("To explain that, Virgil needs a model. Choose one here; everything else works without.");
    },
    onArea: openSettings,
    onPage: (id: AreaPage) => {
      setShownSetting(null);
      setAside(false);
      setPanel(id);
    },
  };

  // What waits for a yes, what was changed and what went wrong. In the
  // conversation they stand under it; on a page above the line, where they are
  // seen wherever the page is scrolled to.
  const waits = (
    <>
            {tlonix?.code ? (
              <div className="g-proposal waits">
                <p className="g-sentence">Is this computer yours?</p>
                {tlonix.picture ? <img className="g-scan" src={tlonix.picture} alt="A picture for your phone's camera: it opens the page where you say yes" /> : null}
                <p className="g-quiet">{tlonix.picture ? "Point your phone's camera at the picture and say yes there. Or say yes in the browser that just opened." : "Say yes in the browser that just opened."} It shows the same code:</p>
                <p className="g-code">{tlonix.code}</p>
                <p className="g-progress busy">This closes by itself.</p>
                <div className="g-actions">
                  <button type="button" className="g-ghost" onClick={() => void api("/api/tlonix", {}).catch((e) => setNote(e.message))}>
                    Stop
                  </button>
                </div>
              </div>
            ) : null}
            {loki?.code ? (
              <div className="g-proposal waits">
                <p className="g-sentence">Your code for Loki</p>
                <p className="g-code">{loki.code}</p>
                <p className="g-progress busy">Say yes in the Loki window; if it asks for the code, type it. This closes by itself.</p>
                <div className="g-actions">
                  <button type="button" className="g-ghost" onClick={() => void api("/api/loki", { act: "stop" }).catch((e) => setNote(e.message))}>
                    Stop
                  </button>
                </div>
              </div>
            ) : null}
            {Object.values(asks).map((a) => (
              <AskCard key={a.id} a={a} onTrouble={setNote} onGone={() => setAsks(({ [a.id]: _, ...rest }) => rest)} />
            ))}
            {Object.values(trials).map((t) => (
              <TrialCard key={t.id} t={t} onTrouble={setNote} onKeep={() => propose("install", t.attr)} />
            ))}
            {open.map((p) => (
              <ProposalCard key={p.id} p={p} onAsk={onSend} />
            ))}
            {desk.on && desk.png ? <DeskPicture d={desk} onTrouble={setNote} /> : null}
            {sketches ? <SketchCards s={sketches} busy={sending} onChoose={(words) => (setPanel(null), ask(words))} /> : null}
            {draft ? <DraftPicture d={draft} busy={sending} onShow={() => change("world", draft.id)} onCard={setCard} onTrouble={setNote} /> : null}
    </>
  );
  const choices = (
    <>
            {talking && (!page || aside) && appChoices.length && !typing ? (
              <div className="g-group">
                <h2>{appChoices.length > 1 ? "The choices" : "The app"}</h2>
                {appChoices.map((a) => (
                  <AppRow key={a.attr || a.id} app={a} {...appActions} />
                ))}
              </div>
            ) : null}
    </>
  );
  const changed = (
    <>
            {undoable && !live && messages.at(-1)?.id === undoable && !typing ? (
              <p>
                <button type="button" className="g-ghost small" onClick={() => void takeBack()}>
                  Undo
                </button>
              </p>
            ) : null}
            {card.items.length ? (
              <div className="g-changed">
                {card.mood ? (
                  <p className="g-mood-line">
                    <b>{card.mood.name}</b>: {card.mood.say}
                    {card.mood.level !== 1 ? <em> ({card.mood.level < 1 ? "a bit less" : "a bit more"})</em> : null}
                  </p>
                ) : null}
                {card.mood ? (
                  <details className="g-mood-detail">
                    <summary>Exactly</summary>
                    <Items items={card.items} onShow={showFrom} />
                  </details>
                ) : card.items.length === 1 ? (
                  <p>
                    {card.sentence}
                    {place?.settings.includes(card.items[0]!.id) ? null : (
                      <button type="button" className="g-link g-where" onClick={() => showFrom(card.items[0]!.id)}>
                        Show me where
                      </button>
                    )}
                  </p>
                ) : (
                  <Items items={card.items} onShow={showFrom} />
                )}
                {onlyScreens ? null : (
                  <div className="g-actions">
                    <button type="button" className="g-primary" onClick={keep}>
                      Keep
                    </button>
                    <button type="button" className="g-ghost" onClick={undo}>
                      Undo
                    </button>
                    <span className="g-spacer" />
                    {card.mood || (card.items.length === 1 && byId.get(card.items[0]!.id)?.type === "number") ? (
                      <>
                        <button type="button" className="g-ghost small" onClick={() => nudgeCard(-1)}>
                          a bit less
                        </button>
                        <button type="button" className="g-ghost small" onClick={() => nudgeCard(1)}>
                          a bit more
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
                {card.items.some((i) => i.confirmUntil) ? <ConfirmScreens items={card.items.filter((i) => i.confirmUntil)} onKeep={confirmScreens} onBack={putBack} /> : null}
                {card.failed?.length ? <small>Not on this computer: {card.failed.map((f) => f.name).join(", ")}.</small> : null}
                {card.items.some((i) => i.after === "login") ? <small>Formats reach apps from the next login.</small> : null}
                {onlyScreens ? null : <small>{KEEP_LINE}</small>}
              </div>
            ) : null}

            {note ? <p className="g-note">{note}</p> : null}
    </>
  );
  const lastAsked = [...messages].reverse().find((m) => m.role === "user");
  const lastSaid = live ? null : messages[messages.length - 1];
  const beside = page && aside && talking;

  return (
    <div className="g-veil" onMouseDown={(e) => mode === "popup" && e.target === e.currentTarget && api("/api/hide", {})}>
      <main className={["g-card", chat && "is-chat", empty && "is-empty", page && "is-page"].filter(Boolean).join(" ")} aria-label="Virgil" ref={cardRef} onClickCapture={onMic}>
        {railShown ? (
          <>
            {wide ? null : <button type="button" className="g-rail-back" aria-label="Close the side bar" onClick={() => setOver(false)} />}
            <Rail me={<>{update ? <button type="button" className="g-update" title={update.text} onClick={() => useUpdate(update)}>Update ready<span>Use it now</span></button> : null}<Me name={account?.name ?? ""} line={model.name === "none" ? "No model yet" : models && freeOnline(models.pick) ? "Free model" : models?.own ? "Your own key" : models?.pick.startsWith("chatgpt:") ? "ChatGPT plan" : models?.claudePlan ? "Claude plan" : "Settings, models, help"} onPick={goTo} /></>} onFold={foldRail}>
              {history(
                <Pages now={panel} without={without} onPick={goTo} />,
              )}
            </Rail>
          </>
        ) : null}
        <div className="g-main">
        <div className="g-bar">
          {app ? railShown ? null : <RailButton open={false} onClick={foldRail} /> : mark}
          {app || chat ? null : composer}
          {chat && models ? <ModelMenu models={models} thinking={thinking} none={model.name === "none"} onPick={(id) => useModels("/api/models/pick", { id })} onMore={openModels} /> : null}
          {chat && models?.pick.startsWith("chatgpt:") ? (
            <a className="g-link g-on-plan" href={USAGE} target="_blank" rel="noreferrer" title="Manage usage in ChatGPT">
              Using ChatGPT plan
            </a>
          ) : null}
          {page && panel ? (
            <>
              <nav className="g-page-name" aria-label="Where you are">
                {crumbs.map((c, i) => (
                  <span key={c.name + i}>
                    {i ? <i aria-hidden="true">›</i> : null}
                    {c.go ? (
                      <button type="button" className="g-link" onClick={c.go}>
                        {c.name}
                      </button>
                    ) : (
                      <b aria-current="page">{c.name}</b>
                    )}
                  </span>
                ))}
              </nav>
              <button type="button" className="g-ghost small" onClick={toChat}>
                Back to the chat
              </button>
            </>
          ) : null}
          {mode === "popup" ? (
            <button type="button" className="g-popout" title="Open as a window: it stays, and you can move and resize it" aria-label="Open as a window" onClick={() => api("/api/window", {}).catch(() => {})}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : null}
        </div>

        <div className="g-split" ref={splitRef} onScroll={(e) => spots.current.set(spot, e.currentTarget.scrollTop)}>
          {chat ? (
            <section className="g-convo" aria-label="Conversation">
              <div className="g-convo-scroll" ref={convoRef} aria-live="polite">
            {talking ? (
              <div className="g-thread">
                <ChatThread
                  messages={messages}
                  live={live}
                  onStop={stop}
                  onReply={onSend}
                  onRetry={(answer) => retry(answer)}
                  onEdit={edit}
                  another={models ? anotherAi(models, thinking, retry) : undefined}
                  onVersion={showVersion}
                  renderFooter={(message) => {
                    const { label, notice, unavailable } = message as ChatMessageData & AnswerEngine;
                    return label || notice || unavailable ? (
                      <div className="g-answer-engine">
                        {notice ? <p>{notice}</p> : null}
                        {label ? <p>{label}</p> : null}
                        {unavailable ? <button type="button" className="g-ghost small" onClick={openModels}>Open Models</button> : null}
                      </div>
                    ) : null;
                  }}
                  renderers={RENDERERS}
                  share={false}
                  readFromQuestion={app}
                  speaker={null}
                  labels={THREAD_LABELS}
                />
              </div>
            ) : (
              <div className="g-welcome">
                <p>What can I help with?</p>
              </div>
            )}
              </div>
              <div className="g-dock" ref={dockRef}>
                {page && (beside || standing || card.items.length || note) ? (
                  <div className="g-standing">
                    {beside ? (
                      <section className="g-aside" aria-label="Virgil's answer" aria-live="polite" ref={asideRef}>
                        {lastAsked ? <ChatMessage message={lastAsked} share={false} speaker={null} labels={THREAD_LABELS} /> : null}
                        {live ? (
                          <>
                            {live.steps.length ? <ThinkingRow thinking={{ steps: live.steps }} live labels={THREAD_LABELS} /> : live.text ? null : <p className="g-quiet">Working…</p>}
                            {live.text ? <ChatMessage message={{ id: "live", role: "assistant", content: live.text }} share={false} speaker={null} labels={THREAD_LABELS} /> : null}
                          </>
                        ) : lastSaid && lastSaid.role !== "user" ? (
                          <ChatMessage message={lastSaid} last onReply={onSend} onRetry={() => retry()} share={false} speaker={null} labels={THREAD_LABELS} />
                        ) : null}
                        <p>
                          <button type="button" className="g-link" onClick={toChat}>
                            Go on in the chat
                          </button>
                          <button type="button" className="g-link" onClick={() => setAside(false)}>
                            Close
                          </button>
                        </p>
                      </section>
                    ) : null}
                    {waits}
                    {choices}
                    {changed}
                  </div>
                ) : null}
                {composer}
              </div>
            </section>
          ) : null}
          <section className="g-body g-stage" aria-label="What Virgil shows" aria-live="polite" ref={bodyRef}>
            {speaking ? (
              <div className="g-take">
                <p className={listening ? "listening" : undefined}>
                  {listening ? "Listening." : take.status === "transcribing" ? "Writing it down." : take.problem === "mic" ? "The microphone did not answer. Is one connected, and allowed?" : take.problem === "silence" ? "Nothing was heard." : take.problemDetail || "That could not be turned into words."}
                  {listening ? <span>{tapped ? `Stop talking when you are done, or press ${listenKeys} again.` : `Let go, or press ${listenKeys} again, when you are done.`} Esc throws it away.</span> : null}
                </p>
                <div className="g-actions">
                  {listening ? (
                    <button type="button" className="g-primary" onClick={take.stop}>
                      Done
                    </button>
                  ) : null}
                  {take.problem && take.canRetry ? (
                    <button type="button" className="g-primary" onClick={() => void take.retry()}>
                      Try again
                    </button>
                  ) : null}
                  {take.status !== "transcribing" ? (
                    <button type="button" className="g-ghost" onClick={listening ? take.cancel : take.clearProblem}>
                      {listening ? "Cancel" : "Close"}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {page ? null : waits}
            {page ? null : choices}

            <NowPlaying now={playing} onTrouble={setNote} onRoom={() => change("listeningRoom", "open")} />

            {page ? null : changed}

            {pagesNamed ? foundPages : null}

            {typing && moodHits.length && moodHits[0]!.score >= (hits[0]?.score ?? 0) - 0.1 ? (
              <div className="g-group">
                {moodHits.map(({ mood }) => (
                  <button
                    key={mood.id}
                    type="button"
                    className="g-mood"
                    onClick={() => {
                      applyMood(mood.id);
                      setQuery("");
                    }}
                  >
                    <b>{mood.name}</b>
                    <span>{mood.say}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {typing && hits.length ? (
              <div className="g-group">
                {(panel === "settings" ? hits.filter((h) => !values[h.setting.id]?.error && (!pagesNamed || h.score >= 0.9)) : hits).map(({ setting: s }) => (
                  <Control key={s.id} s={s} v={values[s.id]} options={options[s.id]} onChange={change} onPropose={propose} suggestion={aimed.has(s.id) ? suggest(s, values[s.id]?.value, query, direction(query)) : null} />
                ))}
              </div>
            ) : null}

            {pagesNamed ? null : foundPages}

            {typing && !hits.length && !moodHits.length && !appHits.length ? (
              model.name === "none" || app ? null : (
                <p className="g-quiet g-hint">Enter, and Virgil works it out.</p>
              )
            ) : null}

            {!chat && !thinking?.job && panel !== "models" && (offered || (model.name === "none" && typing && !hits.length && !moodHits.length)) ? (
              <p className="g-turn-on">
                For wishes in your own words, Virgil needs a model: on this computer, or online.
                <button
                  type="button"
                  className="g-ghost small"
                  onClick={() => {
                    setQuery("");
                    setPanel("models");
                  }}
                >
                  Choose one
                </button>
              </p>
            ) : null}

            {place && !panel && !typing ? (
              <PlaceView place={place} focus={shownSetting!} settings={placeSettings} values={values} options={options} onChange={change} onPropose={propose} onRefresh={refreshPlace} onClose={() => setShownSetting(null)} onTrouble={setNote} />
            ) : null}

            {panel === "settings" && !typing ? (
              area ? (
                <SettingsArea area={area} focus={shownSetting} ctx={settingsCtx} onRefresh={refreshArea}>
                  {area.id === "computer" ? <ThisComputer onAsk={settingsCtx.onAsk} onTrouble={setNote} /> : null}
                  {area.id === "virgil" ? <Account account={account} onTrouble={setNote} /> : null}
                  {area.id === "virgil" ? <Mailbox mail={mail} onTrouble={setNote} /> : null}
                  {area.id === "virgil" ? <CalendarsBox view={calendars} onTrouble={setNote} /> : null}
                  {area.id === "virgil" ? <LokiHere loki={loki} onTrouble={setNote} onAsk={settingsCtx.onAsk} /> : null}
                  {area.id === "privacy" ? <CodingHelpers view={helpers} /> : null}
                  {area.id === "privacy" ? <Privacy models={models} speech={speech} account={account} mail={mail} calendars={calendars} onPage={settingsCtx.onPage} /> : null}
                </SettingsArea>
              ) : (
                <SettingsHome ctx={settingsCtx} recent={card.items.length ? [] : recent} pages={systemPages} onUndo={(r) => api("/api/undo-kept", { commit: r.commit }).then(() => (setValues({}), setNote(`Undone: ${r.text}`))).catch((e) => setNote(e.message))} />
              )
            ) : null}

            {/* How the desktop is laid out. On a new computer the first thing under the box offers it. */}
            {deskStyle && panel === "desktop" ? (
              <Desks title={fresh ? "What are you used to?" : "How the desktop is laid out"} now={values.deskStyle?.value} onPick={(v) => change("deskStyle", v)} />
            ) : null}

            {panel === "worlds" && world ? (
              <div className="g-group">
                <div className="g-worlds">
                  {[...world.options!.filter((o) => isOwn(o.value)).reverse(), ...todaysSix(world.options!.filter((o) => o.value !== "auto" && o.value !== "drawn" && !isOwn(o.value)))].map((o) => (
                    <button key={String(o.value)} type="button" aria-pressed={values.world?.value === o.value} onClick={() => change("world", o.value)}>
                      <img src={`worlds/${o.value}.jpg`} alt="" loading="lazy" />
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
                {model.name !== "none" ? (
                  <div className="g-world-more">
                    <button
                      type="button"
                      className="g-ghost small"
                      onClick={() => {
                        setPanel(null);
                        setQuery("Make me a World: ");
                        setTimeout(() => box.current?.focus(), 0);
                      }}
                    >
                      Make your own
                    </button>
                    <span className="g-quiet">From a few words, or from pictures you add. You choose from three sketches first.</span>
                    <WhatItTakes models={models} onModels={openModels} onPick={(id) => useModels("/api/models/pick", { id })} />
                  </div>
                ) : null}
                <div className="g-world-more">
                  {["auto", "drawn"].map((v) => (
                    <button key={v} type="button" className="g-ghost small" aria-pressed={values.world?.value === v} onClick={() => change("world", v)}>
                      {v === "auto" ? "A new World each day" : "Only the sky"}
                    </button>
                  ))}
                </div>
                {skyLook ? (
                  <div className="g-look-row">
                    <Control s={skyLook} v={values[skyLook.id]} options={options[skyLook.id]} onChange={change} onPropose={propose} suggestion={null} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {typing && appHits.length ? (
              <div className="g-group">
                {appHits.length > 1 ? <h2>{appHits.length} ways to have it</h2> : null}
                {appHits.map((a) => (
                  <AppRow key={a.attr || a.id} app={a} {...appActions} />
                ))}
              </div>
            ) : null}

            {panel === "apps" ? <Apps {...appActions} /> : null}

            {panel === "keys" ? <Keys onTrouble={setNote} /> : null}
            {panel === "setup" ? (
              <Setup
                onTrouble={setNote}
                onSpeech={() => setPanel("speech")}
                onDone={(r) => {
                  // The download shows itself on its own page, the build on its card.
                  setPanel(r.models ? "models" : r.speech ? "speech" : null);
                  loadInfo();
                }}
              />
            ) : null}
            {panel === "speech" && speech ? <Speech view={speech} onView={setSpeech} onTrouble={setNote} onStay={stay} /> : null}
            {panel === "memory" && memory ? <MemoryPage view={memory} onView={setMemory} onTrouble={setNote} /> : null}
            {panel === "models" && models && thinking ? <ModelsPage models={models} thinking={thinking} speech={speech} onModels={useModels} onView={setModels} onThinking={setThinking} onSpeech={setSpeech} onTrouble={setNote} onStay={stay} /> : null}

            {panel === "help" ? (
              <dl className="g-help">
                {HELP.filter((h) => !h.model || model.name !== "none").map((h) => (
                  <div key={h.what}>
                    <dt>{h.what}</dt>
                    <dd>
                      {h.say.map((t) => (
                        <button key={t} type="button" className="g-say" onClick={() => onSend(t)}>
                          {t}
                        </button>
                      ))}
                    </dd>
                  </div>
                ))}
                {model.name === "none" ? <p className="g-quiet">Right now Virgil can change settings. For everything else he needs an AI model, which this computer does not have yet.</p> : null}
              </dl>
            ) : null}

            {panel === "chats" && !app ? <div className="g-chats">{history()}</div> : null}

            {panel === "recent" ? (
              <div className="g-group g-recent">
                {recent.length ? (
                  recent.slice(0, 8).map((r) => (
                    <div key={r.commit} className="g-recent-row">
                      <span>{r.text}</span>
                      <time>{ago(r.at)}</time>
                      {r.undoable ? (
                        <button
                          type="button"
                          className="g-ghost small"
                          onClick={() =>
                            api("/api/undo-kept", { commit: r.commit })
                              .then(() => {
                                setValues({});
                                setNote(`Undone: ${r.text}`);
                              })
                              .catch((e) => setNote(e.message))
                          }
                        >
                          Undo
                        </button>
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="g-quiet">What you keep appears here, each with its Undo.</p>
                )}
              </div>
            ) : null}

            {offer ? (
              <p className="g-offer">
                <span>{offer.text}</span>
                {offer.action === "update" ? (
                  <button
                    type="button"
                    className="g-ghost small"
                    onClick={() => useUpdate(offer)}
                  >
                    Use it now
                  </button>
                ) : offer.action === "fetch" ? (
                  <button
                    type="button"
                    className="g-ghost small"
                    onClick={() =>
                      api("/api/update/now", {})
                        .then(() => {
                          sessionStorage.setItem(`offer:${offer.id}`, "1");
                          setOffers((o) => [...o]);
                          setNote("Getting the updates now. I say when they are ready.");
                        })
                        .catch(() => setNote("The updates could not be started."))
                    }
                  >
                    Get them now
                  </button>
                ) : offer.open ? (
                  <button type="button" className="g-ghost small" onClick={() => setPanel(offer.open!)}>
                    Show me
                  </button>
                ) : model.name !== "none" ? (
                  <button type="button" className="g-ghost small" onClick={() => onSend(offer.ask)}>
                    Look into it
                  </button>
                ) : null}
                <button
                  type="button"
                  className="g-link"
                  onClick={() => {
                    sessionStorage.setItem(`offer:${offer.id}`, "1");
                    // An offer of apps is made once, not once a session.
                    if (offer.open) localStorage.setItem(`offer:${offer.id}`, "1");
                    setOffers((o) => [...o]);
                  }}
                >
                  {offer.action === "update" ? "At next restart" : "Not now"}
                </button>
              </p>
            ) : null}

            {fresh && quiet && !offer && listenKeys ? <p className="g-keys">{listenKeys.replaceAll("+", " + ")} to speak instead.</p> : null}

            {(quiet && !offer && !chat) || (empty && !typing && !card.items.length && !standing && !speaking) ? (
              <p className="g-try">
                <span>Try</span>
                {app && fresh && deskStyle ? (
                  <button type="button" className="g-say" onClick={() => setPanel("desktop")}>
                    make it like the computer I am used to
                  </button>
                ) : null}
                {EXAMPLES.map((t) => (
                  <button key={t} type="button" className="g-say" onClick={() => onSend(t)}>
                    {t}
                  </button>
                ))}
                <button type="button" className="g-say more" onClick={() => setPanel("help")}>
                  {app ? "What can you do?" : "what else?"}
                </button>
              </p>
            ) : null}
          </section>
        </div>

        {app ? (
          <p className="g-truth" title={PROVIDER[model.name]}>
            {truth}
          </p>
        ) : null}
        {!app && (!quiet || offer || chat) ? (
        <footer className="g-foot">
          <span title={PROVIDER[model.name]}>{truth}</span>
          <span className="g-spacer" />
          {talking && !sending ? (
            <button type="button" className="g-link" onClick={newChat}>
              New chat
            </button>
          ) : null}
          <button type="button" className="g-link" aria-pressed={panel === "chats"} onClick={() => togglePanel("chats")}>
            Chats
          </button>
          {world ? (
            <button type="button" className="g-link" aria-pressed={panel === "worlds"} onClick={() => setPanel((p) => (p === "worlds" ? null : "worlds"))}>
              Worlds
            </button>
          ) : null}
          {deskStyle ? (
            <button type="button" className="g-link" aria-pressed={panel === "desktop"} onClick={() => setPanel((p) => (p === "desktop" ? null : "desktop"))}>
              Desktop
            </button>
          ) : null}
          <button type="button" className="g-link" aria-pressed={panel === "apps"} onClick={() => setPanel((p) => (p === "apps" ? null : "apps"))}>
            Apps
          </button>
          <button type="button" className="g-link" aria-pressed={panel === "models"} onClick={() => togglePanel("models")}>
            Models
          </button>
          <button type="button" className="g-link" aria-pressed={panel === "recent"} onClick={() => setPanel((p) => (p === "recent" ? null : "recent"))}>
            Changes
          </button>
          <button type="button" className="g-link" aria-pressed={panel === "help"} onClick={() => setPanel((p) => (p === "help" ? null : "help"))}>
            Help
          </button>
        </footer>
        ) : null}
        </div>
      </main>
    </div>
  );
}

function Items({ items, onShow }: { items: CardItem[]; onShow: (id: string) => void }) {
  return (
    <ul className="g-items">
      {items.map((i) => (
        <li key={i.id}>
          <button type="button" className="g-link" title="Show me where this is" onClick={() => onShow(i.id)}>
            {i.name}
          </button>
          <em>
            {i.from} → <b>{i.to}</b>
          </em>
        </li>
      ))}
    </ul>
  );
}

// One rule, said the same way everywhere: closing keeps, Undo is one tap away.
const KEEP_LINE = "Closing the window keeps it. Every kept change is written down, and Undo in Changes puts it back.";

// A screen change that may leave a screen black: it goes back by itself
// unless someone is there to say keep, like every system does.
function ConfirmScreens({ items, onKeep, onBack }: { items: CardItem[]; onKeep: () => void; onBack: (ids: string[]) => void }) {
  const until = Math.min(...items.map((i) => i.confirmUntil!));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <div className="g-confirm" role="alertdialog" aria-label="Keep this display setup?">
      <p>
        <b>Keep this display setup?</b> It goes back in {left} s.
      </p>
      <div className="g-actions">
        <button type="button" className="g-primary" onClick={onKeep} autoFocus>
          Keep this setup
        </button>
        <button type="button" className="g-ghost" onClick={() => onBack(items.map((i) => i.id))}>
          Put it back
        </button>
      </div>
    </div>
  );
}

// A change to the system, in a person's words: what it does, where it
// stands, and the one thing to press. What the machine printed is one tap away.
const STANDS: Record<Proposal["status"], string> = {
  proposed: "Getting it ready. Nothing has changed.",
  building: "Getting it ready. This can take a few minutes; you can close this window and Virgil will tell you.",
  built: "Ready. Nothing has changed yet.",
  switching: "Waiting for your password.",
  switched: "Done.",
  failed: "That did not work, so nothing changed.",
  refused: "Not done: no password was given, so nothing changed.",
  cancelled: "Left as it was.",
};

const ASKS: Record<Ask["status"], string> = { waits: "Nothing is sent before your yes.", doing: "On its way…", done: "Done.", failed: "That did not work.", no: "Not sent." };

/** What he does on his own desktop, as it happens, and a way to end it. */
function DeskPicture({ d, onTrouble }: { d: DeskView; onTrouble: (m: string) => void }) {
  return (
    <figure className="g-desk">
      <img src={`data:image/png;base64,${d.png}`} width={1280} height={800} alt="What Virgil sees on his own desktop now" />
      <figcaption>
        <span>His own desktop. Your screen and your mouse stay yours.</span>
        <button type="button" className="g-ghost small" onClick={() => void api("/api/desk/stop", {}).catch((e) => onTrouble(e.message))}>
          Stop
        </button>
      </figcaption>
    </figure>
  );
}

/** "Ask another AI" under an answer: who else there is, for this one answer. The pick stays. */
function anotherAi(models: Models, thinking: ThinkView | null, ask: (answer: ChatMessageData, id: string) => void): AnotherAnswer {
  type Kept = ChatMessageData & AnswerEngine & { model?: string; used?: Use; drew?: boolean };
  const by = (m: Kept) => (m.model ? modelName(m.model, thinking) : "");
  const now = models.pick;
  // "claude:haiku" is what answered as "claude-haiku-4-5".
  const wrote = (m: Kept, id: string) => id.startsWith("claude:") && (m.model ?? models.served ?? "").includes(`claude-${id.slice(7)}-`);
  const all = [
    ...models.choices.map((id) => ({ id, label: modelName(id, thinking) + (id.startsWith("local:") ? ", on this computer" : ""), name: modelName(id, thinking) })),
  ];
  // On a plan only what is much is said: a World.
  const said = (m: Kept) => [m.label ? "" : by(m), m.used && (m.drew || (!m.used.plan && (m.used.usd ?? 0) >= 0.01)) ? spentWords(m.used) : ""].filter(Boolean).join(" · ");
  return { by: said, onAsk: ask, choices: (m) => all.filter((o) => o.id !== now && o.name !== by(m) && !wrote(m, o.id)) };
}

/** Something that would reach others: every word of it, and a yes. */
function AskCard({ a, onTrouble, onGone }: { a: Ask; onTrouble: (m: string) => void; onGone: () => void }) {
  const answer = (yes: boolean) => void api("/api/ask/answer", { id: a.id, yes }).catch((e) => (onTrouble(e.message), onGone()));
  return (
    <div className={`g-proposal ${a.status}`}>
      <p className="g-sentence">{`${a.product}: ${a.title}`}</p>
      {a.lines.map((l) => (
        <p key={l} className="g-ask-line">{l}</p>
      ))}
      <p className={a.status === "doing" ? "g-progress busy" : "g-progress"}>{a.status === "failed" && a.said ? `${ASKS.failed} ${a.said}` : ASKS[a.status]}</p>
      <div className="g-actions">
        {a.status === "waits" ? (
          <>
            <button type="button" className="g-primary" onClick={() => answer(true)}>
              Yes
            </button>
            <button type="button" className="g-ghost" onClick={() => answer(false)}>
              No
            </button>
          </>
        ) : a.status !== "doing" ? (
          <button type="button" className="g-ghost" onClick={onGone}>
            Close
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A program they try without installing it: how far it is, what it needs a yes for, and "keep it?" at the end. */
function TrialCard({ t, onTrouble, onKeep }: { t: Trial; onTrouble: (m: string) => void; onKeep: () => void }) {
  const say = (yes?: boolean) => void api("/api/trying", { id: t.id, yes }).catch((e) => onTrouble(e.message));
  const busy = t.status === "looking" || t.status === "loading";
  const sentence = {
    looking: `Looking for ${t.name}.`,
    loading: `Getting ${t.name}: ${t.size}.`,
    asks: `Try ${t.name}? That is ${t.line}.`,
    open: `${t.name} is open, and not installed.`,
    over: `${t.name} is gone again. Keep it?`,
    failed: `${t.name} did not open.`,
  }[t.status];
  const below = {
    looking: "",
    loading: "It opens by itself when it is here.",
    asks: "Nothing is downloaded yet.",
    open: "When you close it, it is gone. The files you save stay.",
    over: "Keeping it puts it in your menu. Your files are there either way.",
    failed: t.line,
  }[t.status];
  return (
    <div className={`g-proposal ${t.status}`}>
      <p className="g-sentence">{sentence}</p>
      {[t.about, ...t.notes].filter(Boolean).map((l) => (
        <p key={l} className="g-ask-line">{l}</p>
      ))}
      {below ? <p className={busy ? "g-progress busy" : "g-progress"}>{below}</p> : null}
      <div className="g-actions">
        {t.status === "asks" ? (
          <button type="button" className="g-primary" onClick={() => say(true)}>
            Yes
          </button>
        ) : t.status === "over" ? (
          <button type="button" className="g-primary" onClick={() => (onKeep(), say())}>
            Keep it
          </button>
        ) : null}
        <button type="button" className="g-ghost" onClick={() => say()}>
          {busy ? "Stop" : t.status === "asks" ? "No" : t.status === "over" ? "No, thanks" : "Close"}
        </button>
      </div>
    </div>
  );
}

function ProposalCard({ p, onAsk }: { p: Proposal; onAsk: (text: string) => void }) {
  const busy = p.status === "proposed" || p.status === "building" || p.status === "switching";
  const pin = (pinned: boolean) => api("/api/pin", { pinned }).catch(() => {});
  return (
    <div className={`g-proposal ${p.status}`}>
      <p className="g-sentence">{p.sentence}</p>
      {p.risk && p.risk.level !== "ordinary" && p.status !== "switched" ? <p className={`g-risk ${p.risk.level}`}>{p.risk.why}</p> : null}
      <p className={busy ? "g-progress busy" : "g-progress"}>{STANDS[p.status]}</p>
      <div className="g-actions">
        {p.status === "built" ? (
          <button
            type="button"
            className="g-primary"
            onClick={async () => {
              await pin(true);
              await api("/api/system/approve", { id: p.id }).catch(() => {});
            }}
          >
            Do it
          </button>
        ) : null}
        {p.status === "failed" ? (
          <button type="button" className="g-primary" onClick={() => onAsk(`That change did not work: "${p.sentence}" Find out why and try another way.`)}>
            Ask Virgil to fix it
          </button>
        ) : null}
        {p.status === "switched" ? (
          <button type="button" className="g-ghost" onClick={() => onAsk("Undo the last change to the system.")}>
            Undo
          </button>
        ) : null}
        {["proposed", "building", "built", "failed"].includes(p.status) ? (
          <button type="button" className="g-ghost" onClick={() => api("/api/system/cancel", { id: p.id }).catch(() => {})}>
            {p.status === "built" ? "Not now" : p.status === "failed" ? "Leave it" : "Stop"}
          </button>
        ) : null}
        {["switched", "refused", "cancelled"].includes(p.status) ? <PinOff pin={pin} /> : null}
        {p.status === "built" ? <span className="g-after">You will be asked for your password.</span> : null}
      </div>
      <details>
        <summary>See exactly what changes</summary>
        {p.progress ? <p className="g-raw">{p.progress}</p> : null}
        <pre>{p.lines}</pre>
        {p.closure?.length ? <pre>{p.closure.join("\n")}</pre> : null}
        {p.otherChanges ? <p className="g-raw">The configuration also has {p.otherChanges} other unsaved change(s); they are part of this.</p> : null}
      </details>
    </div>
  );
}

function PinOff({ pin }: { pin: (b: boolean) => void }) {
  useEffect(() => {
    pin(false);
  }, [pin]);
  return null;
}


// Whatever breaks while drawing leaves no blank window behind: it starts anew, once a minute at most.
const anew = () => {
  const last = Number(sessionStorage.getItem("anew") || 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem("anew", String(Date.now()));
  location.reload();
};
createRoot(document.getElementById("root")!, { onUncaughtError: (e) => (console.error(e), anew()) }).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
