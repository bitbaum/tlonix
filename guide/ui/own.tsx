// The windows of Loki and OrangeCat (server/ourapps.mjs): the same parts, the
// same chat and the same sign-in as Virgil's, each with what it is for. What is
// not here yet is on the website, one press away in the person's browser.

import { StrictMode, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ChatThread, Composer, type ChatMessageData } from "@bitbaum/chatkit/react";
import "@bitbaum/chatkit/styles.css";
import "./styles.css";
import "./own.css";
import { ago, api, transcribe } from "./api";
import type { AccountView, LokiView } from "./types";

type Part<T> = { list?: T[]; error?: string };
type View = { app: string; name: string; site: string; account: AccountView; parts?: Record<string, Part<any>>; at?: number };
type Project = { name: string; description: string | null; liveUrl: string | null; builderPref: string | null; lastDispatchAt: string | null };
type Session = { session: string; builder: string; reportedAt: string | null; openUrl: string };
type FleetTool = { id: string; label: string; ready: boolean; status: string; plan?: string | null; limitNote?: string | null };
type FleetOffload = {
  fromName: string;
  pressure: { kind: string; severity: string; detail: string };
  target: { id: string; machineId: string | null; channel: "cloud" | "local"; name: string; server: boolean; reason: string };
  summary: string;
};
type FleetDevice = {
  id: string;
  machineId: string | null;
  channel: "cloud" | "local";
  name: string;
  kind: "laptop" | "server" | "cloud";
  online: boolean;
  alwaysOn: boolean;
  lastSeenAt: string | null;
  cpus: number | null;
  load1: number | null;
  memTotalGb: number | null;
  memFreeGb: number | null;
  diskTotalGb: number | null;
  diskFreeGb: number | null;
  gpus: string[];
  openTabs: string[];
  zellijSessions: string[];
  tools: FleetTool[];
  terminalUrl: string;
  offload: FleetOffload | null;
};
type Site = { id: string; name: string; previewUrl: string; publicUrl: string; online: boolean; unpublishedChanges: boolean; build: { status: string; error: string | null } | null };
type Pending = { id: string; type: string; title: string; description?: string | null; reasoning?: string | null };
type CatEvent = { id: string; title: string; start: string; end: string | null; all_day: boolean; where: string | null; url: string | null };
type Todo = { id: string; title: string; notes: string | null; due: string | null; due_has_time: boolean; overdue: boolean; with_bot: { name?: string } | null; url: string | null };
type Bot = { id: string; name: string; about: string | null; does_alone: string[]; asks_first: string[]; working_on: { id: string; title: string; state: string }[]; url: string };
type Waits = { id: string; sentence: string; yes_does: string; asked_by: { name?: string } | null; reaches_others: boolean };
type Act = (act: string, args: object, said: string) => Promise<boolean>;

const APP = new URLSearchParams(location.search).get("app") === "orangecat" ? "orangecat" : "loki";
const PAGES: Record<string, [string, string][]> = {
  loki: [["ask", "Ask Loki"], ["devices", "Devices"], ["projects", "Projects"], ["sessions", "Working now"], ["sites", "Websites"], ["waiting", "Waiting for you"]],
  orangecat: [["today", "Today"], ["talk", "Talk"], ["todos", "To-dos"], ["bots", "Bots"], ["waiting", "Waiting for you"]],
};
const EVERY = 3 * 60_000; // read again while the window is looked at
const SOON = 20_000; // and on coming back to it, when it is older than this

/** An address from outside becomes a link only when it is a web address. It opens in the person's browser. */
function Out({ to, children }: { to: string | null | undefined; children: ReactNode }) {
  if (!to || !/^https:\/\//i.test(to)) return null;
  return <a className="g-link" href={to} target="_blank" rel="noreferrer">{children}</a>;
}
const day = (s: string) => (s.length === 10 ? new Date(`${s}T00:00`) : new Date(s));
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function dayName(d: Date) {
  const now = new Date();
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return "Tomorrow";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
const clock = (s: string) => day(s).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A list, or why there is none. */
function List<T>({ part, none, children }: { part?: Part<T>; none: string; children: (list: T[]) => ReactNode }) {
  if (!part) return <div className="g-shimmer" aria-label="Loading" />;
  if (!part.list) return <p className="g-note">This could not be read: {part.error}</p>;
  return part.list.length ? <>{children(part.list)}</> : <p className="g-quiet">{none}</p>;
}

/** One line to write in, and its button. */
function Say({ label, button, onSay, start = false, long = false }: { label: string; button: string; onSay: (text: string) => Promise<boolean>; start?: boolean; long?: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await onSay(text.trim())) setText("");
    setBusy(false);
  };
  return (
    <form className="o-say" onSubmit={send}>
      {long ? (
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={label} aria-label={label} autoFocus={start} maxLength={4000} />
      ) : (
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={label} aria-label={label} autoFocus={start} maxLength={200} />
      )}
      <button className="g-primary" disabled={!text.trim() || busy}>{busy ? "…" : button}</button>
    </form>
  );
}

/** Yes and No under something that is shown whole. One press each, and not twice. */
function YesNo({ onAnswer }: { onAnswer: (yes: boolean) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const press = async (yes: boolean) => {
    setBusy(true);
    await onAnswer(yes);
    setBusy(false);
  };
  return (
    <div className="o-row">
      <button className="g-primary" disabled={busy} onClick={() => void press(true)}>Yes</button>
      <button className="o-button" disabled={busy} onClick={() => void press(false)}>No</button>
    </div>
  );
}

// ── a conversation: with Loki, the Cat or a bot ─────────────────────────────
type Talker = { who: string; name: string; title: string; line: string; status: string; anew?: boolean };
const LOKI: Talker = { who: "loki", name: "Loki", title: "What do you want built?", line: "Ask about your projects, your agents or your websites.", status: "Loki is looking", anew: true };
function Talk({ to, act, onAnswered }: { to: Talker; act: Act; onAnswered: () => void }) {
  const [waits, setWaits] = useState<Waits[]>([]);
  const [messages, setMessages] = useState<ChatMessageData[] | null>(null);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const turn = useRef(0);
  const [trouble, setTrouble] = useState("");
  // Read when the page opens and when the person comes back to the window: they
  // may have gone on on the website. Never over a question that is on its way,
  // nor over one that failed and can still be tried again.
  useEffect(() => {
    const look = () => {
      const then = turn.current;
      api<{ turns: { role: "user" | "assistant"; text: string }[] }>(`/api/our/talk?with=${encodeURIComponent(to.who)}`)
        .then(({ turns }) => {
          setTrouble("");
          setMessages((m) => (turn.current !== then || m?.some((x) => x.failed) ? m : turns.map((t, i) => ({ id: `k${i}`, role: t.role, content: t.text }))));
        })
        .catch((e) => (setTrouble(e.message), setMessages((m) => m ?? [])));
    };
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [to.who]);
  const send = async (question: string) => {
    if (asked !== null) return;
    const mine = ++turn.current;
    setText("");
    setAsked(question);
    setMessages((m) => [...(m ?? []), { id: `u${mine}`, role: "user", content: question }]);
    const answer = await api<{ text: string; waiting?: Waits[] }>("/api/our/talk", { text: question, with: to.who })
      .then((r): ChatMessageData => {
        if (turn.current === mine && r.waiting) setWaits((w) => [...w.filter((x) => !r.waiting!.some((y) => y.id === x.id)), ...r.waiting!]);
        return { id: `a${mine}`, role: "assistant", content: r.text };
      })
      .catch((e): ChatMessageData => ({ id: `a${mine}`, role: "assistant", content: "", failed: true, failure: { message: e.message } }));
    if (turn.current !== mine) return; // a new chat was begun meanwhile
    setMessages((m) => [...(m ?? []), answer]);
    setAsked(null);
    onAnswered();
  };
  const anew = async () => {
    turn.current++;
    setAsked(null);
    setMessages([]);
    await api("/api/our/talk/new", { with: to.who }).catch(() => {});
  };
  const retry = (id: string) => {
    const list = messages ?? [];
    const at = list.findIndex((m) => m.id === id);
    const question = list.slice(0, at < 0 ? undefined : at).reverse().find((m) => m.role === "user");
    if (!question) return;
    setMessages(list.slice(0, list.indexOf(question)));
    void send(question.content);
  };
  const empty = messages?.length === 0;
  return (
    <div className="o-chat">
      {to.anew && messages && messages.length > 0 && <button className="g-link o-new" onClick={() => void anew()}>New chat</button>}
      <div className="o-thread">
        {empty ? (
          <div className="g-welcome">
            <h1>{to.title}</h1>
            <p className="g-quiet">{to.line}</p>
          </div>
        ) : (
          <ChatThread
            messages={messages ?? []}
            loading={messages === null}
            live={asked === null ? null : { status: to.status }}
            onReply={(t) => void send(t)}
            onRetry={(answer) => retry(answer?.id ?? messages?.at(-1)?.id ?? "")}
            share={false}
            speaker={null}
          />
        )}
        {trouble && <p className="g-quiet" role="status">What was said before could not be read: {trouble}</p>}
        {waits.length > 0 && (
          <section className="o-asks" aria-label={`${to.name} asks for your yes`}>
            <CatWaits part={{ list: waits }} act={async (what, args, said) => {
              const ok = await act(what, args, said);
              if (ok) setWaits((w) => w.filter((x) => x.id !== (args as { id: string }).id));
              return ok;
            }} />
          </section>
        )}
      </div>
      <Composer value={text} onValueChange={setText} onSend={(t) => void send(t)} placeholder={to.who === "loki" ? "Ask Loki…" : `Write to ${to.name}…`} ariaLabel={to.who === "loki" ? "Ask Loki" : `Write to ${to.name}`} sending={asked !== null} density="compact" layout="inline" autoFocus voice={{ transcribe, showServerDetail: true }} />
    </div>
  );
}

/** The Cat or one of the bots, and the conversation with it. */
function TalkAtCat({ bots, who, onWho, act, onAnswered }: { bots: Bot[]; who: string; onWho: (who: string) => void; act: Act; onAnswered: () => void }) {
  const bot = bots.find((b) => b.id === who);
  const to: Talker = bot
    ? { who: bot.id, name: bot.name, title: bot.name, line: bot.about ?? "One of your bots.", status: `${bot.name} is thinking` }
    : { who: "cat", name: "the Cat", title: "What is on your mind?", line: "The Cat knows your days, your to-dos and what you offer.", status: "The Cat is thinking" };
  return (
    <div className="o-talk">
      {bots.length > 0 && (
        <div className="o-who" role="group" aria-label="Who you talk to">
          {[{ id: "cat", name: "The Cat" }, ...bots].map((b) => <button key={b.id} aria-pressed={b.id === to.who} onClick={() => onWho(b.id)}>{b.name}</button>)}
        </div>
      )}
      <Talk key={to.who} to={to} act={act} onAnswered={onAnswered} />
    </div>
  );
}

// ── Loki ────────────────────────────────────────────────────────────────────
function Projects({ part, act }: { part?: Part<Project>; act: Act }) {
  const [open, setOpen] = useState("");
  return (
    <List part={part} none="No projects yet. Say in “Ask Loki” what you want built, or have a website written under “Websites”.">
      {(list) => (
        <ul className="o-list">
          {list.map((p) => (
            <li key={p.name}>
              <div className="o-line">
                <b>{p.name}</b>
                <span className="o-row">
                  <Out to={p.liveUrl}>Open</Out>
                  <button className="g-link" aria-expanded={open === p.name} onClick={() => setOpen(open === p.name ? "" : p.name)}>Give work</button>
                </span>
              </div>
              {p.description && <p>{p.description}</p>}
              <p className="g-quiet">
                {p.builderPref === "local" ? "Works on your computer" : "Works in Loki's cloud"}
                {p.lastDispatchAt ? ` · last work ${ago(Date.parse(p.lastDispatchAt))}` : " · no work yet"}
              </p>
              {open === p.name && (
                <Say long start label={`What should be done in ${p.name}?`} button="Send" onSay={async (task) => {
                  const ok = await act("work", { project: p.name, task }, `Sent to ${p.name}. You hear from Loki when it is finished.`);
                  if (ok) setOpen("");
                  return ok;
                }} />
              )}
            </li>
          ))}
        </ul>
      )}
    </List>
  );
}

/** Whether Loki may work on this computer: the same as in Virgil's Settings. */
function ThisComputer() {
  const [v, setV] = useState<LokiView | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const look = () => void api("/api/loki").then(setV).catch(() => {});
    look();
    const t = setInterval(look, v?.code ? 3000 : 60_000);
    return () => clearInterval(t);
  }, [v?.code]);
  if (!v) return null;
  const connect = async () => {
    setBusy(true);
    await api("/api/loki", { act: "connect" }).then(setV).catch((e) => setV({ ...v, said: e.message }));
    setBusy(false);
  };
  return (
    <section className="o-here">
      <h2>This computer</h2>
      <p>{v.said}</p>
      {v.code ? <p className="g-code">{v.code}</p> : !v.key && <button className="g-primary" disabled={busy} onClick={() => void connect()}>Connect this computer</button>}
    </section>
  );
}

function Devices({ part, act }: { part?: Part<FleetDevice>; act: Act }) {
  const [moving, setMoving] = useState("");
  return (
    <>
      <List part={part} none="No computers or servers are reporting to Loki yet.">
        {(list) => (
          <ul className="o-list">
            {list.map((d) => {
              const kindLabel = d.kind === "server" ? "Always-on server" : d.kind === "cloud" ? "Loki Cloud" : "Computer";
              const specs = [
                d.online ? "Online" : "Offline",
                kindLabel,
                d.memFreeGb !== null && d.memTotalGb !== null ? `${d.memFreeGb}/${d.memTotalGb} GB RAM free` : null,
                d.diskFreeGb !== null && d.diskTotalGb !== null ? `${d.diskFreeGb}/${d.diskTotalGb} GB disk free` : null,
                d.cpus !== null && d.load1 !== null ? `load ${d.load1.toFixed(1)} on ${d.cpus} cores` : null,
                d.gpus.length ? d.gpus.join(", ") : null,
              ]
                .filter(Boolean)
                .join(" · ");
              const toolsLine = d.tools
                .map((t) => `${t.label}: ${t.limitNote ? `${t.status} (${t.limitNote})` : t.status}`)
                .join(" · ");
              const movableTab = d.openTabs.find((t) => t.toLowerCase() !== "loki-home");
              return (
                <li key={d.id}>
                  <div className="o-line">
                    <b>{d.name}</b>
                    <span className="o-row">
                      {d.online && <Out to={d.terminalUrl}>Open terminal</Out>}
                    </span>
                  </div>
                  <p className="g-quiet">{specs}</p>
                  {toolsLine && <p className="g-quiet">AI tools: {toolsLine}</p>}
                  {d.zellijSessions.length > 0 && (
                    <p className="g-quiet">Zellij sessions: {d.zellijSessions.join(", ")}</p>
                  )}
                  {d.offload && d.online && (
                    <div className="o-here">
                      <p>{d.offload.summary}</p>
                      {movableTab ? (
                        <button
                          className="g-primary"
                          disabled={moving === d.id}
                          onClick={async () => {
                            setMoving(d.id);
                            await act(
                              "move",
                              {
                                session: movableTab,
                                targetChannel: d.offload!.target.channel,
                                targetMachine: d.offload!.target.machineId ?? undefined,
                                sourceChannel: d.channel,
                              },
                              `Moving ${movableTab} to ${d.offload!.target.name}.`,
                            );
                            setMoving("");
                          }}
                        >
                          {moving === d.id ? "Moving…" : `Move ${movableTab} to ${d.offload.target.name}`}
                        </button>
                      ) : (
                        <Out to={d.offload.target.machineId ? `https://loki.orangecat.ch/terminal?source=machine&machine=${encodeURIComponent(d.offload.target.machineId)}` : "https://loki.orangecat.ch/terminal?source=cloud"}>
                          Open {d.offload.target.name} terminal
                        </Out>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </List>
      <ThisComputer />
    </>
  );
}

const Sessions = ({ part }: { part?: Part<Session> }) => (
  <>
    <List part={part} none="No agent is at work right now.">
      {(list) => (
        <ul className="o-list">
          {list.map((s) => (
            <li key={`${s.builder}/${s.session}`}>
              <div className="o-line"><b>{s.session}</b><Out to={s.openUrl}>Watch</Out></div>
              <p className="g-quiet">{s.builder === "local" ? "On your computer" : "In Loki's cloud"}{s.reportedAt ? ` · seen ${ago(Date.parse(s.reportedAt))}` : ""}</p>
            </li>
          ))}
        </ul>
      )}
    </List>
    <ThisComputer />
  </>
);

function Sites({ part, act }: { part?: Part<Site>; act: Act }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <>
      <List part={part} none="No websites yet.">
        {(list) => (
          <ul className="o-list">
            {list.map((s) => (
              <li key={s.id}>
                <div className="o-line"><b>{s.name}</b><span className="o-row">{s.online && <Out to={s.publicUrl}>Open</Out>}<Out to={s.previewUrl}>Private preview</Out></span></div>
                <p className="g-quiet">
                  {s.build?.status === "running" ? "Being written" : s.build?.status === "failed" ? `Stopped: ${s.build.error ?? "it was not finished"}` : s.online ? (s.unpublishedChanges ? "Online, with newer changes that are not" : "Online") : "Only you can see it"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </List>
      {open ? (
        <section className="o-here">
          <h2>A new website</h2>
          <div className="o-say"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Its name" aria-label="Its name" maxLength={80} autoFocus /></div>
          <Say long label="What it is, who it is for, and every fact it should say" button="Write it" onSay={async (words) => {
            const ok = await act("site", { name, words }, `Loki is writing ${name}. Only you can see it until you publish it.`);
            if (ok) (setOpen(false), setName(""));
            return ok;
          }} />
        </section>
      ) : (
        <button className="o-button" onClick={() => setOpen(true)}>New website</button>
      )}
    </>
  );
}

const LokiWaits = ({ part, act }: { part?: Part<Pending>; act: Act }) => (
  <List part={part} none="Nothing waits for you.">
    {(list) => (
      <ul className="o-list">
        {list.map((w) => (
          <li key={w.id}>
            <b>{w.title}</b>
            {w.description && <p>{w.description}</p>}
            {w.reasoning && <p className="g-quiet">Why: {w.reasoning}</p>}
            <YesNo onAnswer={(yes) => act("decide", { id: w.id, yes }, yes ? "Your yes is given." : "Refused. Nothing was done.")} />
          </li>
        ))}
      </ul>
    )}
  </List>
);

// ── OrangeCat ───────────────────────────────────────────────────────────────
function TodoLine({ t, act, bots = [] }: { t: Todo; act: Act; bots?: Bot[] }) {
  const [busy, setBusy] = useState(false);
  return (
    <li className="o-todo">
      <input type="checkbox" checked={busy} disabled={busy} aria-label={`Done: ${t.title}`} onChange={async () => {
        setBusy(true);
        if (!(await act("done", { id: t.id, done: true }, `Done: ${t.title}`))) setBusy(false);
      }} />
      <div>
        <b>{t.title}</b>
        {t.notes && <p>{t.notes}</p>}
        {(t.due || t.with_bot) && (
          <p className={t.overdue ? "o-late" : "g-quiet"}>
            {t.due && `${t.overdue ? "Was due: " : ""}${dayName(day(t.due))}${t.due_has_time ? `, ${clock(t.due)}` : ""}`}
            {t.due && t.with_bot && " · "}
            {t.with_bot && `with ${t.with_bot.name ?? "a bot"}`}
          </p>
        )}
      </div>
      {!t.with_bot && bots.length > 0 && (
        <select aria-label={`Give to a bot: ${t.title}`} value="" onChange={(e) => {
          const bot = bots.find((b) => b.id === e.target.value);
          if (bot) void act("give", { bot: bot.id, todo: t.id }, `${bot.name} has it now.`);
        }}>
          <option value="">Give to…</option>
          {bots.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
    </li>
  );
}

function Today({ parts, act }: { parts?: View["parts"]; act: Act }) {
  const end = new Date(new Date().setHours(23, 59, 59, 999));
  const due = (parts?.todos?.list as Todo[] | undefined)?.filter((t) => t.due && day(t.due) <= end) ?? [];
  return (
    <>
      {due.length > 0 && (<section><h2>To do today</h2><ul className="o-list">{due.map((t) => <TodoLine key={t.id} t={t} act={act} />)}</ul></section>)}
      {parts?.todos?.error && <p className="g-note">Your to-dos could not be read: {parts.todos.error}</p>}
      <List part={parts?.events as Part<CatEvent>} none="Nothing in your calendar for the next seven days.">
        {(list) => {
          const now = new Date(new Date().setHours(0, 0, 0, 0));
          const days = new Map<string, CatEvent[]>();
          for (const e of [...list].sort((a, b) => +day(a.start) - +day(b.start))) {
            const d = day(e.start) < now ? now : day(e.start); // begun earlier, and still on
            days.set(d.toDateString(), [...(days.get(d.toDateString()) ?? []), e]);
          }
          return [...days].map(([d, events]) => (
            <section key={d}>
              <h2>{dayName(new Date(d))}</h2>
              <ul className="o-list">
                {events.map((e) => (
                  <li key={`${e.id}${e.start}`} className="o-event">
                    <time>{e.all_day ? "All day" : clock(e.start)}</time>
                    <div><b>{e.title}</b>{e.where && <p className="g-quiet">{e.where}</p>}</div>
                    <Out to={e.url}>Open</Out>
                  </li>
                ))}
              </ul>
            </section>
          ));
        }}
      </List>
    </>
  );
}

const Todos = ({ parts, act }: { parts?: View["parts"]; act: Act }) => (
  <>
    <Say label="Something to do…" button="Add" onSay={(title) => act("add", { title }, `Added: ${title}`)} />
    <List part={parts?.todos as Part<Todo>} none="Nothing to do.">
      {(list) => <ul className="o-list">{list.map((t) => <TodoLine key={t.id} t={t} act={act} bots={parts?.bots?.list as Bot[]} />)}</ul>}
    </List>
  </>
);

const DOING: Record<string, string> = { working: "at work on", needs_you: "needs you for", reported: "has finished" };
const Bots = ({ part, act, site, onTalk }: { part?: Part<Bot>; act: Act; site: string; onTalk: (id: string) => void }) => (
  <>
    <List part={part} none="No bots yet. You make your first one on the website.">
      {(list) => (
        <ul className="o-list">
          {list.map((b) => (
            <li key={b.id}>
              <div className="o-line"><b>{b.name}</b><button className="g-link" onClick={() => onTalk(b.id)}>Talk</button></div>
              {b.about && <p>{b.about}</p>}
              {b.working_on.map((w) => <p key={w.id} className="g-quiet">{DOING[w.state] ?? w.state.replaceAll("_", " ")}: {w.title}</p>)}
              {b.asks_first.length > 0 && <p className="g-quiet">Asks you first: {b.asks_first.join(", ")}</p>}
              <Say label={`Something for ${b.name} to do…`} button="Give" onSay={(title) => act("give", { bot: b.id, title }, `${b.name} has it now.`)} />
            </li>
          ))}
        </ul>
      )}
    </List>
    <Out to={`${site}/companions/talk`}>Make a bot</Out>
  </>
);

const CatWaits = ({ part, act }: { part?: Part<Waits>; act: Act }) => (
  <List part={part} none="Nothing waits for you.">
    {(list) => (
      <ul className="o-list">
        {list.map((w) => (
          <li key={w.id}>
            <b>{w.sentence}</b>
            <p>{w.yes_does}</p>
            <p className="g-quiet">{[w.asked_by?.name && `Asked by ${w.asked_by.name}`, w.reaches_others && "Others will see it"].filter(Boolean).join(" · ")}</p>
            <YesNo onAnswer={(yes) => act("decide", { id: w.id, yes }, yes ? "Your yes is given." : "Refused. Nothing was done.")} />
          </li>
        ))}
      </ul>
    )}
  </List>
);

// ── the window ──────────────────────────────────────────────────────────────
function Own() {
  const [view, setView] = useState<View | null>(null);
  const [page, setPage] = useState(PAGES[APP][0][0]);
  const [who, setWho] = useState("cat");
  const [trouble, setTrouble] = useState("");
  const [note, setNote] = useState<{ text: string; undo?: string; bad?: boolean } | null>(null);
  const [opening, setOpening] = useState(false);
  const last = useRef(0);
  const reading = useRef(0);

  const read = useCallback(async () => {
    const mine = ++reading.current;
    last.current = Date.now();
    try {
      const v = await api<View>(`/api/our?app=${APP}`);
      if (mine === reading.current) (setView(v), setTrouble(""));
    } catch {
      // The service is restarting, for one: what is shown stays.
      if (mine === reading.current) setTrouble("Virgil does not answer right now. This is tried again.");
    }
  }, []);

  const signedIn = view?.account.signedIn;
  const asking = opening || Boolean(view?.account.asking);
  useEffect(() => void read(), [read]);
  useEffect(() => {
    const soon = trouble ? 10_000 : signedIn === false && asking ? 2500 : EVERY;
    const t = setInterval(() => (soon < EVERY || document.hasFocus()) && void read(), soon);
    const back = () => Date.now() - last.current > SOON && void read();
    addEventListener("focus", back);
    return () => (clearInterval(t), removeEventListener("focus", back));
  }, [read, trouble, signedIn, asking]);
  useEffect(() => {
    if (!note || note.bad) return;
    const t = setTimeout(() => setNote(null), 9000);
    return () => clearTimeout(t);
  }, [note]);

  const act: Act = async (what, args, said) => {
    try {
      const r = await api<{ undo?: string }>("/api/our/do", { app: APP, act: what, args });
      setNote({ text: said, undo: r.undo });
      await read();
      return true;
    } catch (e) {
      setNote({ text: `That did not work: ${(e as Error).message}`, bad: true });
      return false;
    }
  };
  const undo = async (key: string) => {
    try {
      await api("/api/our/undo", { undo: key });
      setNote({ text: "Taken back." });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    }
    await read();
  };
  const signIn = async () => {
    setOpening(true);
    await api("/api/account/in", {}).catch((e) => setNote({ text: e.message, bad: true }));
    await read();
    setOpening(false);
  };

  const name = APP === "loki" ? "Loki" : "OrangeCat";
  useEffect(() => void (document.title = name), [name]);
  const parts = view?.parts;
  const waiting = parts?.waiting?.list?.length ?? 0;

  if (!view) return <main className="o-alone">{trouble ? <p>{trouble}</p> : <div className="g-shimmer" aria-label="Loading" />}</main>;
  if (!signedIn)
    return (
      <main className="o-alone">
        <img src={`icons/${APP}.svg`} alt="" />
        <h1>{name}</h1>
        <p>{APP === "loki" ? "Say what you want built. Agents build it, and you watch." : "Your days, your to-dos and your bots, in one place."}</p>
        {view.account.shut ? (
          <p className="g-note">Your keyring is locked. Unlock it, and this window goes on by itself.</p>
        ) : asking ? (
          <p className="g-quiet">Your browser is open. Say yes there, and come back.</p>
        ) : (
          <button className="g-primary" onClick={() => void signIn()}>Sign in with OrangeCat</button>
        )}
        <p className="g-quiet">One sign-in for Loki, OrangeCat and Virgil. Your password stays in the browser.</p>
        {note?.bad && <p className="g-note" role="alert">{note.text}</p>}
        <Out to={view.site}>Open the website</Out>
      </main>
    );

  return (
    <div className="o-window">
      <nav aria-label={name}>
        <div className="o-brand"><img src={`icons/${APP}.svg`} alt="" /><span>{name}</span></div>
        {PAGES[APP].map(([id, label]) => (
          <button key={id} aria-current={page === id ? "page" : undefined} onClick={() => setPage(id)}>
            {label}
            {id === "waiting" && waiting > 0 && <i aria-label={`${waiting} waiting`}>{waiting}</i>}
          </button>
        ))}
        <span className="o-foot">{view.account.name && <span>{view.account.name}</span>}<Out to={view.site}>Open the website</Out></span>
      </nav>
      <main className={page === "ask" || page === "talk" ? "is-chat" : undefined}>
        {trouble && <p className="g-note" role="status">{trouble}</p>}
        {page === "ask" ? (
          <Talk to={LOKI} act={act} onAnswered={() => void read()} />
        ) : page === "talk" ? (
          <TalkAtCat bots={(parts?.bots?.list ?? []) as Bot[]} who={who} onWho={setWho} act={act} onAnswered={() => void read()} />
        ) : (
          <div className="o-page" key={page}>
            <h1>{PAGES[APP].find(([id]) => id === page)?.[1]}</h1>
            {page === "devices" && <Devices part={parts?.machines} act={act} />}
            {page === "projects" && <Projects part={parts?.projects} act={act} />}
            {page === "sessions" && <Sessions part={parts?.sessions} />}
            {page === "sites" && <Sites part={parts?.sites} act={act} />}
            {page === "today" && <Today parts={parts} act={act} />}
            {page === "todos" && <Todos parts={parts} act={act} />}
            {page === "bots" && <Bots part={parts?.bots} act={act} site={view.site} onTalk={(id) => (setWho(id), setPage("talk"))} />}
            {page === "waiting" && (APP === "loki" ? <LokiWaits part={parts?.waiting} act={act} /> : <CatWaits part={parts?.waiting} act={act} />)}
          </div>
        )}
        {note && (
          <div className={`o-said${note.bad ? " is-bad" : ""}`} role={note.bad ? "alert" : "status"}>
            <span>{note.text}</span>
            {note.undo && <button className="g-link" onClick={() => void undo(note.undo!)}>Undo</button>}
            <button className="g-link" onClick={() => setNote(null)}>Close</button>
          </div>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Own /></StrictMode>);
