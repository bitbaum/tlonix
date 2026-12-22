// Apps, as shelves: what most people look for first, then the rest by what
// it is for. One tap proposes the install; nothing is installed before the
// person says "Do it" (the proposal below the shelves).
import { useEffect, useState } from "react";
import { api } from "./api";
import type { App, Shelf } from "./types";

export function AppRow({ app, onGet }: { app: App; onGet: (attr: string) => void }) {
  return (
    <div className="g-app">
      <div>
        <b>{app.name}</b>
        <span>{app.summary}</span>
      </div>
      {app.installed ? (
        <em>Installed</em>
      ) : (
        <button type="button" className="g-ghost small" aria-label={`Get ${app.name}`} onClick={() => onGet(app.attr)}>
          Get
        </button>
      )}
    </div>
  );
}

export function Apps({ onGet }: { onGet: (attr: string) => void }) {
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [open, setOpen] = useState("everyday");
  useEffect(() => {
    api<{ shelves: Shelf[] }>("/api/apps")
      .then((r) => setShelves(r.shelves))
      .catch(() => {});
  }, []);
  const shelf = shelves.find((s) => s.id === open) || shelves[0];
  if (!shelf) return null;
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
          <AppRow key={a.attr} app={a} onGet={onGet} />
        ))}
      </div>
      <p className="g-quiet">Something else? Say its name, or what you need it for.</p>
    </div>
  );
}
