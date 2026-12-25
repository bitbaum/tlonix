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
        <span>{now.playing ? (now.file ? [now.by, "From your music"] : ["Live radio", now.query, now.country]).filter(Boolean).join(" · ") : "Stopped"}</span>
      </p>
      <div className="g-actions">
        <button type="button" className="g-primary" disabled={busy} onClick={() => act(now.playing ? "stop" : "resume")}>
          {now.playing ? "Stop" : "Play"}
        </button>
        <button type="button" className="g-ghost" disabled={busy} onClick={() => act("next")}>
          {(now.playing ? now : now.last!).file ? "Next" : "Another station"}
        </button>
        <button type="button" className="g-ghost" onClick={onRoom}>
          Klangy
        </button>
      </div>
    </div>
  );
}
