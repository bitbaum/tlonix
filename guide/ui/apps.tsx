// Apps, as shelves: what most people look for first, then the rest by what
// it is for. Each app says who makes it, whether its code is open, where its
// own page is, and the one thing worth knowing before choosing it; a name
// with several answers (WhatsApp) shows them side by side. "Ask" takes the
// question to Virgil before anything is chosen. An app from nixpkgs is
// proposed and built, and nothing is installed before the person says "Do
// it"; a web app is one menu entry, added or removed at the tap.
import { useEffect, useState } from "react";
import { api } from "./api";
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
          {web ? <i className="g-tag">Web app</i> : null}
          {app.notMadeBy ? <i className="g-tag warn">Not made by {app.notMadeBy}</i> : null}
        </b>
        <span>{app.summary}</span>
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
  const [open, setOpen] = useState("everyday");
  const load = () =>
    api<{ shelves: Shelf[] }>("/api/apps")
      .then((r) => setShelves(r.shelves))
      .catch(() => {});
  useEffect(() => {
    load();
  }, []);
  const shelf = shelves.find((s) => s.id === open) || shelves[0];
  if (!shelf) return null;
  const onWeb = async (id: string, remove: boolean) => {
    await actions.onWeb(id, remove);
    await load();
  };
  return (
    <div className="g-apps">
      <nav aria-label="Kinds of apps">
        {shelves.map((s) => (
          <button key={s.id} type="button" className="g-say" aria-pressed={s.id === shelf.id} onClick={() => setOpen(s.id)}>
            {s.title}
          </button>
        ))}
      </nav>
      <div>
        {shelf.apps.map((a) => (
          <AppRow key={a.attr || a.id} app={a} {...actions} onWeb={onWeb} />
        ))}
      </div>
      <p className="g-quiet">Something else? Say its name, or what you need it for.</p>
    </div>
  );
}
