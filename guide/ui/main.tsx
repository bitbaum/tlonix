// Virgil's window. One line to say what you want; under it, a living list:
// matching settings as live controls while you type, the model's answer when
// the words need one, one card for what changed (Keep · Undo · a bit more),
// and, with nothing typed, the common controls, today's World and Recently.

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChatThread, Composer, type ChatMessageData } from "@bitbaum/chatkit/react";
import "@bitbaum/chatkit/styles/chat.css";
import "./styles.css";
import { confident, direction, match, normalise, typedNumber } from "../shared/match.mjs";
import { confidentMood, LEVEL_STEP, matchMoods } from "../shared/moods.mjs";
import { api, stream, transcribe } from "./api";
import { Control, fmt } from "./controls";
import type { Card, CardItem, Group, Mood, Option, Proposal, Recent, Setting, Value } from "./types";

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

function App() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [moods, setMoods] = useState<Mood[]>([]);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [query, setQuery] = useState("");
  const [card, setCard] = useState<Card>({ items: [], sentence: "" });
  const [recent, setRecent] = useState<Recent[]>([]);
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [live, setLive] = useState<{ text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [voice, setVoice] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [model, setModel] = useState<{ name: string; canTurnOnLocal: boolean }>({ name: "none", canTurnOnLocal: false });
  const [offered, setOffered] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hoverWorld, setHoverWorld] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [discover, setDiscover] = useState(false);
  const [tab, setTab] = useState<"quick" | "worlds" | "recent">("quick");
  const byId = useMemo(() => new Map(settings.map((s) => [s.id, s])), [settings]);
  const abort = useRef<AbortController | null>(null);

  const common = useMemo(() => settings.filter((s) => s.common).sort((a, b) => a.common! - b.common!), [settings]);
  const hits = useMemo(() => (query.trim() ? match(settings, query, { limit: 5 }) : []), [settings, query]);
  const moodHits = useMemo(() => (query.trim() ? (matchMoods(moods, query, { limit: 2 }) as { mood: Mood; score: number }[]) : []), [moods, query]);
  const shownIds = useMemo(() => {
    const ids = new Set<string>(hits.length || query.trim() ? hits.map((h) => h.setting.id) : [...common.map((s) => s.id), "world", ...(byId.has("wallpaperLook") ? ["wallpaperLook"] : [])]);
    for (const i of card.items) ids.add(i.id);
    return [...ids];
  }, [hits, common, card, query, byId]);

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

  const loadRecent = useCallback(async () => {
    const r = await api<{ recent: Recent[] }>("/api/recent").catch(() => null);
    if (r) setRecent(r.recent);
  }, []);

  const loadInfo = useCallback(() => {
    api<{ groups: Group[]; settings: Setting[]; moods: Mood[]; voice: boolean; welcome: boolean; model: string; canTurnOnLocal: boolean }>("/api/catalogue").then((c) => {
      setGroups(c.groups || []);
      setSettings(c.settings);
      setMoods(c.moods || []);
      setVoice(c.voice);
      setWelcome(c.welcome);
      setModel({ name: c.model, canTurnOnLocal: c.canTurnOnLocal });
    });
  }, []);

  useEffect(() => {
    loadInfo();
    api<Card>("/api/pending").then(setCard).catch(() => {});
    api<{ proposals: Proposal[] }>("/api/system")
      .then((r) => setProposals(Object.fromEntries(r.proposals.map((p) => [p.id, p]))))
      .catch(() => {});
    loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    const missing = shownIds.filter((id) => !(id in values));
    loadValues(missing);
    for (const id of shownIds) loadOptions(id);
  }, [shownIds, values, loadValues, loadOptions]);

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
            } else if (ev === "recent") loadRecent();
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
  }, [loadRecent, loadInfo]);

  // Called by the window program when it is shown or hidden.
  useEffect(() => {
    (window as any).__guide = {
      shown() {
        setValues({});
        loadInfo();
        loadRecent();
        api("/api/warm", {}).catch(() => {});
        (document.querySelector(".ck-composer textarea") as HTMLTextAreaElement | null)?.focus();
      },
      hidden() {
        setQuery("");
        setMessages([]);
        setLive(null);
        setNote(null);
        setDiscover(false);
        setProposals((p) => Object.fromEntries(Object.entries(p).filter(([, x]) => ["building", "built", "switching"].includes(x.status))));
      },
    };
  }, [loadRecent]);

  const change = useCallback(async (id: string, value: unknown) => {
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
  }, [loadValues]);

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

  const ask = useCallback(
    async (text: string) => {
      const id = `${Date.now()}`;
      setMessages((m) => [...m, { id: `u${id}`, role: "user", content: text }]);
      setSending(true);
      setLive({ text: "" });
      let acc = "";
      const ctl = new AbortController();
      abort.current = ctl;
      let failed: string | null = null;
      try {
        await stream(
          "/api/ask",
          { text },
          (ev, data) => {
            if (ev === "text") {
              acc += data.text;
              setLive({ text: acc });
            } else if (ev === "error") failed = data.message;
            else if (ev === "done" && !data.ok && !data.stopped) failed = data.error || "The model could not answer.";
            // The final words come from the service: the model's mood line,
            // checked against what was really changed, and the changes themselves.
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
      setMessages((m) => [...m, failed ? { id: `a${id}`, role: "assistant", content: acc, failed: true, failure: { message: failed } } : { id: `a${id}`, role: "assistant", content: acc || "Done." }]);
    },
    [],
  );

  const onSend = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return false;
      // The fast path: words that clearly name one setting and a way to move it.
      const local = match(settings, t, { limit: 3 });
      if (confident(local)) {
        const s = local[0]!.setting;
        const sug = suggest(s, values[s.id]?.value, t, direction(t));
        if (sug) {
          change(s.id, sug.value);
          setQuery("");
          return;
        }
      }
      // A mood ("autumn", "cosy evening"): several settings at once, no model.
      const mh = matchMoods(moods, t, { limit: 2 }) as { mood: Mood; score: number }[];
      if (confidentMood(mh, local)) {
        applyMood(mh[0]!.mood.id);
        setQuery("");
        return;
      }
      setQuery("");
      ask(t);
    },
    [settings, moods, values, change, applyMood, ask],
  );

  const stop = useCallback(() => {
    abort.current?.abort();
    api("/api/stop", {}).catch(() => {});
  }, []);

  const keep = async () => {
    const r = await api<{ kept: number; commit?: string }>("/api/keep", {}).catch((e) => setNote(e.message));
    if (r && r.kept) setNote(r.commit ? `Kept, and written down (${r.commit}).` : "Kept.");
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
  const shown = query.trim() ? hits.map((h) => h.setting) : common;
  // Only the settings the words are clearly about get a "→ value" chip: the
  // best match and any close to it ("warmer" moves the night light, not the
  // brightness listed under it).
  const lead = hits[0]?.score ?? 0;
  const aimed = new Set(hits.filter((h) => h.score >= lead - 0.12).map((h) => h.setting.id));
  const world = byId.get("world");
  const skyLook = byId.get("wallpaperLook");
  const empty = !query.trim();
  const providerLabel: Record<string, string> = {
    ollama: "Ollama · local",
    "openai-compat": "OpenAI-compat",
    "api-key": "Anthropic",
    "claude-cli": "Claude CLI",
    none: "Settings only",
  };
  const quickChips = [
    { label: "Bigger text", send: "bigger text" },
    { label: "Warmer evening", send: "cosy evening" },
    { label: "Lighter sky", send: "make the sky lighter" },
    { label: "Dark mode", send: "dark mode" },
  ];

  return (
    <div className="g-veil" onMouseDown={(e) => e.target === e.currentTarget && api("/api/hide", {})}>
      <main className="g-card" aria-label="Virgil">
        <header className="g-head">
          <span className="g-mark" aria-hidden="true" />
          <span className="g-title">Virgil</span>
          <span className={`g-pill ${model.name === "none" ? "muted" : "live"}`} title={`Active model provider: ${providerLabel[model.name] || model.name}`}>
            {providerLabel[model.name] || model.name}
          </span>
          <span className="g-spacer" />
          <button type="button" className="g-link" aria-expanded={discover} onClick={() => setDiscover((d) => !d)}>
            {discover ? "Back" : "All 45 settings"}
          </button>
          <button type="button" className="g-close" aria-label="Close" title="Close (Esc)" onClick={() => api("/api/hide", {})}>
            ×
          </button>
        </header>

        <Composer
          value={query}
          onValueChange={setQuery}
          onSend={onSend}
          placeholder="Say what you want — or pick a tab below"
          ariaLabel="Say what you want"
          sending={sending}
          onStop={stop}
          density="compact"
          layout="inline"
          autoFocus
          voice={{ transcribe }}
          labels={voice ? undefined : { dictation: { unavailable: "Speaking is coming: no speech model is installed yet." } as any }}
        />

        {empty && !discover ? (
          <nav className="g-tabs" aria-label="Virgil views">
            <button type="button" aria-pressed={tab === "quick"} onClick={() => setTab("quick")}>
              Quick
            </button>
            {world ? (
              <button type="button" aria-pressed={tab === "worlds"} onClick={() => setTab("worlds")}>
                Worlds
              </button>
            ) : null}
            <button type="button" aria-pressed={tab === "recent"} onClick={() => setTab("recent")}>
              Recent{recent.length ? ` (${Math.min(recent.length, 9)})` : ""}
            </button>
          </nav>
        ) : null}

        {discover ? (
          <Discover
            groups={groups}
            settings={settings}
            moods={moods}
            onClose={() => setDiscover(false)}
            onSetting={(s) => {
              setDiscover(false);
              setQuery(s.name);
            }}
            onMood={(m) => {
              setDiscover(false);
              applyMood(m.id);
            }}
          />
        ) : null}

        <section className="g-list" aria-live="polite" hidden={discover}>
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
                  <ul className="g-items">
                    {card.items.map((i) => (
                      <li key={i.id}>
                        <span>{i.name}</span>
                        <em>
                          {i.from} → <b>{i.to}</b>
                        </em>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : card.items.length === 1 ? (
                <p>{card.sentence}</p>
              ) : (
                <ul className="g-items">
                  {card.items.map((i) => (
                    <li key={i.id}>
                      <span>{i.name}</span>
                      <em>
                        {i.from} → <b>{i.to}</b>
                      </em>
                    </li>
                  ))}
                </ul>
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
                <button type="button" className="g-ghost small" onClick={() => nudgeCard(-1)}>
                  a bit less
                </button>
                <button type="button" className="g-ghost small" onClick={() => nudgeCard(1)}>
                  a bit more
                </button>
              </div>
              )}
              {card.items.some((i) => i.confirmUntil) ? (
                <ConfirmScreens items={card.items.filter((i) => i.confirmUntil)} onKeep={confirmScreens} onBack={putBack} />
              ) : null}
              {card.failed?.length ? <small>Not on this computer: {card.failed.map((f) => f.name).join(", ")}.</small> : null}
              {card.items.some((i) => i.after === "login") ? <small>Formats reach apps from the next login.</small> : null}
              {onlyScreens ? null : <small>{KEEP_LINE}</small>}
            </div>
          ) : null}

          {note ? <p className="g-note">{note}</p> : null}

          {Object.values(proposals).map((p) => (
            <ProposalCard key={p.id} p={p} />
          ))}

          {messages.length || live ? (
            <div className="g-thread">
              {messages.length && !live ? (
                <div className="g-thread-bar">
                  <span className="g-quiet">Conversation</span>
                  <button type="button" className="g-link" onClick={() => setMessages([])}>
                    Clear
                  </button>
                </div>
              ) : null}
              <ChatThread messages={messages} live={live} onStop={stop} onRetry={() => {
                const last = [...messages].reverse().find((m) => m.role === "user");
                if (last) {
                  setMessages((m) => m.slice(0, -1));
                  ask(last.content);
                }
              }} share={false} speaker={null} />
            </div>
          ) : null}

          {empty && tab === "quick" && !messages.length ? (
            <div className="g-quick-chips" role="group" aria-label="Try saying">
              {quickChips.map((chip) => (
                <button key={chip.label} type="button" className="g-ghost small" onClick={() => onSend(chip.send)}>
                  {chip.label}
                </button>
              ))}
            </div>
          ) : null}

          {welcome && empty && !card.items.length && !messages.length ? (
            <Welcome
              voice={voice}
              onTry={(t) => onSend(t)}
              onDone={() => {
                setWelcome(false);
                api("/api/welcome/dismiss", {}).catch(() => {});
              }}
            />
          ) : null}

          {model.name === "none" && model.canTurnOnLocal && (offered || (query.trim() && !hits.length && !moodHits.length)) ? (
            <p className="g-turn-on">
              For wishes in your own words, turn on a local model.
              <button type="button" className="g-ghost small" onClick={() => propose("localModel", "")}>
                Turn on
              </button>
            </p>
          ) : query.trim() && !hits.length && !moodHits.length ? (
            <p className="g-quiet g-hint">Press Enter and Virgil will work it out.</p>
          ) : null}

          {moodHits.length && moodHits[0]!.score >= (hits[0]?.score ?? 0) - 0.1 ? (
            <div className="g-group">
              <h2>Moods</h2>
              {moodHits.map(({ mood }) => (
                <button key={mood.id} type="button" className="g-mood" onClick={() => {
                  applyMood(mood.id);
                  setQuery("");
                }}>
                  <b>{mood.name}</b>
                  <span>{mood.say}</span>
                </button>
              ))}
            </div>
          ) : null}

          {shown.length && (!empty || tab === "quick") ? (
            <div className="g-group">
              {empty ? <h2>Common controls</h2> : null}
              {shown.map((s) => (
                <Control key={s.id} s={s} v={values[s.id]} options={options[s.id]} onChange={change} onPropose={propose} suggestion={query.trim() && aimed.has(s.id) ? suggest(s, values[s.id]?.value, query, direction(query)) : null} />
              ))}
            </div>
          ) : null}

          {empty && world && tab === "worlds" ? (
            <div className="g-group">
              <h2>Worlds</h2>
              <div className="g-worlds" onMouseLeave={() => setHoverWorld(null)}>
                {todaysSix(world.options!.filter((o) => o.value !== "auto" && o.value !== "drawn")).map((o) => (
                  <button key={String(o.value)} type="button" aria-pressed={values.world?.value === o.value} onMouseEnter={() => setHoverWorld(String(o.value))} onFocus={() => setHoverWorld(String(o.value))} onClick={() => change("world", o.value)}>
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
                {hoverWorld ? <span className="g-quiet">{world.options!.find((o) => o.value === hoverWorld)?.label}</span> : null}
              </div>
              {skyLook ? (
                <div className="g-look-row">
                  <Control s={skyLook} v={values[skyLook.id]} options={options[skyLook.id]} onChange={change} onPropose={propose} suggestion={null} />
                </div>
              ) : null}
            </div>
          ) : null}

          {empty && tab === "recent" ? (
            <div className="g-group g-recent">
              <h2>Recently kept</h2>
              {recent.length ? (
                recent.slice(0, 8).map((r) => (
                  <div key={r.commit} className="g-recent-row">
                    <span>{r.text}</span>
                    <time>{ago(r.at)}</time>
                    {r.undoable ? (
                      <button type="button" className="g-ghost small" onClick={() => api("/api/undo-kept", { commit: r.commit }).then(() => { setValues({}); setNote(`Undone: ${r.text}`); }).catch((e) => setNote(e.message))}>
                        Undo
                      </button>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="g-quiet">Changes you keep appear here, each with one-click Undo.</p>
              )}
            </div>
          ) : null}
        </section>

        <footer className="g-foot">Virgil is an AI. Settings change as you watch; anything deeper is built first and waits for your approval. Every change can be undone.</footer>
      </main>
    </div>
  );
}

const EXAMPLES = ["bigger text", "warmer in the evening", "a different World"];

// One rule, said the same way everywhere: closing keeps, Undo is one tap away.
const KEEP_LINE = "Closing the window keeps it. Every kept change is written down, and Undo in Recently puts it back.";

/** The first time: one sentence, three things to try, where the microphone is. Gone with one tap. */
function Welcome({ voice, onTry, onDone }: { voice: boolean; onTry: (t: string) => void; onDone: () => void }) {
  return (
    <div className="g-welcome">
      <p>Say or touch what you want, and your computer changes while you watch.</p>
      <div className="g-actions">
        {EXAMPLES.map((t) => (
          <button key={t} type="button" className="g-ghost small" onClick={() => onTry(t)}>
            {t}
          </button>
        ))}
        <span className="g-spacer" />
        <button type="button" className="g-primary" onClick={onDone}>
          Got it
        </button>
      </div>
      <small>{voice ? "Or press the microphone, top right, and say it. It listens on this computer." : "The microphone, top right, says how to turn speaking on."}</small>
    </div>
  );
}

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

// "What can I say?": everything Virgil can change here, by group, and the
// moods, so nobody has to guess the words.
function Discover({ groups, settings, moods, onClose, onSetting, onMood }: { groups: Group[]; settings: Setting[]; moods: Mood[]; onClose: () => void; onSetting: (s: Setting) => void; onMood: (m: Mood) => void }) {
  const [q, setQ] = useState("");
  const words = normalise(q);
  const fits = (texts: string[]) => !words || texts.some((t) => normalise(t).includes(words));
  const shownSettings = settings.filter((s) => fits([s.name, ...(s.synonyms || [])]));
  const shownMoods = moods.filter((m) => fits([m.name, m.say, ...(m.synonyms || [])]));
  return (
    <section className="g-discover" aria-label="What can I say?">
      <input className="g-discover-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search what Virgil can change" aria-label="Search what Virgil can change" autoFocus onKeyDown={(e) => e.key === "Escape" && onClose()} />
      <p className="g-quiet">Say it in your own words, in English, Deutsch, français, español or português. These are examples.</p>
      {groups.map((g) => {
        const list = shownSettings.filter((s) => s.group === g.id);
        if (!list.length) return null;
        return (
          <div key={g.id} className="g-group">
            <h2>{g.name}</h2>
            {list.map((s) => (
              <button key={s.id} type="button" className="g-say" onClick={() => onSetting(s)}>
                <b>{s.name}</b>
                <span>{(s.synonyms || []).slice(0, 3).map((w) => `“${w}”`).join("  ")}</span>
                {s.level === "system" ? <em>asks for your password</em> : null}
              </button>
            ))}
          </div>
        );
      })}
      {shownMoods.length ? (
        <div className="g-group">
          <h2>Moods: several at once</h2>
          {shownMoods.map((m) => (
            <button key={m.id} type="button" className="g-say" onClick={() => onMood(m)}>
              <b>{m.name}</b>
              <span>{m.say}</span>
            </button>
          ))}
        </div>
      ) : null}
      {!shownSettings.length && !shownMoods.length ? <p className="g-quiet">Nothing by that name. Say it anyway: Virgil may still work it out.</p> : null}
    </section>
  );
}

function ProposalCard({ p }: { p: Proposal }) {
  const busy = p.status === "building" || p.status === "switching";
  const pin = (pinned: boolean) => api("/api/pin", { pinned }).catch(() => {});
  return (
    <div className={`g-proposal ${p.status}`}>
      <p className="g-sentence">{p.sentence}</p>
      {p.risk && p.risk.level !== "ordinary" ? <p className={`g-risk ${p.risk.level}`}>{p.risk.why}</p> : null}
      <details open>
        <summary>The exact change ({p.file})</summary>
        <pre>{p.lines}</pre>
        {p.closure?.length ? <pre>{p.closure.join("\n")}</pre> : null}
      </details>
      <p className={busy ? "g-progress busy" : "g-progress"}>{p.progress || "Proposed. Nothing has changed."}</p>
      {p.otherChanges ? <small>The flake also has {p.otherChanges} other unsaved change(s); they are part of this build.</small> : null}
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
            Approve…
          </button>
        ) : null}
        {["proposed", "built", "failed"].includes(p.status) ? (
          <button type="button" className="g-ghost" onClick={() => api("/api/system/cancel", { id: p.id }).catch(() => {})}>
            Leave it
          </button>
        ) : null}
        {["switched", "refused", "cancelled"].includes(p.status) ? <PinOff pin={pin} /> : null}
      </div>
      {p.status === "built" ? <small>Approve opens the system's own password dialog. Virgil never holds the password or root.</small> : null}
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
