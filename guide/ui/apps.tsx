// Apps, as shelves: what most people look for first, then the rest by what
// it is for. Each app says who makes it, whether its code is open, where its
// own page is, and the one thing worth knowing before choosing it; a name
// with several answers (WhatsApp) shows them side by side. "Ask" takes the
// question to Virgil before anything is chosen. An app from nixpkgs is
// proposed and built, and nothing is installed before the person says "Do
// it"; a web app is one menu entry, added or removed at the tap.
import { useEffect, useState } from "react";
import { DictationField } from "@bitbaum/chatkit/react";
import { api, transcribe } from "./api";
import type { App, Shelf } from "./types";

export type AppActions = {
  /** Propose installing a nixpkgs app (built, then approved). */
  onGet: (attr: string) => void;
  /** Propose removing one that was installed through Virgil (built, then approved). */
  onRemove: (attr: string) => void;
  /** Add or remove a web app's menu entry. */
  onWeb: (id: string, remove: boolean) => Promise<void>;
  /** Ask Virgil about it, and what else there is, in the chat. */
  onAsk: (app: App) => void;
};

const host = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function AppRow({ app, onGet, onRemove, onWeb, onAsk }: { app: App } & AppActions) {
  const [busy, setBusy] = useState(false);
  const web = Boolean(app.web);
  const web1 = async (remove: boolean) => {
    setBusy(true);
    await onWeb(app.id!, remove).finally(() => setBusy(false));
  };
  return (
    <div className="g-app">
      <div>
        <b>
          {app.name}
          {app.installed ? <i className="g-tag">Installed</i> : null}
          {web ? <i className="g-tag">Web app</i> : null}
          {app.notMadeBy ? <i className="g-tag warn">Not made by {app.notMadeBy}</i> : null}
        </b>
        <span>{app.summary}</span>
        {app.maker || app.tradeoff ? <details>
          <summary>About {app.name}</summary>
        {app.maker ? (
          <small className="g-app-who">
            By {app.maker} · {app.openSource ? "open source" : "closed source"}
            {app.home ? (
              <>
                {" · "}
                <a href={app.home} target="_blank" rel="noreferrer noopener">
                  {host(app.home)}
                </a>
              </>
            ) : null}
          </small>
        ) : null}
        {app.tradeoff ? <small className="g-app-why">{app.tradeoff}</small> : null}
        </details> : null}
      </div>
      <div className="g-app-do">
        <button type="button" className="g-say" aria-label={`Ask Virgil about ${app.name}`} onClick={() => onAsk(app)}>
          Ask
        </button>
        {app.installed ? (
          web ? (
            <button type="button" className="g-ghost small" disabled={busy} aria-label={`Remove ${app.name}`} onClick={() => web1(true)}>
              Remove
            </button>
          ) : (
            <button type="button" className="g-ghost small" aria-label={`Remove ${app.name}`} onClick={() => onRemove(app.attr!)}>
              Remove
            </button>
          )
        ) : web ? (
          <button type="button" className="g-ghost small" disabled={busy} aria-label={`Add ${app.name}`} onClick={() => web1(false)}>
            Add
          </button>
        ) : (
          <button type="button" className="g-ghost small" aria-label={`Get ${app.name}`} onClick={() => onGet(app.attr!)}>
            Get
          </button>
        )}
      </div>
    </div>
  );
}

export function Apps(actions: AppActions) {
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState("best");
  const [status, setStatus] = useState("loading");
  const load = async () => {
    try {
      const result = await api<{ shelves: Shelf[] }>("/api/apps");
      setShelves(result.shelves);
      setStatus(result.shelves.length ? "ready" : "error");
    } catch {
      setStatus("error");
    }
  };
  useEffect(() => { void load(); }, []);
  if (status === "error") return <p role="alert">Couldn’t load the app store. <button className="g-link" onClick={() => void load()}>Try again</button></p>;
  if (status === "loading") return <p role="status">Loading apps…</p>;
  const q = query.trim().toLowerCase();
  const terms = q.split(/\s+/);
  const matches = shelves.flatMap((s) => s.apps.flatMap((app) => {
    if (kind === "installed" && !app.installed || kind === "web" && !app.web || kind === "desktop" && app.web || kind === "open" && !app.openSource) return [];
    const name = app.name.toLowerCase();
    const keywords = [name, app.maker, app.summary, s.title, ...(app.keywords || [])].join(" ").toLowerCase();
    if (!terms.every((word) => keywords.includes(word))) return [];
    const rank = !q ? 0 : name === q ? 4 : name.startsWith(q) ? 3 : name.includes(q) ? 2 : 1;
    return [{ app, rank, category: s.id }];
  }));
  const shown = matches.filter((m) => !category || category === m.category)
    .sort((a,b) => sort === "name" ? a.app.name.localeCompare(b.app.name) : b.rank - a.rank);
  const reset = () => { setCategory(""); setKind("all"); setQuery(""); setSort("best"); };
  const onWeb = async (id: string, remove: boolean) => {
    await actions.onWeb(id, remove);
    await load();
  };
  return (
    <section className="g-apps" aria-label="App store">
      <h2>App store</h2>
      <DictationField multiline={false} voice={{ transcribe }} ariaLabel="Search apps" placeholder="Search apps, makers or tasks" value={query}
        onValueChange={(value) => { setQuery(value); setCategory(""); }} />
      <div className="g-store-tools">
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {shelves.map((s) => <option key={s.id} value={s.id}>{s.title} ({matches.filter((m) => m.category === s.id).length})</option>)}
        </select>
        <select aria-label="App type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">All apps</option><option value="installed">Installed</option><option value="desktop">Desktop</option><option value="web">Web apps</option><option value="open">Open source</option>
        </select>
        <select aria-label="Sort apps" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="best">{q ? "Best match" : "By category"}</option><option value="name">A–Z</option>
        </select>
      </div>
      <div className="g-store-count"><span role="status">{shown.length ? shown.length + (shown.length === 1 ? " app" : " apps") : "No apps match these filters."}</span>
        {query || category || kind !== "all" || sort !== "best" ? <button className="g-link" onClick={reset}>Reset</button> : null}
      </div>
      {shown.map(({app:a,category:id},i) => <div key={a.attr || a.id}>
        {!q && !category && sort === "best" && shown[i-1]?.category !== id ? <h3>{shelves.find((s) => s.id === id)?.title}</h3> : null}
        <AppRow app={a} {...actions} onWeb={onWeb} />
      </div>)}
    </section>
  );
}
