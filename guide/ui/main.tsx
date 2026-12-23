// Virgil's window (DESIGN.md §9). One line to say what you want, and nothing
// else until there is something to show. Then, in this order: the
// conversation with the steps Virgil took, what changed (Keep · Undo), what
// waits for approval, and, while typing, the settings the words name as live
// controls. The window is exactly as tall as that content.

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChatHistory, ChatThread, Composer, DEFAULT_CHAT_APP_LABELS, ModelChip, ModelSheet, type ChatMessageData, type ThinkingStep } from "@bitbaum/chatkit/react";
import { newId, type ConversationSummary } from "@bitbaum/chatkit";
import type { Attachment } from "@bitbaum/chatkit";
import "@bitbaum/chatkit/styles.css";
import "./styles.css";
import { confident, direction, match, normalise, typedNumber } from "../shared/match.mjs";
import { confidentMood, LEVEL_STEP, matchMoods } from "../shared/moods.mjs";
import { getWish, haltWish, makeWish, openWish, playWish, printWish } from "../shared/play.mjs";
import { api, stream, transcribe } from "./api";
import { startListen, type ListenHandle } from "./listen";
import { Desks } from "./desks";
import { AppRow, Apps } from "./apps";
import { Control, fmt } from "./controls";
import { NowPlaying } from "./playing";
import { PlaceView } from "./place";
import type { Models, Playing, Place, App, Card, CardItem, Mood, Offer, Option, Proposal, Recent, Setting, Value } from "./types";

// Six Worlds a day, a different six tomorrow: the picker stays small however
// many Worlds there are.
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
    if (/\b(on|enable|start)\b/.test(q) && cur !== true) return { value: true, label: "Turn on" };
    if (/\b(off|disable|stop|no)\b/.test(q) && cur !== false) return { value: false, label: "Turn off" };
    if (!/\b(on|off)\b/.test(q)) return { value: !cur, label: cur ? "Turn off" : "Turn on" };
    return null;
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

const PROVIDER: Record<string, string> = { ollama: "a model on this computer", "openai-compat": "your model", "api-key": "your Anthropic key", "claude-cli": "your Claude Code" };
const EXAMPLES = ["bigger text", "play some jazz", "why is it slow?"];
type AskChoice = { id: string; label: string; say: string; kind: string };
type Ask = { question: string; line: string; options: AskChoice[] };
type Phase = "idle" | "listening" | "thinking" | "done";
// What the choices of model are called, and what tells them apart.
const MODEL_NAMES: Record<string, string> = { "claude:haiku": "Claude Haiku: quickest", "claude:sonnet": "Claude Sonnet: a balance", "claude:opus": "Claude Opus: thinks hardest" };
/** "claude-haiku-4-5-20251001" is Haiku 4.5; other companies' ids are said without the lab. */
const modelName = (id: string) => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?$/.exec(id);
  if (m) return `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  return MODEL_NAMES[id]?.split(":")[0] ?? id.split("/").at(-1)!;
};
const CHAT_LABELS = { ...DEFAULT_CHAT_APP_LABELS, noChats: "Nothing yet. What you say to Virgil is kept here, on this computer." };
const NOBODY: ReadonlySet<string> = new Set();
// What a person can ask for, in their words. The first row needs no model.
const HELP: { what: string; say: string[]; model: boolean }[] = [
  { what: "Change how it looks and feels", say: ["bigger text", "darker", "a different World", "make it feel like autumn"], model: false },
  { what: "Play something", say: ["play some jazz", "something calm", "stop the music"], model: false },
  { what: "Get an app", say: ["apps", "whatsapp", "I need something to edit photos"], model: false },
  { what: "Fix something", say: ["why is it slow?", "the sound does not work"], model: true },
  { what: "Ask about this computer", say: ["what is filling the disk?", "what changed lately?"], model: true },
  { what: "Go back", say: ["undo the last change", "recent"], model: true },
];
// The Tlonix mark (site/img/brand/mark.svg), drawn here so it takes the accent.
const MARK = "M3.000 50.000a47.000 47.000 0 1 0 94.000 0a47.000 47.000 0 1 0 -94.000 0ZM25.501 43.610a33.840 33.840 0 1 0 67.680 0a33.840 33.840 0 1 0 -67.680 0ZM43.084 44.423a24.365 24.365 0 1 0 48.730 0a24.365 24.365 0 1 0 -48.730 0ZM53.994 48.632a17.543 17.543 0 1 0 35.085 0a17.543 17.543 0 1 0 -35.085 0ZM59.204 52.846a12.631 12.631 0 1 0 25.261 0a12.631 12.631 0 1 0 -25.261 0ZM60.951 55.305a9.094 9.094 0 1 0 18.188 0a9.094 9.094 0 1 0 -18.188 0ZM61.371 55.829a6.548 6.548 0 1 0 13.096 0a6.548 6.548 0 1 0 -13.096 0ZM61.791 55.131a4.714 4.714 0 1 0 9.429 0a4.714 4.714 0 1 0 -9.429 0Z";
const STAR = "M66.51 46.64 C68.20 53.43 68.20 53.43 74.99 55.13 C68.20 56.83 68.20 56.83 66.51 63.62 C64.81 56.83 64.81 56.83 58.02 55.13 C64.81 53.43 64.81 53.43 66.51 46.64Z";
// A conversation left alone this long starts fresh the next time.
const FORGET_AFTER = 30 * 60 * 1000;

function App() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [moods, setMoods] = useState<Mood[]>([]);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [query, setQuery] = useState("");
  const [said, setSaid] = useState(""); // said in the launcher, on its way here
  const [card, setCard] = useState<Card>({ items: [], sentence: "" });
  const [recent, setRecent] = useState<Recent[]>([]);
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [live, setLive] = useState<{ text: string; steps: ThinkingStep[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [voice, setVoice] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(0);
  const [choice, setChoice] = useState<Ask | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const [shortcuts, setShortcuts] = useState({ type: "Meta+Space", listen: "Meta+Alt+Space" });
  const listenRef = useRef<ListenHandle | null>(null);
  const beginListenRef = useRef<() => void>(() => {});
  const haltWorkRef = useRef<() => void>(() => {});
  const busyRef = useRef(false);
  const [fresh, setFresh] = useState(false);
  const [model, setModel] = useState<{ name: string; canTurnOnLocal: boolean }>({ name: "none", canTurnOnLocal: false });
  const [offered, setOffered] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [appHits, setAppHits] = useState<App[]>([]);
  // The apps Virgil looked up while answering, shown under his answer as
  // choices with Get, Add and Ask, so a wish for an app ends in a choice.
  const [appChoices, setAppChoices] = useState<App[]>([]);
  const [panel, setPanel] = useState<null | "worlds" | "desktop" | "recent" | "help" | "apps" | "chats">(null);
  // This conversation, and the ones before it (kept by the service, on this computer).
  const chatId = useRef(newId("c"));
  const [chats, setChats] = useState<{ list: ConversationSummary[]; state: "loading" | "ready" | "error" }>({ list: [], state: "loading" });
  const [playing, setPlaying] = useState<Playing>({ playing: false });
  const [models, setModels] = useState<Models | null>(null);
  const [picking, setPicking] = useState(false);
  // Where a setting lives, shown beside the conversation (place.tsx): the
  // setting it is about. Virgil's changes open it, and so do the person's.
  const [places, setPlaces] = useState<Place[]>([]);
  const [shownSetting, setShownSetting] = useState<string | null>(null);
  // The quick window of Meta+Space, or Virgil as an app window (shell/guide-shell.py).
  const [mode, setMode] = useState<"popup" | "app">("popup");
  // Wide enough for the stage beside the conversation (styles.css, 860px).
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 860px)").matches);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 860px)");
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const tellHeight = useRef<() => void>(() => {});
  const byId = useMemo(() => new Map(settings.map((s) => [s.id, s])), [settings]);
  const abort = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLElement | null>(null);
  const convoRef = useRef<HTMLDivElement | null>(null);
  const hiddenAt = useRef(0);
  // What each of the person's messages carried, so Retry sends it again.
  const carried = useRef(new Map<string, Attachment[]>());

  const hits = useMemo(() => (query.trim() ? match(settings, query, { limit: 3 }) : []), [settings, query]);
  const moodHits = useMemo(() => (query.trim() ? (matchMoods(moods, query, { limit: 2 }) as { mood: Mood; score: number }[]) : []), [moods, query]);
  const place = mode === "app" && shownSetting ? places.find((p) => p.settings.includes(shownSetting)) : undefined;
  const placeSettings = useMemo(() => (place ? place.settings.flatMap((id) => byId.get(id) ?? []) : []), [place, byId]);
  const show = useCallback((id: string) => {
    setPanel(null);
    setShownSetting(id);
  }, []);
  const shownIds = useMemo(() => {
    const ids = new Set<string>(hits.map((h) => h.setting.id));
    if (panel === "worlds") for (const id of ["world", "wallpaperLook"]) if (byId.has(id)) ids.add(id);
    if (byId.has("deskStyle")) ids.add("deskStyle");
    for (const i of card.items) ids.add(i.id);
    for (const s of placeSettings) ids.add(s.id);
    return [...ids];
  }, [hits, card, panel, byId, placeSettings]);

  const loadValues = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const r = await api<{ values: Record<string, Value> }>("/api/values", { ids }).catch(() => null);
    if (r) setValues((v) => ({ ...v, ...r.values }));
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

  const loadRecent = useCallback(async () => {
    const r = await api<{ recent: Recent[] }>("/api/recent").catch(() => null);
    if (r) setRecent(r.recent);
  }, []);

  const loadInfo = useCallback(() => {
    api<{ settings: Setting[]; places: Place[]; moods: Mood[]; voice: boolean; welcome: boolean; model: string; models: Models; playing: Playing; canTurnOnLocal: boolean; hints?: string[]; listenShortcut?: string; typeShortcut?: string }>("/api/catalogue")
      .then((c) => {
        setSettings(c.settings);
        setPlaces(c.places || []);
        setMoods(c.moods || []);
        setVoice(c.voice);
        setModels(c.models ?? null);
        setPlaying(c.playing ?? { playing: false });
        setFresh(c.welcome);
        setModel({ name: c.model, canTurnOnLocal: c.canTurnOnLocal });
        setHints(c.hints || []);
        setShortcuts({ type: c.typeShortcut || "Meta+Space", listen: c.listenShortcut || "Meta+Alt+Space" });
      })
      .catch(() => {});
    api<{ offers: Offer[] }>("/api/offers")
      .then((r) => setOffers(r.offers || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadInfo();
    api<Card>("/api/pending").then(setCard).catch(() => {});
    api<{ proposals: Proposal[] }>("/api/system")
      .then((r) => setProposals(Object.fromEntries(r.proposals.map((p) => [p.id, p]))))
      .catch(() => {});
    loadRecent();
  }, [loadInfo, loadRecent]);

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
  const openCount = Object.keys(proposals).length;
  useEffect(() => {
    for (const el of [bodyRef.current, convoRef.current]) if (el) el.scrollTop = el.scrollHeight;
  }, [messages, live, openCount, card.items.length]);

  // The service tells the window what changed elsewhere (the model's previews, builds).
  useEffect(() => {
    let stop = false;
    (async () => {
      while (!stop) {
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
            } else if (ev === "playing") setPlaying(data);
            else if (ev === "show") show(String(data.id));
            else if (ev === "said")
              api<{ text: string }>("/api/said", {})
                .then((r) => r.text && setSaid(r.text))
                .catch(() => {});
            else if (ev === "listen") beginListenRef.current();
            else if (ev === "stop") haltWorkRef.current();
            else if (ev === "recent") loadRecent();
            else if (ev === "system") setProposals((p) => ({ ...p, [data.id]: data }));
          });
        } catch {
          /* the service restarted: try again */
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    })();
    return () => {
      stop = true;
    };
  }, [loadRecent, show]);

  // Called by the window program when it is shown or hidden.
  useEffect(() => {
    (window as any).__guide = {
      mode(m: "popup" | "app") {
        document.documentElement.dataset.mode = m;
        setMode(m);
      },
      shown() {
        if (hiddenAt.current && Date.now() - hiddenAt.current > FORGET_AFTER) {
          setMessages([]);
          chatId.current = newId("c");
          setAppChoices([]);
          setNote(null);
        }
        setValues({});
        loadInfo();
        loadRecent();
        api("/api/warm", {}).catch(() => {});
        api<{ listen: boolean }>("/api/listen/taken", {})
          .then((r) => (r.listen ? beginListenRef.current() : (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus()))
          .catch(() => (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus());
      },
      escape() {
        if (busyRef.current) {
          haltWorkRef.current();
          return true;
        }
        return false;
      },
      listen() {
        const mic = document.querySelector(".ck-composer .ck-mic") as HTMLButtonElement | null;
        if (mic && mic.getAttribute("aria-pressed") !== "true") mic.click();
      },
      listenDone() {
        const mic = document.querySelector(".ck-composer .ck-mic") as HTMLButtonElement | null;
        if (mic && mic.getAttribute("aria-pressed") === "true") mic.click();
      },
      // The conversation stays: an answer or a build may finish while the
      // person is elsewhere, and is there when they come back.
      hidden() {
        hiddenAt.current = Date.now();
        setQuery("");
        setPanel(null);
        setShownSetting(null);
        setProposals((p) => Object.fromEntries(Object.entries(p).filter(([, x]) => ["proposed", "building", "built", "switching"].includes(x.status))));
      },
    };
  }, [loadInfo, loadRecent]);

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

  const ask = useCallback(async (text: string, attachments: Attachment[] = []) => {
    const id = `${Date.now()}`;
    const t0 = Date.now();
    // The thread draws what went with the words: pictures small, files by name.
    const shown = attachments.map((a) => (a.kind === "image" ? { kind: "image" as const, name: a.name, previewUrl: `data:${a.mimeType};base64,${a.dataBase64}` } : { kind: "text" as const, name: a.name }));
    if (attachments.length) carried.current.set(`u${id}`, attachments);
    setMessages((m) => [...m, { id: `u${id}`, role: "user", content: text, ...(shown.length ? { attachments: shown } : {}) }]);
    setAppChoices([]);
    setSending(true);
    setPhase("thinking");
    document.documentElement.dataset.busy = "1";
    setPanel(null);
    setLive({ text: "", steps: [] });
    let acc = "";
    const steps: ThinkingStep[] = [];
    const ctl = new AbortController();
    abort.current = ctl;
    let failed: string | null = null;
    try {
      await stream(
        "/api/ask",
        { text, attachments, chat: chatId.current },
        (ev, data) => {
          if (ev === "done" && data.model) setModels((m) => (m ? { ...m, served: data.model } : m));
          if (ev === "text") {
            acc += data.text;
            setLive({ text: acc, steps: [...steps] });
          } else if (ev === "ask" && data.options) {
            setChoice({ question: data.question || data.line, line: data.line, options: data.options });
          } else if (ev === "tool") {
            steps.push(stepFor(String(data.name || ""), data.input));
            if (data.name === "search_apps" && (data.input?.query || data.input?.category)) {
              api<{ apps: App[] }>(`/api/apps?q=${encodeURIComponent(String(data.input.query || data.input.category))}`)
                .then((r) => setAppChoices(r.apps.slice(0, 4)))
                .catch(() => {});
            }
            setLive({ text: acc, steps: [...steps] });
          } else if (ev === "error") failed = data.message;
          else if (ev === "done" && !data.ok && !data.stopped) failed = data.error || "The model could not answer.";
          // The final words come from the service: the model's line, checked
          // against what was really changed, and the changes themselves.
          else if (ev === "done" && typeof data.text === "string" && data.text) {
            acc = data.text;
            setOffered(data.offer === "localModel");
          }
        },
        ctl.signal,
      );
    } catch (e) {
      if (!ctl.signal.aborted) failed = (e as Error).message;
    }
    setLive(null);
    setSending(false);
    setPhase(failed ? "idle" : "done");
    document.documentElement.dataset.busy = "";
    const did = steps.length ? { thinking: { steps, durationMs: Date.now() - t0 } } : {};
    const answer: ChatMessageData = failed ? { id: `a${id}`, role: "assistant", content: acc, failed: true, failure: { message: failed }, ...did } : { id: `a${id}`, role: "assistant", content: acc || "Done.", ...did };
    setMessages((m) => [...m, answer]);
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
  const togglePanel = (p: typeof panel) => {
    if (p === "chats") loadChats();
    setPanel((now) => (now === p ? null : p));
  };
  // The picker is a page of its own, more than the quick window has room for.
  const openPicker = () => {
    setPicking(true);
    if (mode === "popup") api("/api/window", {}).catch(() => {});
  };
  const newChat = () => {
    if (sending) return;
    chatId.current = newId("c");
    setMessages([]);
    setAppChoices([]);
    setPanel(null);
  };
  const openChat = async (id: string) => {
    if (sending) return;
    try {
      const { chat } = await api<{ chat: { messages: ChatMessageData[] } | null }>(`/api/chat?id=${encodeURIComponent(id)}`);
      if (!chat) throw new Error("That conversation is gone.");
      chatId.current = id;
      setAppChoices([]);
      setMessages(chat.messages);
      setPanel(null);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  // Shown at once; the list the service has is read again after.
  const changeChat = (path: string, body: { id: string; title?: string }) =>
    api(path, body)
      .catch((e) => setNote(e.message))
      .then(loadChats);
  const useModels = (path: string, body: unknown) => {
    api<Models>(path, body)
      .then((m) => {
        setModels(m);
        setModel((x) => ({ ...x, name: m.name }));
      })
      .catch((e) => setNote(e.message));
  };

  const onSend = useCallback(
    (text: string, attachments: Attachment[] = []) => {
      const t = text.trim();
      if (!t && !attachments.length) return false;
      used();
      setQuery("");
      setChoice(null);
      setPhase("thinking");
      if (!attachments.length) {
        api<Ask & { kind: string; action?: string; line: string }>("/api/decide", { text: t })
          .then((d) => {
            if (d.kind === "ask" && d.options?.length) {
              setChoice({ question: d.question || d.line, line: d.line, options: d.options });
              setNote(d.line);
              setPhase("done");
              return;
            }
            if (d.kind === "act" && d.action === "undo") {
              undoLastRef.current();
              return;
            }
            runWish(t, attachments);
          })
          .catch(() => runWish(t, attachments));
        return;
      }
      runWish(t, attachments);
    },
    [used],
  );

  const runWish = useCallback(
    (text: string, attachments: Attachment[] = []) => {
      const t = text.trim();
      if (!t && !attachments.length) return false;
      // A picture or a file goes to the model with the words, whatever they say.
      if (attachments.length) return void ask(t, attachments);
      // Two words open what the window itself holds; everything else is a wish.
      if (/^(\?|help|what (else|can (you|i|virgil) (do|ask|say))|what do you do)\??$/i.test(t)) return void setPanel("help");
      if (/^(the )?worlds?$/i.test(t)) return void setPanel("worlds");
      if (/^(the |my )?(desktop|desktop (style|layout)|layout)$/i.test(t)) return void setPanel("desktop");
      if (/^(the |my |more |get |show (me )?)?(apps?|programs?|software|app ?store)$/i.test(t)) return void setPanel("apps");
      if (/^(recent(ly)?|history|what (did i|have i) (change|keep|kept)d?)\??$/i.test(t)) return void setPanel("recent");
      // "Print", "set up a printer": asked once, since finding printers speaks
      // on the network; when that was allowed, the printers' own page opens.
      if (printWish(t)) return void printing();
      // "Get Telegram": an app Virgil knows needs no model; the ways to have it
      // are shown as if its name had been typed. Any other name is a wish.
      const get = getWish(t);
      if (get) {
        api<{ named: boolean }>(`/api/apps?q=${encodeURIComponent(get)}`)
          .then((r) => (r.named ? setQuery(get) : ask(t)))
          .catch(() => ask(t));
        return;
      }
      // The name of a place ("touchpad", "sound settings") opens it.
      const named = t.toLowerCase().replace(/^(the |my |show (me )?(the |my )?)/, "").replace(/ (settings|options|preferences)$/, "");
      const there = places.find((p) => p.id === named || p.name.toLowerCase() === named);
      if (there) return void showFrom(there.settings.find((id) => byId.has(id)) ?? there.settings[0]!);
      // "play some jazz", "stop": the service does it at once.
      if (makeWish(t) !== null || playWish(t) !== null || (haltWish(t) && (playing.playing || playing.last))) return void ask(t);
      // The fast path: words that clearly name one setting and a way to move it.
      const local = match(settings, t, { limit: 3 });
      if (openWish(t) && !confident(local)) return void ask(t);
      if (confident(local)) {
        const s = local[0]!.setting;
        const sug = suggest(s, values[s.id]?.value, t, direction(t));
        if (sug) {
          change(s.id, sug.value);
          show(s.id);
          return;
        }
      }
      // A mood ("autumn", "cosy evening"): several settings at once, no model.
      const mh = matchMoods(moods, t, { limit: 2 }) as { mood: Mood; score: number }[];
      if (confidentMood(mh, local)) {
        applyMood(mh[0]!.mood.id);
        return;
      }
      ask(t);
    },
    [settings, places, byId, mode, moods, values, change, applyMood, ask, used, show, playing, showFrom],
  );

  // Said in the launcher: the same as said here, once the settings are known.
  useEffect(() => {
    if (!said || !settings.length) return;
    setSaid("");
    onSend(said);
  }, [said, settings, onSend]);

  const stop = useCallback(() => {
    abort.current?.abort();
    api("/api/stop", {}).catch(() => {});
  }, []);

  const undoLast = useCallback(async () => {
    setPhase("thinking");
    setNote("Putting the last change back.");
    if (card.items.length) await undo();
    else {
      const last = recent.find((r) => r.undoable);
      if (last) await api("/api/undo-kept", { commit: last.commit }).catch((e) => setNote(e.message));
      else setNote("There was nothing to undo.");
    }
    setPhase("done");
  }, [card.items.length, recent]);
  const undoLastRef = useRef(undoLast);
  undoLastRef.current = undoLast;

  const haltWork = useCallback(() => {
    listenRef.current?.cancel();
    listenRef.current = null;
    stop();
    setPhase("idle");
    setLevel(0);
    setNote("Stopped.");
    document.documentElement.dataset.busy = "";
  }, [stop]);
  haltWorkRef.current = haltWork;

  const beginListen = useCallback(async () => {
    if (!voice) {
      setNote("Speaking is off until a speech model is on this computer. Type for now.");
      return;
    }
    listenRef.current?.cancel();
    listenRef.current = null;
    setPhase("listening");
    setNote("Listening. Speak, then pause. Stop or Esc cancels.");
    document.documentElement.dataset.busy = "1";
    listenRef.current = await startListen({
      onLevel: setLevel,
      onCancel: () => {
        listenRef.current = null;
        setPhase("idle");
        setLevel(0);
        document.documentElement.dataset.busy = "";
      },
      onError: (message) => {
        setNote(message);
        setPhase("idle");
        document.documentElement.dataset.busy = "";
      },
      onDone: async (audio) => {
        listenRef.current = null;
        setPhase("thinking");
        setNote("Turning speech into words, on this computer.");
        try {
          const said = await transcribe(audio);
          if (!said) {
            setNote("I did not catch that. Try again, or type.");
            setPhase("idle");
            return;
          }
          setNote(`Heard: ${said}`);
          onSend(said);
        } catch (e) {
          setNote((e as Error).message);
          setPhase("idle");
        }
      },
    });
  }, [voice, haltWork, onSend]);
  beginListenRef.current = beginListen;

  const keep = async () => {
    const summary = card.sentence || card.items.map((i) => `${i.name} ${i.from} → ${i.to}`).join("; ");
    const r = await api<{ kept: number; commit?: string }>("/api/keep", {}).catch((e) => setNote(e.message));
    if (r && r.kept) setNote(`${summary ? `${summary}. ` : ""}Kept. Say “undo the last thing” to take it back.`);
    setPhase("done");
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
  const nudgeCard = (dir: 1 | -1) => {
    if (card.mood) return applyMood(card.mood.id, card.mood.level + dir * LEVEL_STEP);
    const [only] = card.items;
    const s = only && byId.get(only.id);
    if (card.items.length === 1 && s && s.type === "number" && card.items[0]!.source === "window") {
      const step = s.id === "textSize" ? s.step! : Math.max(s.step!, Math.round((s.max! - s.min!) / 20 / s.step!) * s.step!);
      const before = Number(values[s.id]?.value ?? only.value);
      change(s.id, Math.min(s.max!, Math.max(s.min!, before + dir * step * (s.invert ? -1 : 1))));
    } else ask(dir > 0 ? "A bit more." : "A bit less.");
  };

  // A card of screen changes only: its one question is "keep this display setup?".
  const onlyScreens = card.items.length > 0 && card.items.every((i) => i.confirmUntil);
  // Only the settings the words are clearly about get a "→ value" chip.
  const lead = hits[0]?.score ?? 0;
  const aimed = new Set(hits.filter((h) => h.score >= lead - 0.12).map((h) => h.setting.id));
  const world = byId.get("world");
  const skyLook = byId.get("wallpaperLook");
  const typing = Boolean(query.trim());
  const deskStyle = byId.get("deskStyle");
  const open = Object.values(proposals);
  const getApp = (attr: string) => {
    setQuery("");
    setPanel(null);
    propose("install", attr);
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
  const appActions = { onGet: getApp, onWeb: webApp, onAsk: askAbout };
  const talking = messages.length > 0 || live !== null;
  const busy = phase === "listening" || phase === "thinking" || sending || open.some((p) => p.status === "building");
  busyRef.current = busy;
  if (typeof document !== "undefined") document.documentElement.dataset.busy = busy ? "1" : "";
  const offer = !typing && !talking && !card.items.length && !open.length && !panel ? offers.find((o) => !sessionStorage.getItem(`offer:${o.id}`) && !localStorage.getItem(`offer:${o.id}`)) : undefined;
  const quiet = !typing && !talking && !card.items.length && !open.length && !panel && !note;
  // A conversation reads like one: what was said above, where you say the
  // next thing at the bottom. The quick window, empty, stays one line.
  const chat = talking || mode === "app";
  const composer = (
    <Composer
      value={query}
      onValueChange={setQuery}
      onSend={onSend}
      placeholder="Say what you want…"
      ariaLabel="Say what you want"
      sending={sending}
      onStop={haltWork}
      density="compact"
      layout="inline"
      autoFocus
      // Pictures, screenshots and text files, as chatkit reads and
      // shrinks them; the service passes them to whichever model answers.
      attach={{ maxFiles: 4, maxImageEdge: 1568 }}
      attachmentOnlyText="Look at what I attached."
      voice={{ transcribe }}
      labels={voice ? undefined : { dictation: { unavailable: "Speaking is coming: no speech model is installed yet." } as any }}
    />
  );

  return (
    <div className="g-veil" onMouseDown={(e) => mode === "popup" && e.target === e.currentTarget && api("/api/hide", {})}>
      <main className={chat ? "g-card is-chat" : "g-card"} aria-label="Virgil" ref={cardRef}>
        <div className="g-bar">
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
          {chat ? <span className="g-title">Virgil</span> : composer}
          {busy ? (
            <button type="button" className="g-stop" onClick={haltWork}>
              Stop
            </button>
          ) : null}
          {chat && models && (models.choices.length || model.name !== "none") ? (
            <ModelChip model={models.own?.model} label="Automatic" picked={models.pick} served={models.served} format={modelName} onOpen={openPicker} className="g-model" />
          ) : null}
          {mode === "popup" ? (
            <button type="button" className="g-popout" title="Open as a window: it stays, and you can move and resize it" aria-label="Open as a window" onClick={() => api("/api/window", {}).catch(() => {})}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : null}
        </div>

        <div className="g-split">
          {chat ? (
            <section className="g-convo" aria-label="Conversation">
              <div className="g-convo-scroll" ref={convoRef} aria-live="polite">
            {talking ? (
              <div className="g-thread">
                <ChatThread
                  messages={messages}
                  live={live}
                  onStop={haltWork}
                  onReply={onSend}
                  onRetry={() => {
                    const last = [...messages].reverse().find((m) => m.role === "user");
                    if (last) {
                      setMessages((m) => m.slice(0, -1));
                      ask(last.content, carried.current.get(last.id));
                    }
                  }}
                  share={false}
                  speaker={null}
                  labels={{ thinking: "Working", thought: "What Virgil did", thoughtFor: "What Virgil did in {time}" }}
                />
              </div>
            ) : (
              <div className="g-welcome">
                <svg className="g-welcome-mark" viewBox="0 0 100 100" aria-hidden="true">
                  <path fillRule="evenodd" d={MARK} />
                  <path className="g-star" d={STAR} />
                </svg>
                <p>What would you like?</p>
                <div className="g-try">
                  {EXAMPLES.map((t) => (
                    <button key={t} type="button" className="g-say" onClick={() => onSend(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
              </div>
              <div className="g-dock">{composer}</div>
            </section>
          ) : null}
          <section className="g-body g-stage" aria-label="What Virgil shows" aria-live="polite" ref={bodyRef}>

            {phase === "listening" || phase === "thinking" ? (
              <p className={`g-phase ${phase}`} aria-live="polite">
                {phase === "listening" ? "Listening" : "Working"}
                {phase === "listening" ? <span className="g-level" style={{ transform: `scaleX(${Math.max(0.08, level)})` }} /> : null}
              </p>
            ) : null}

            {choice ? (
              <div className="g-ask">
                <p>{choice.question}</p>
                <div className="g-actions">
                  {choice.options.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className={o.kind === "other" ? "g-ghost" : "g-primary"}
                      onClick={() => {
                        setChoice(null);
                        if (o.kind === "other") {
                          setQuery("");
                          (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus();
                          setNote("Say it in your own words.");
                          return;
                        }
                        if (o.kind === "web") return void webApp(o.id, false);
                        if (o.kind === "install") return void getApp(o.id);
                        onSend(o.say);
                      }}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {talking && appChoices.length && !typing ? (
              <div className="g-group">
                <h2>{appChoices.length > 1 ? "The choices" : "The app"}</h2>
                {appChoices.map((a) => (
                  <AppRow key={a.attr || a.id} app={a} {...appActions} />
                ))}
              </div>
            ) : null}

            <NowPlaying now={playing} onTrouble={setNote} onRoom={() => change("listeningRoom", "open")} />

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

            {open.map((p) => (
              <ProposalCard key={p.id} p={p} onAsk={onSend} />
            ))}

            {note ? <p className="g-note">{note}</p> : null}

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
                {hits.map(({ setting: s }) => (
                  <Control key={s.id} s={s} v={values[s.id]} options={options[s.id]} onChange={change} onPropose={propose} suggestion={aimed.has(s.id) ? suggest(s, values[s.id]?.value, query, direction(query)) : null} />
                ))}
              </div>
            ) : null}

            {typing && !hits.length && !moodHits.length && !appHits.length ? (
              model.name === "none" && model.canTurnOnLocal ? null : (
                <p className="g-quiet g-hint">Enter, and Virgil works it out.</p>
              )
            ) : null}

            {model.name === "none" && model.canTurnOnLocal && (offered || (typing && !hits.length && !moodHits.length)) ? (
              <p className="g-turn-on">
                For wishes in your own words, turn on a model on this computer.
                <button type="button" className="g-ghost small" onClick={() => propose("localModel", "")}>
                  Turn on
                </button>
              </p>
            ) : null}

            {place && !panel && !typing ? (
              <PlaceView place={place} focus={shownSetting!} settings={placeSettings} values={values} options={options} onChange={change} onPropose={propose} onRefresh={refreshPlace} onClose={() => setShownSetting(null)} onTrouble={setNote} />
            ) : null}

            {/* The first question a new computer asks: where are you coming from? */}
            {deskStyle && (panel === "desktop" || (mode === "app" && fresh && !panel && !place && !typing && !talking && !card.items.length && !open.length)) ? (
              <Desks title={fresh ? "What are you used to?" : "How the desktop is laid out"} now={values.deskStyle?.value} onPick={(v) => change("deskStyle", v)} />
            ) : null}

            {(panel === "worlds" || (mode === "app" && wide && !panel && !place && !typing && !card.items.length && !open.length && !appChoices.length)) && world ? (
              <div className="g-group">
                <div className="g-worlds">
                  {todaysSix(world.options!.filter((o) => o.value !== "auto" && o.value !== "drawn")).map((o) => (
                    <button key={String(o.value)} type="button" aria-pressed={values.world?.value === o.value} onClick={() => change("world", o.value)}>
                      <img src={`worlds/${o.value}.jpg`} alt="" loading="lazy" />
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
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

            {panel === "chats" ? (
              <div className="g-chats">
                <ChatHistory
                  conversations={chats.list}
                  state={chats.state}
                  activeId={chatId.current}
                  busyIds={sending ? new Set([chatId.current]) : NOBODY}
                  onOpen={openChat}
                  onNew={newChat}
                  onRename={(id, title) => changeChat("/api/chat/rename", { id, title })}
                  onRemove={(id) => {
                    if (id === chatId.current) newChat();
                    changeChat("/api/chat/remove", { id });
                  }}
                  onRetry={loadChats}
                  labels={CHAT_LABELS}
                />
              </div>
            ) : null}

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
                    onClick={() => {
                      api("/api/update/apply", {}).catch(() => {});
                      sessionStorage.setItem(`offer:${offer.id}`, "1");
                      setOffers((o) => [...o]);
                      setNote("Using the update now. Apps you have open keep running.");
                    }}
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

            {fresh && quiet && !offer ? (
              <p className="g-hint-line">
                {shortcuts.type} to type. {shortcuts.listen} to speak.
              </p>
            ) : null}

            {quiet && !offer && !chat ? (
              <p className="g-try">
                <span>Try</span>
                {[...hints, ...EXAMPLES.filter((t) => !hints.includes(t))].slice(0, 4).map((t) => (
                  <button key={t} type="button" className="g-say" onClick={() => onSend(t)}>
                    {t}
                  </button>
                ))}
                <button type="button" className="g-say more" onClick={() => setPanel("help")}>
                  what else?
                </button>
              </p>
            ) : null}
          </section>
        </div>

        {!quiet || offer || chat ? (
        <footer className="g-foot">
          <span title={PROVIDER[model.name]}>{model.name === "none" ? "Settings only: no AI model yet" : "Virgil is an AI and can be wrong"}</span>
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
          <button type="button" className="g-link" aria-pressed={panel === "recent"} onClick={() => setPanel((p) => (p === "recent" ? null : "recent"))}>
            Changes
          </button>
          <button type="button" className="g-link" aria-pressed={panel === "help"} onClick={() => setPanel((p) => (p === "help" ? null : "help"))}>
            Help
          </button>
        </footer>
        ) : null}
      </main>
      {models ? (
        <ModelSheet
          open={picking}
          onClose={() => setPicking(false)}
          vendors={models.vendors}
          current={models.own}
          check={(vendor, key) => api("/api/models/check", { vendor, key })}
          onSave={(own) => useModels("/api/models/own", own)}
          onClear={() => useModels("/api/models/forget", {})}
          freeModels={models.choices}
          freePick={models.pick}
          onFreePick={(id) => useModels("/api/models/pick", { id })}
          format={(id) => MODEL_NAMES[id] ?? modelName(id)}
          labels={MODEL_LABELS}
        />
      ) : null}
    </div>
  );
}

const MODEL_LABELS = {
  title: "Who answers",
  lead: "Virgil thinks with the model you choose here. Music, opening apps and most settings need none.",
  pickTitle: "Through your Claude",
  pickHint: "Uses your own Claude account.",
  auto: "Automatic",
  autoHint: "What this computer is set up with",
  ownTitle: "Or with a key of your own",
  safetyTitle: "Where the key goes",
  safetyBody: "Into the keyring of this computer. It is sent only to the company you choose, together with what you say to Virgil.",
};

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

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
