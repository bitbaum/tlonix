// Settings: eight doors, everything behind them live, and Virgil's own line at
// the foot of each. Whoever knows the word types it; whoever does not opens a
// door; whoever is lost asks right there, and the answer comes on the page.
import { Children, useEffect, useState, type ReactNode } from "react";
import { ago, api } from "./api";
import { Control, type Change } from "./controls";
import type { AccountView, LokiView, CalendarsView, MailAbout, MailView, Area, AreaPage, Computer, Models, Option, Place, Recent, Setting, SpeechView, SystemPage, Value } from "./types";

export type Asked = { area?: string; setting?: string };

type Ctx = {
  areas: Area[];
  places: Place[];
  byId: Map<string, Setting>;
  values: Record<string, Value>;
  options: Record<string, Option[]>;
  onChange: Change;
  onPropose: (kind: string, value: string) => void;
  onTrouble: (message: string) => void;
  onAsk: (words: string, on: Asked) => void;
  onArea: (id: string | null) => void;
  onPage: (id: AreaPage) => void;
};

const ICONS: Record<string, string> = {
  look: "M12 3a9 9 0 1 0 0 18c1.500 0 1.800-1.200 1.200-2.200-.7-1.300 0-2.800 1.600-2.800H17a4 4 0 0 0 4-4c0-5-4-9-9-9ZM7.500 12v.1M10 7.800v.1M14.500 7.800v.1",
  screens: "M3 5h18v11H3zM9 20h6M12 16v4",
  input: "M3 7h18v10H3zM7 11v.1M11 11v.1M15 11v.1M8 14h8",
  connect: "M3 9.500a13 13 0 0 1 18 0M6.500 13a8 8 0 0 1 11 0M9.800 16.400a3.300 3.300 0 0 1 4.400 0M12 19.500v.1",
  apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  virgil: "M12 3l2.100 6.900L21 12l-6.900 2.100L12 21l-2.100-6.900L3 12l6.900-2.100Z",
  privacy: "M12 3l7 3v5.500c0 4.300-2.900 7.700-7 9.500-4.100-1.800-7-5.200-7-9.500V6Z",
  computer: "M5 5h14v10H5zM3 19h18",
};

/** The pages that stand behind an area, and what they are called from there. */
export const BEHIND: Record<AreaPage, { name: string; about: string }> = {
  worlds: { name: "Worlds", about: "The place your desktop shows" },
  desktop: { name: "Desktop layout", about: "Like Tlonix, like a Mac, like Windows" },
  keys: { name: "Keys", about: "Every shortcut on one page" },
  apps: { name: "Get apps", about: "Shelves, choices, and what each costs you" },
  models: { name: "Models", about: "On this computer, or online with your key" },
  memory: { name: "What he knows about you", about: "In your own words: see it, forget it, switch it off" },
  speech: { name: "Speaking", about: "What hears you, and where that happens" },
  setup: { name: "What suits this computer", about: "Looked at once, set with one yes" },
  recent: { name: "Changes", about: "What you kept, each with its Undo" },
};

const size = (bytes: number) => `${bytes >= 1e10 ? Math.round(bytes / 1e9) : (bytes / 1e9).toFixed(1)} GB`;

function Door({ icon, name, about, onClick }: { icon?: string; name: string; about: string; onClick: () => void }) {
  return (
    <button type="button" className="g-door" onClick={onClick}>
      {icon ? (
        <svg className="g-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={icon} />
        </svg>
      ) : null}
      <span>
        <b>{name}</b>
        <small>{about}</small>
      </span>
    </button>
  );
}

export function SettingsHome({ ctx, recent, pages, onUndo }: { ctx: Ctx; recent: Recent[]; pages: SystemPage[]; onUndo: (r: Recent) => Promise<unknown> }) {
  // What it is now says more than what could be there.
  const now = (a: Area) =>
    a.says
      .filter((id) => ctx.byId.has(id) && ctx.values[id]?.said && !ctx.values[id]!.error)
      .map((id) => `${ctx.byId.get(id)!.name}: ${ctx.values[id]!.said}`)
      .join(" · ") || a.about;
  // Only the very last one: what was changed after it may stand on it.
  const last = recent[0]?.undoable && !recent[0].text.startsWith("Undo: ") ? recent[0] : undefined;
  const [undoing, setUndoing] = useState(false);
  return (
    <section className="g-settings" aria-label="Settings">
      <div className="g-doors">
        {ctx.areas.map((a) => (
          <Door key={a.id} icon={ICONS[a.id]} name={a.name} about={now(a)} onClick={() => ctx.onArea(a.id)} />
        ))}
      </div>
      {last ? (
        <p className="g-last">
          <span>
            Last changed: {last.text} <time>{ago(last.at)}</time>
          </span>
          <button type="button" className="g-ghost small" disabled={undoing} onClick={() => (setUndoing(true), onUndo(last).finally(() => setUndoing(false)))}>
            Undo
          </button>
        </p>
      ) : null}
      {pages.length ? (
        <details className="g-more">
          <summary>Everything else: the {pages.length} pages of System Settings</summary>
          <SystemPages pages={pages} onTrouble={ctx.onTrouble} />
        </details>
      ) : null}
    </section>
  );
}

/** KDE's own pages: for what Virgil has no control of his own for. */
export function SystemPages({ pages, onTrouble }: { pages: SystemPage[]; onTrouble: (m: string) => void }) {
  return (
    <div className="g-pages-list">
      {pages.map((p) => (
        <button key={p.id} type="button" title={p.about} onClick={() => api("/api/pages/open", { id: p.id }).catch((e) => onTrouble((e as Error).message))}>
          {p.name}
        </button>
      ))}
    </div>
  );
}

export function findPages(pages: SystemPage[], words: string): SystemPage[] {
  const q = words.trim().toLowerCase();
  if (q.length < 3) return [];
  const score = (p: SystemPage) => (p.name.toLowerCase().includes(q) ? 3 : p.words.some((w) => w.startsWith(q)) ? 2 : p.about.toLowerCase().includes(q) ? 1 : 0);
  return pages
    .map((p) => [p, score(p)] as const)
    .filter(([, s]) => s)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([p]) => p);
}

export function SettingsArea({ area, focus, ctx, onRefresh, children }: { area: Area; focus: string | null; ctx: Ctx; onRefresh: () => void; children?: ReactNode }) {
  // Back from System Settings: what was changed there shows here.
  useEffect(() => {
    window.addEventListener("focus", onRefresh);
    return () => window.removeEventListener("focus", onRefresh);
  }, [onRefresh]);
  // What was asked about is brought into view, not only marked.
  useEffect(() => {
    if (focus) document.querySelector(".g-settings .g-here")?.scrollIntoView({ block: "center" });
  }, [focus, area.id]);
  // Everything looked for and nothing there: said once, with the way on.
  const all = area.places.flatMap((id) => ctx.places.find((p) => p.id === id)!.settings);
  const nothing = !Children.toArray(children).length && all.length > 0 && all.every((id) => ctx.values[id]?.error);
  return (
    <section className="g-settings" aria-label={area.name}>
      {children}
      {nothing ? (
        <p className="g-note">
          {area.id === "connect" ? "No Wi-Fi or Bluetooth was found on this computer." : "This computer has none of this."}{" "}
          <button type="button" className="g-link" onClick={() => api("/api/open-screen", { id: all[0] }).catch((e) => ctx.onTrouble((e as Error).message))}>
            More in System Settings
          </button>
        </p>
      ) : null}
      {area.pages.length ? (
        <div className="g-doors few">
          {area.pages.map((id) => (
            <Door key={id} name={BEHIND[id].name} about={BEHIND[id].about} onClick={() => ctx.onPage(id)} />
          ))}
        </div>
      ) : null}
      {area.places.map((id) => {
        const place = ctx.places.find((p) => p.id === id)!;
        // What this computer does not have is not worth a line, unless it was asked for.
        const here = place.settings.flatMap((s) => ctx.byId.get(s) ?? []).filter((s) => s.id === focus || !ctx.values[s.id]?.error);
        if (!here.length) return null;
        const door = place.settings.find((s) => place.screens?.[s] ?? place.screen);
        return (
          <section key={id} className="g-place" aria-label={place.name}>
            <header>
              <h2>{place.name}</h2>
              {door ? (
                <button type="button" className="g-link" onClick={() => api("/api/open-screen", { id: door }).catch((e) => ctx.onTrouble((e as Error).message))}>
                  More in System Settings
                </button>
              ) : null}
            </header>
            {here.map((s) => (
              <div key={s.id} className={s.id === focus ? "g-here" : undefined} aria-current={s.id === focus ? "true" : undefined}>
                <Control
                  s={s}
                  v={ctx.values[s.id]}
                  options={ctx.options[s.id]}
                  onChange={ctx.onChange}
                  onPropose={ctx.onPropose}
                  suggestion={null}
                  onAsk={() => ctx.onAsk(`What does "${s.name}" do, and what would suit me?`, { area: area.id, setting: s.id })}
                />
              </div>
            ))}
          </section>
        );
      })}
    </section>
  );
}

/** Health in sentences: what it is, other online computers/servers, and Virgil for what is wrong. */
export function ThisComputer({ onAsk, onTrouble }: { onAsk: Ctx["onAsk"]; onTrouble: Ctx["onTrouble"] }) {
  const [c, setC] = useState<Computer | null>(null);
  const [fleet, setFleet] = useState<{
    devices: Array<{ id: string; name: string; kind: string; online: boolean; memFreeGb: number | null; memTotalGb: number | null; terminalUrl: string }>;
    offload: { title: string; body: string; target: { name: string; terminalUrl?: string } } | null;
  } | null>(null);
  useEffect(() => {
    api<Computer>("/api/computer").then(setC).catch((e) => onTrouble((e as Error).message));
    api<typeof fleet>("/api/devices").then(setFleet).catch(() => {});
  }, [onTrouble]);
  if (!c) return <div className="g-shimmer" />;
  const on = { area: "computer" };
  const tight = c.disk && c.disk.free < c.disk.total * 0.1;
  const slow = c.memory.free < c.memory.total * 0.1;
  const struck = c.struggles?.[0];
  const how = struck && { stopped: "stopped without shutting down", slow: "struggled", closed: "ran out of memory and closed a program" }[struck.kind];
  const otherDevices = fleet?.devices ?? [];
  return (
    <section className="g-place g-facts" aria-label="Health">
      <header>
        <h2>Health</h2>
        <button type="button" className="g-link" onClick={() => onAsk("How is this computer doing, and what would make it better?", on)}>
          Ask Virgil to look it over
        </button>
      </header>
      <Fact name="Space" say={c.disk ? `${size(c.disk.free)} free of ${size(c.disk.total)}` : "not known"} fix={tight ? () => onAsk("The disk is nearly full. What takes the room, and what can safely go?", on) : null} />
      <Fact name="Memory" say={`${size(c.memory.free)} free of ${size(c.memory.total)}`} fix={slow ? () => onAsk("Memory is nearly full. What uses it?", on) : null} />
      <Fact name="Running" say={!c.failed ? "not known" : c.failed.length ? `Did not start: ${c.failed.slice(0, 3).join(", ")}${c.failed.length > 3 ? ` and ${c.failed.length - 3} more` : ""}` : "Everything started"} fix={c.failed?.length ? () => onAsk("Why did something not start, and what would fix it?", on) : null} />
      {c.struggles ? (
        <Fact
          name="Freezes"
          say={struck ? `${how![0].toUpperCase()}${how!.slice(1)}, ${ago(struck.at * 1000)}` : "None noticed"}
          fix={struck ? () => onAsk(`This computer ${how}. The notes say: cause ${struck.cause}; busiest: ${struck.busiest.join(", ") || "nothing named"}. What happened, and what would prevent it?`, on) : null}
        />
      ) : null}
      {c.version ? <Fact name="Version" say={`${c.version}${c.earlier ? `. The start menu can go back to ${c.earlier} earlier one${c.earlier > 1 ? "s" : ""}.` : ""}`} fix={null} /> : null}
      {fleet?.offload ? (
        <Fact
          name="Offload"
          say={fleet.offload.body}
          fix={() => onAsk(`This computer is tight on capacity. Help me switch tasks to ${fleet.offload!.target.name}.`, on)}
        />
      ) : null}
      {otherDevices.length > 0 ? (
        <Fact
          name="Your devices"
          say={otherDevices
            .map((d) => `${d.name} (${d.online ? "online" : "offline"}${d.memFreeGb !== null ? `, ${d.memFreeGb} GB free` : ""})`)
            .join(" · ")}
          fix={null}
        />
      ) : null}
    </section>
  );
}

function Fact({ name, say, fix }: { name: string; say: string; fix: (() => void) | null }) {
  return (
    <div className="g-fact">
      <span className="g-name">{name}</span>
      <span>{say}</span>
      {fix ? (
        <button type="button" className="g-ghost small" onClick={fix}>
          Look into it
        </button>
      ) : null}
    </div>
  );
}

/** The one account for OrangeCat and Loki. Never needed; what it is good for is said first. */
export function Account({ account, onTrouble }: { account: AccountView | null; onTrouble: Ctx["onTrouble"] }) {
  const go = (path: string) => api(path, {}).catch((e) => onTrouble(e.message));
  return (
    <section className="g-place g-facts" aria-label="OrangeCat and Loki">
      <header>
        <h2>OrangeCat and Loki</h2>
      </header>
      <p className="g-quiet">With your account Virgil knows your calendar and your to-dos, gives work to your bots, and sees your projects and websites in Loki. Everything else in Tlonix works without it.</p>
      <div className="g-fact">
        <span className="g-name">{account?.signedIn ? "Signed in" : "Not signed in"}</span>
        <span>
          {account?.signedIn ? `${account.name ? `As ${account.name}. ` : ""}Virgil reads by himself, and adds to your own to-dos and calendar with an Undo. Anything that reaches others waits for your yes, and so does everything once he has read what others wrote.`
          : account?.shut ? "The keyring of this computer is locked, so Virgil cannot tell. Unlock it; this page changes by itself."
          : account?.asking ? "Your browser is open: say yes there, and this page changes by itself."
          : "Your browser opens and asks you there. Virgil never sees your password."}
        </span>
        <button type="button" className="g-ghost small" disabled={!account || account.shut} onClick={() => void go(account?.signedIn || account?.asking ? "/api/account/out" : "/api/account/in")}>
          {account?.signedIn ? "Sign out" : account?.asking ? "Stop" : "Sign in"}
        </button>
      </div>
    </section>
  );
}

/** Their mailbox: an address, a password made for this, and it is tried at once. */
export function Mailbox({ mail, onTrouble }: { mail: MailView | null; onTrouble: Ctx["onTrouble"] }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [about, setAbout] = useState<MailAbout | null>(null);
  const [password, setPassword] = useState("");
  const [servers, setServers] = useState({ imap: "", smtp: "" });
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const close = () => (setOpen(false), setAbout(null), setPassword(""), setWrong(""));
  const next = async () => {
    setBusy(true);
    setWrong("");
    try {
      if (!about?.ok) {
        const a = await api<MailAbout>("/api/mail", { act: "about", address });
        if (a.ok) setAbout(a);
        else setWrong(a.not ?? "That is no mail address.");
      } else {
        await api("/api/mail", { act: "connect", address, password, ...servers });
        close();
      }
    } catch (e) {
      setWrong((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className="g-place g-facts" aria-label="Your mail">
      <header>
        <h2>Your mail</h2>
      </header>
      <p className="g-quiet">Virgil finds and reads your mail when you ask, and writes answers. He sends nothing before you say yes to it, and he never deletes anything. Your mail goes through no server of ours; what he reads goes to the model you chose for him.</p>
      <div className="g-fact">
        <span className="g-name">{!mail ? "Looking…" : mail.connected ? "Connected" : "Not connected"}</span>
        <span>{mail?.connected ? `${mail.address} (${mail.place})` : mail?.shut ? "The keyring of this computer is locked, so Virgil cannot tell. Unlock it and open this page again." : "Gmail, iCloud, Fastmail and most others. Not Outlook yet."}</span>
        <button type="button" className="g-ghost small" disabled={!mail || Boolean(mail.shut)} onClick={() => (mail?.connected ? void api("/api/mail", { act: "disconnect" }).catch((e) => onTrouble(e.message)) : open ? close() : setOpen(true))}>
          {mail?.connected ? "Disconnect" : open ? "Stop" : "Connect"}
        </button>
      </div>
      {open && !mail?.connected ? (
        <form className="g-mailbox" onSubmit={(e) => (e.preventDefault(), void next())}>
          <label>
            Your mail address
            <input type="email" value={address} autoFocus autoComplete="off" onChange={(e) => (setAddress(e.target.value), setAbout(null), setWrong(""))} />
          </label>
          {about?.ok ? (
            <>
              {about.page ? (
                <p className="g-quiet">
                  {about.name} makes a password just for Virgil. Your usual one stays with you. {about.need}{" "}
                  <button type="button" className="g-ghost small" onClick={() => void api("/api/mail", { act: "page", address }).catch((e) => onTrouble(e.message))}>
                    Make one at {about.name}
                  </button>
                </p>
              ) : (
                <>
                  <p className="g-quiet">Your mail company names these two on its help pages.</p>
                  <label>
                    Server for reading (IMAP)
                    <input value={servers.imap} placeholder="imap.example.org" autoComplete="off" spellCheck={false} onChange={(e) => setServers({ ...servers, imap: e.target.value })} />
                  </label>
                  <label>
                    Server for sending (SMTP)
                    <input value={servers.smtp} placeholder="smtp.example.org" autoComplete="off" spellCheck={false} onChange={(e) => setServers({ ...servers, smtp: e.target.value })} />
                  </label>
                </>
              )}
              <label>
                {about.page ? "That password" : "Password"}
                <input type="password" value={password} autoComplete="off" onChange={(e) => (setPassword(e.target.value), setWrong(""))} />
              </label>
            </>
          ) : null}
          {wrong ? <p role="alert">{wrong.charAt(0).toUpperCase() + wrong.slice(1)}{/[.!?]$/.test(wrong) ? "" : "."}</p> : null}
          <button type="submit" className="g-primary" disabled={busy || !address.trim() || (about?.ok === true && !password)}>
            {busy ? "One moment…" : about?.ok ? "Connect" : "Next"}
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** Their calendars: a private link each, pasted once. */
export function CalendarsBox({ view, onTrouble }: { view: CalendarsView | null; onTrouble: Ctx["onTrouble"] }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const close = () => (setOpen(false), setLink(""), setWrong(""));
  const connect = async () => {
    setBusy(true);
    setWrong("");
    try {
      await api("/api/calendars", { act: "connect", link });
      close();
    } catch (e) {
      setWrong((e as Error).message);
    }
    setBusy(false);
  };
  const some = Boolean(view?.calendars.length);
  return (
    <section className="g-place g-facts" aria-label="Your calendar">
      <header>
        <h2>Your calendar</h2>
      </header>
      <p className="g-quiet">Virgil tells you what is on and when you are free. For a new appointment he opens Google Calendar with everything filled in, and you press Save. He cannot change or delete anything. What he looks up goes to the model you chose for him.</p>
      {view?.calendars.map((c) => (
        <div className="g-fact" key={c.id}>
          <span className="g-name">{c.name}</span>
          <span>{c.place}</span>
          <button type="button" className="g-ghost small" aria-label={`Disconnect ${c.name}`} onClick={() => void api("/api/calendars", { act: "disconnect", id: c.id }).catch((e) => onTrouble(e.message))}>
            Disconnect
          </button>
        </div>
      ))}
      <div className="g-fact">
        <span className="g-name">{!view ? "Looking…" : some ? "Another one" : "Not connected"}</span>
        <span>{view?.shut ? "The keyring of this computer is locked, so Virgil cannot tell. Unlock it and open this page again." : "Google, and any other calendar that gives you a private link."}</span>
        <button type="button" className="g-ghost small" disabled={!view || Boolean(view.shut)} onClick={() => (open ? close() : setOpen(true))}>
          {open ? "Stop" : "Connect"}
        </button>
      </div>
      {open ? (
        <form className="g-mailbox" onSubmit={(e) => (e.preventDefault(), void connect())}>
          <ol className="g-quiet">
            <li>
              Open Google Calendar's settings.{" "}
              <button type="button" className="g-ghost small" onClick={() => void api("/api/calendars", { act: "page" }).catch((e) => onTrouble(e.message))}>
                Open them
              </button>
            </li>
            <li>On the left, click your calendar's name.</li>
            <li>Scroll down to “Secret address in iCal format” and copy it.</li>
          </ol>
          <label>
            Paste it here
            <input type="password" value={link} autoComplete="off" onChange={(e) => (setLink(e.target.value), setWrong(""))} />
          </label>
          {wrong ? <p role="alert">{wrong.charAt(0).toUpperCase() + wrong.slice(1)}{/[.!?/]$/.test(wrong) ? "" : "."}</p> : null}
          <button type="submit" className="g-primary" disabled={busy || !link.trim()}>
            {busy ? "One moment…" : "Connect"}
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** This computer on their Loki account: looked up when the page opens, and changed right here. */
export function LokiHere({ loki, onTrouble, onAsk }: { loki: LokiView | null; onTrouble: Ctx["onTrouble"]; onAsk: Ctx["onAsk"] }) {
  const [sure, setSure] = useState(false);
  const go = (act: string) => (setSure(false), api<LokiView & { missing?: boolean }>("/api/loki", { act }).then((v) => void (v.missing && onAsk("Connect this computer to my Loki", { area: "virgil" }))).catch((e) => onTrouble(e.message)));
  const on = Boolean(loki?.key && loki.known !== false);
  return (
    <section className="g-place g-facts" aria-label="This computer on Loki">
      <header>
        <h2>This computer on Loki</h2>
      </header>
      <p className="g-quiet">On your Loki account, this computer can do work you send it from anywhere. It works as you while you are logged in here, and reaches what you let coding helpers reach (Privacy).</p>
      <div className="g-fact">
        <span className="g-name">{!loki ? "Looking…" : loki.code ? "Waiting for your yes" : on ? "Connected" : "Not connected"}</span>
        <span>{sure ? "Work that Loki is doing here now stops." : loki?.said}</span>
        {loki?.code ? (
          <button type="button" className="g-ghost small" onClick={() => void go("stop")}>Stop</button>
        ) : on ? (
          <button type="button" className="g-ghost small" onClick={() => (sure ? void go("disconnect") : setSure(true))}>{sure ? "Yes, disconnect" : "Disconnect"}</button>
        ) : (
          <button type="button" className="g-ghost small" disabled={!loki} onClick={() => void go("connect")}>Connect</button>
        )}
      </div>
      {loki?.code ? <p className="g-code">{loki.code}</p> : null}
    </section>
  );
}

/** What leaves this computer, one line each; the same list as the network ledger's, in plain words. */
export function Privacy({ models, speech, account, mail, calendars, onPage }: { account: AccountView | null; mail: MailView | null; calendars: CalendarsView | null; models: Models | null; speech: SpeechView | null; onPage: Ctx["onPage"] }) {
  const mind = models?.name ?? "none";
  const says =
    mind === "none" ? "Nowhere: no AI model is chosen."
    : mind === "local" ? "It stays on this computer."
    // The system's own local model has a stand-in when an online one was set up too.
    : mind === "ollama" ? (models!.given.some((g) => g.kind !== "ollama") ? "It stays on this computer, unless its model fails: then to the online one it was set up with." : "It stays on this computer.")
    : models?.own ? `To ${models.vendors.find((v) => v.id === models.own!.vendor)?.label ?? models.own.vendor}, with your key.`
    : mind === "chatgpt" ? "To OpenAI, on your ChatGPT plan."
    : mind.startsWith("claude") ? "To Anthropic, through your Claude."
    : "To the online model this computer was set up with.";
  const hears = !speech?.now ? "Nowhere: nothing to hear with is chosen." : speech.now === "online" ? "To the company you chose for speech." : speech.now === "given" ? "Where this computer's setup says." : mind === "none" || mind === "local" || mind === "ollama" ? "It stays on this computer." : "The recording stays on this computer; the words go where what you write goes.";
  return (
    <section className="g-place g-facts" aria-label="What leaves this computer">
      <header>
        <h2>What leaves this computer</h2>
      </header>
      <div className="g-fact">
        <span className="g-name">What you write to Virgil</span>
        <span>{says}</span>
        <button type="button" className="g-ghost small" onClick={() => onPage("models")}>
          Change
        </button>
      </div>
      <div className="g-fact">
        <span className="g-name">What you say aloud</span>
        <span>{hears}</span>
        <button type="button" className="g-ghost small" onClick={() => onPage("speech")}>
          Change
        </button>
      </div>
      <div className="g-fact">
        <span className="g-name">What he knows about you</span>
        <span>{mind === "none" || mind === "local" ? "It stays on this computer." : "It goes along with what you write, except the lines you marked “Only on this computer”."}</span>
        <button type="button" className="g-ghost small" onClick={() => onPage("memory")}>
          See it
        </button>
      </div>
      <Fact name="The microphone" say="Open only while his star stands on the screen: as long as you hold the key, or in a conversation until you end it or nobody speaks for half a minute. While it is open he hears everyone in the room." fix={null} />
      <Fact name="Weather" say="The place, rounded to about ten kilometres, goes to Open-Meteo: while the wallpaper shows, and when you open the clock. The switch below stops both." fix={null} />
      <Fact name="News" say="The clock reads the feeds you added to it, when you open it. There are none to begin with." fix={null} />
      <Fact name="Looking things up" say={mind === "none" || mind === "local" || mind === "ollama" ? "Not with the model you chose: it does not search the web." : "When Virgil searches for you, his search words go to the company that thinks for him, or to Wikipedia and the GDELT news archive. This computer opens the pages he reads, without any sign-in of yours."} fix={null} />
      <Fact name="Your OrangeCat account" say={account?.signedIn ? "Virgil asks OrangeCat and Loki when you want something from there. What he reads there goes on to the model that answers you. The sign-in is in this computer's keyring." : "Not connected."} fix={null} />
      <Fact name="Your mail" say={mail?.connected ? "This computer fetches it straight from your mail company. A mail he reads for you goes on to the model that answers you. The password is in this computer's keyring." : "Not connected."} fix={null} />
      <Fact name="Your calendar" say={calendars?.calendars.length ? "This computer reads it from your calendar company by its private link. What Virgil looks up there goes on to the model that answers you. The link is in this computer's keyring." : "Not connected."} fix={null} />
      <Fact name="Music" say="Klangy fetches a recording from tlonix.com the first time it plays. Your own files play from your disk. For an artist Virgil opens the music service among your apps, which then sees the name. For other music, or with no such service, he looks up the word at radio-browser.info, and the station plays from its own address." fix={null} />
      <Fact name="Printers" say="Looked for on your own network, and only once you allowed it." fix={null} />
      <Fact name="Models you fetch" say="They come once, from ollama.com; those that hear you from GitHub, Hugging Face and NixOS. What you ask them stays here." fix={null} />
      <Fact name="Updates" say="This computer asks GitHub and NixOS for new versions. Nothing about you goes with it." fix={null} />
      <Fact name="Reports about you" say="Tlonix sends none." fix={null} />
      <p className="g-quiet">As with any connection, whoever is asked sees the internet address it comes from. Apps and websites you use have their own rules.</p>
    </section>
  );
}
