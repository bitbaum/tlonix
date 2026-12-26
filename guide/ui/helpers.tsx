import { useState } from "react";
import { api } from "./api";
import type { HelpersView } from "./types";

/** What coding helpers may reach: each level with what it means and what stays possible, always together. */
export function CodingHelpers({ view }: { view: HelpersView | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  if (!view || view.missing) return null;
  const levels = view.levels ?? [];
  const shown = levels.find((l) => l.id === (picked ?? view.level));
  const folders = typed ?? (view.folders ?? []).join(", ");
  const names = folders.split(",").map((f) => f.trim()).filter(Boolean);
  const locked = shown?.id === "locked";
  const other = Boolean(shown && shown.id !== view.level);
  const lower = other && levels.indexOf(shown!) < levels.findIndex((l) => l.id === view.level);
  const use = (level: string) => {
    setBusy(true);
    setSaid("");
    api<HelpersView>("/api/helpers", { level, folders: level === "locked" ? names : [] })
      .then((v) => (setPicked(null), setTyped(null), setSaid(v.said)))
      .catch((e) => setSaid(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <section className="g-place g-facts g-helpers" aria-label="Coding helpers">
      <header>
        <h2>Coding helpers</h2>
      </header>
      <p className="g-quiet">How much of this computer they may reach: helpers you start with tlonix code, and work sent from Loki. It does not change what Virgil may do.</p>
      {shown ? (
        <>
          <div className="g-choices" role="radiogroup" aria-label="What coding helpers may reach">
            {levels.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={l.id === shown.id} onClick={() => (setPicked(l.id), setSaid(""))}>
                {l.name}
                {l.id === view.level ? <small>now</small> : null}
              </button>
            ))}
          </div>
          <div className="g-means">
            <div>
              <h3>What it means</h3>
              <ul>{shown.means.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
            <div>
              <h3>Still possible</h3>
              <ul>{shown.stillPossible.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          </div>
          {locked ? (
            <label className="g-folders">
              <span>Folders that work from Loki may use, with commas between. Without one, it does not start.</span>
              <input value={folders} placeholder="Projects" spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
            </label>
          ) : null}
          {other || (locked && typed !== null) ? (
            <button type="button" className="g-ghost small" disabled={busy} onClick={() => use(shown.id)}>
              {!other ? "Keep these folders" : lower ? `Yes, let them reach more: ${shown.name}` : `Use ${shown.name}`}
            </button>
          ) : null}
        </>
      ) : (
        <div className="g-fact">
          <span className="g-name">Not readable</span>
          <span>{view.error}</span>
          <button type="button" className="g-ghost small" disabled={busy} onClick={() => use("protected")}>Use Protected</button>
        </div>
      )}
      {said ? <p className="g-quiet" role="status">{said}</p> : null}
      {[...(view.weak ?? []), ...(view.notes ?? [])].map((w) => <p key={w} className="g-quiet g-weak">On this computer: {w}</p>)}
    </section>
  );
}
