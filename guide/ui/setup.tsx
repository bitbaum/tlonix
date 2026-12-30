// What suits this computer: one card, one yes. Each line says what it does,
// why here and what it costs; what is ticked is done, the rest is not.
import { useEffect, useState } from "react";
import { api } from "./api";

type Item = { id: string; name: string; why: string; on: boolean; open?: "speech" };
type View = { machine: string; metered: boolean; items: Item[] };

export function Setup({ onDone, onSpeech, onTrouble }: { onDone: (r: { speech: boolean; models: boolean; system: boolean }) => void; onSpeech: () => void; onTrouble: (text: string) => void }) {
  const [view, setView] = useState<View | null>(null);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<View>("/api/setup")
      .then((v) => {
        setView(v);
        setOff(Object.fromEntries(v.items.map((i) => [i.id, !i.on])));
      })
      .catch((e) => onTrouble(e.message));
  }, [onTrouble]);
  if (!view) return <p className="g-quiet">Looking at this computer…</p>;
  const ids = view.items.filter((i) => !i.open && !off[i.id]).map((i) => i.id);
  const some = view.items.some((i) => !i.open);
  return (
    <section className="g-group g-setup" aria-label="What suits this computer">
      <h2>What suits this computer</h2>
      <p className="g-quiet">{view.machine} Looked up here; it stays here.</p>
      {view.metered ? <p className="g-quiet">You are on a phone or a limited connection: a download may cost you.</p> : null}
      {view.items.map((i) =>
        i.open ? (
          <div className="g-fit" key={i.id}>
            <span>
              <b>{i.name}</b>
              <span>{i.why}</span>
            </span>
            <button type="button" className="g-ghost small" onClick={onSpeech}>
              Show me
            </button>
          </div>
        ) : (
          <label className="g-fit" key={i.id}>
            <input type="checkbox" checked={!off[i.id]} onChange={(e) => setOff((o) => ({ ...o, [i.id]: !e.target.checked }))} />
            <span>
              <b>{i.name}</b>
              <span>{i.why}</span>
            </span>
          </label>
        ),
      )}
      {view.items.length ? null : <p>It is set up as it should be. If that changes, I will say so.</p>}
      {some ? (
        <div className="g-actions">
          <button
            type="button"
            className="g-primary"
            disabled={!ids.length || busy}
            onClick={() => {
              setBusy(true);
              api<{ speech: boolean; models: boolean; system: boolean }>("/api/setup", { ids })
                .then(onDone)
                .catch((e) => {
                  setBusy(false);
                  onTrouble(e.message);
                });
            }}
          >
            Do it
          </button>
          <span className="g-quiet">Changes to the system are built first and ask for your password. All of it can be undone.</span>
        </div>
      ) : null}
    </section>
  );
}
