// What he knows about the person: every line of it, in the words they said.
import { useState } from "react";
import { api } from "./api";
import type { MemoryView } from "./types";

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export function MemoryPage({ view, onView, onTrouble }: { view: MemoryView; onView: (v: MemoryView) => void; onTrouble: (text: string | null) => void }) {
  const [gone, setGone] = useState<string | null>(null); // the sentence about what was just forgotten
  const [sure, setSure] = useState(false);
  const send = (path: string, body: unknown) =>
    api<MemoryView & { text?: string }>(path, body)
      .then(({ text, ...v }) => {
        onTrouble(null);
        onView(v);
        setGone(text ?? null);
        setSure(false);
      })
      .catch((e) => onTrouble(e.message));
  const undo = () =>
    api<{ text: string }>("/api/take/undo", {})
      .then((r) => (setGone(null), onTrouble(r.text)))
      .catch((e) => onTrouble(e.message));

  return (
    <section className="g-place g-facts g-memory" aria-label="What he knows about you">
      <p className="g-quiet">Your own words, kept on this computer. Tell him “Remember that I work in centimetres”, and you need not say it again.</p>
      <div className="g-fact">
        <span className="g-name">Remember</span>
        <span>{view.on ? "What you ask him to, and what you say about yourself that will matter another day. He tells you each time." : "Off. He keeps nothing new and uses nothing of what is below."}</span>
        <button type="button" role="switch" aria-checked={view.on} aria-label="Remember" className="g-switch" onClick={() => void send("/api/memory", { on: !view.on })}>
          <span />
        </button>
      </div>
      {gone ? (
        <p className="g-memory-gone" role="status">
          {gone}{" "}
          <button type="button" className="g-ghost small" onClick={() => void undo()}>
            Undo
          </button>
        </p>
      ) : null}
      {view.items.map((i) => (
        <div className="g-memory-line" key={i.id}>
          <blockquote>{i.text}</blockquote>
          <small>
            {day(i.at)}
            {i.here ? " · not told to online models" : ""}
          </small>
          <span>
            <button type="button" className="g-ghost small" aria-pressed={i.here} onClick={() => void send("/api/memory/here", { id: i.id, here: !i.here })}>
              Only on this computer
            </button>
            <button type="button" className="g-ghost small" aria-label={`Forget: ${i.text}`} onClick={() => void send("/api/memory/forget", { id: i.id })}>
              Forget
            </button>
          </span>
        </div>
      ))}
      {!view.items.length && !gone ? <p className="g-memory-none">Nothing yet.</p> : null}
      {view.items.length > 1 ? (
        sure ? (
          <p>
            Forget all {view.items.length}?{" "}
            <button type="button" className="g-ghost small" onClick={() => void send("/api/memory/forget", {})}>
              Yes, forget them
            </button>{" "}
            <button type="button" className="g-ghost small" onClick={() => setSure(false)}>
              No
            </button>
          </p>
        ) : (
          <p>
            <button type="button" className="g-ghost small" onClick={() => setSure(true)}>
              Forget everything
            </button>
          </p>
        )
      ) : null}
      <p className="g-quiet">A line goes along with your questions to the model that answers you, unless you marked it “Only on this computer”. The chat in which you said it keeps your words until you delete that chat.</p>
    </section>
  );
}
