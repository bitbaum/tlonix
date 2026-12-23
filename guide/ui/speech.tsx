// How Virgil hears: a model on this computer, each with its size said before
// anything is fetched, or online with a key of the person's own. What does
// not fit this computer is shown with the reason, not hidden.
import { useState } from "react";
import { ModelSheet } from "@bitbaum/chatkit/react";
import { api } from "./api";
import type { SpeechModel, SpeechView } from "./types";

export const size = (n: number) => (n >= 1e10 ? `${Math.round(n / 1e9)} GB` : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);

function line(m: SpeechModel, v: SpeechView) {
  if (v.trouble?.id === m.id) return v.trouble.message;
  if (m.here) return `${m.note} Works without the network.`;
  return m.why ?? `${m.note} Downloads ${size(m.download)}, takes ${size(m.disk)} on the disk.`;
}

/** onStay: a key is entered in the window that stays while the browser is in front (the quick one closes). */
export function Speech({ view, onView, onTrouble, onStay }: { view: SpeechView; onView: (v: SpeechView) => void; onTrouble: (text: string) => void; onStay: () => void }) {
  const [keying, setKeying] = useState(false);
  const key = () => {
    setKeying(true);
    onStay();
  };
  const send = (path: string, body: unknown) =>
    api<SpeechView>(`/api/speech/${path}`, body)
      .then(onView)
      .catch((e) => onTrouble(e.message));
  const vendor = view.vendors.find((x) => x.id === view.vendor);
  const using = <em>In use</em>;
  const use = (id: string, name: string) => (
    <button type="button" className="g-ghost small" aria-label={`Use ${name}`} onClick={() => send("pick", { id })}>
      Use
    </button>
  );

  return (
    <section className="g-speech" aria-label="How Virgil hears you">
      <p className="g-quiet">On this computer, what you say never leaves it. {size(view.free)} are free here.</p>
      {view.metered ? <p className="g-quiet">You are on a phone or a limited connection: a download may cost you.</p> : null}
      {view.models.map((m) => {
        const job = view.job?.id === m.id ? view.job : null;
        return (
          <div className="g-app" key={m.id}>
            <div>
              <b>
                {m.name}
                {view.best === m.id && !m.here ? <i className="g-tag">Best for this computer</i> : null}
              </b>
              {job ? (
                <span role="status">{job.stage === "download" ? `Downloading: ${size(job.done)} of ${size(job.total)}` : "Setting it up…"}</span>
              ) : (
                <span>{line(m, view)}</span>
              )}
              {job ? <progress max={job.total} value={job.stage === "download" ? job.done : undefined} aria-label={m.name} /> : null}
              <small className="g-app-who">{m.maker}</small>
            </div>
            <div className="g-app-do">
              {job ? (
                job.stage === "download" ? (
                  <button type="button" className="g-ghost small" onClick={() => send("stop", {})}>
                    Stop
                  </button>
                ) : null
              ) : m.here ? (
                <>
                  <button type="button" className="g-link" aria-label={`Remove ${m.name}`} onClick={() => send("remove", { id: m.id })}>
                    Remove
                  </button>
                  {view.now === m.id ? using : use(m.id, m.name)}
                </>
              ) : (
                <button type="button" className="g-ghost small" disabled={Boolean(m.why || view.job)} aria-label={`Get ${m.name}`} onClick={() => send("get", { id: m.id })}>
                  Get
                </button>
              )}
            </div>
          </div>
        );
      })}
      {view.given ? (
        <div className="g-app">
          <div>
            <b>What this computer was set up with</b>
            <span>Several seconds a sentence. Works without the network.</span>
          </div>
          <div className="g-app-do">{view.now === "given" ? using : view.models.some((m) => m.here) || view.vendor ? use("", "what this computer was set up with") : null}</div>
        </div>
      ) : null}
      <div className="g-app">
        <div>
          <b>
            Online, with your own key
            {view.best === "online" && view.now !== "online" ? <i className="g-tag">Best for this computer</i> : null}
          </b>
          <span>Takes no space. What you say is sent to {vendor ? vendor.label : view.vendors.map((x) => x.label).join(" or ")}, and it costs what they charge.</span>
        </div>
        <div className="g-app-do">
          {vendor ? (
            <button type="button" className="g-link" onClick={key}>
              Key
            </button>
          ) : null}
          {view.now === "online" ? (
            using
          ) : vendor ? (
            use("online", "online speech")
          ) : (
            <button type="button" className="g-ghost small" onClick={key}>
              Add a key
            </button>
          )}
        </div>
      </div>
      <ModelSheet
        idPrefix="hear"
        open={keying}
        onClose={() => setKeying(false)}
        vendors={view.vendors}
        current={vendor ? { vendor: vendor.id, key: "", model: "" } : null}
        check={(v, key) => api("/api/speech/check", { vendor: v, key })}
        onSave={(own) => {
          setKeying(false);
          send("own", { vendor: own.vendor, key: own.key });
        }}
        onClear={() => send("forget", {})}
        labels={LABELS}
      />
    </section>
  );
}

const LABELS = {
  title: "Speech, online",
  lead: "Virgil hears you through a company you choose, with a key of your own.",
  safetyTitle: "Where the key goes",
  safetyBody: "Into the keyring of this computer. It is sent only to the company you choose, together with the recording of what you say to Virgil.",
};
