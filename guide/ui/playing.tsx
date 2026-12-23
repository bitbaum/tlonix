// What is playing, and what can be done about it.
import { useState } from "react";
import { api } from "./api";
import type { Playing } from "./types";

export function NowPlaying({ now, onTrouble, onRoom }: { now: Playing; onTrouble: (m: string) => void; onRoom: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (action: "stop" | "next" | "resume") => {
    setBusy(true);
    await api("/api/play", { action }).catch((e) => onTrouble(e.message));
    setBusy(false);
  };
  if (!now.playing && !now.last) return null;
  return (
    <div className="g-playing">
      <span className={now.playing ? "g-wave on" : "g-wave"} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <p>
        <b>{now.playing ? now.name : now.last!.name}</b>
        <span>{now.playing ? ["Live radio", now.query, now.country].filter(Boolean).join(" · ") : "Stopped"}</span>
      </p>
      <div className="g-actions">
        <button type="button" className="g-primary" disabled={busy} onClick={() => act(now.playing ? "stop" : "resume")}>
          {now.playing ? "Stop" : "Play"}
        </button>
        <button type="button" className="g-ghost" disabled={busy} onClick={() => act("next")}>
          Another station
        </button>
        <button type="button" className="g-ghost" onClick={onRoom}>
          Listening Room
        </button>
      </div>
    </div>
  );
}
