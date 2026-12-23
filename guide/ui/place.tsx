// The place a setting lives: it and its neighbours, live, beside the
// conversation. Whoever asked Virgil for one change sees what was moved, can
// move it by hand, and finds the rest of what is there.

import { useEffect } from "react";
import { api } from "./api";
import { Control, type Change } from "./controls";
import type { Option, Place, Setting, Value } from "./types";

export function PlaceView({
  place,
  focus,
  settings,
  values,
  options,
  onChange,
  onPropose,
  onRefresh,
  onClose,
  onTrouble,
}: {
  place: Place;
  /** The setting this is about. */
  focus: string;
  settings: Setting[];
  values: Record<string, Value>;
  options: Record<string, Option[]>;
  onChange: Change;
  onPropose: (kind: string, value: string) => void;
  onRefresh: () => void;
  onClose: () => void;
  onTrouble: (message: string) => void;
}) {
  // Back from System Settings: what was changed there shows here.
  useEffect(() => {
    window.addEventListener("focus", onRefresh);
    return () => window.removeEventListener("focus", onRefresh);
  }, [onRefresh]);
  // What this computer does not have is not worth a line, unless it was asked for.
  const here = settings.filter((s) => s.id === focus || !values[s.id]?.error);
  const screen = place.screens?.[focus] ?? place.screen;
  return (
    <section className="g-place" aria-label={place.name}>
      <header>
        <h2>{place.name}</h2>
        {screen ? (
          <button type="button" className="g-ghost small" onClick={() => api("/api/open-screen", { id: focus }).catch((e) => onTrouble((e as Error).message))}>
            Open in System Settings
          </button>
        ) : null}
        <button type="button" className="g-link" onClick={onClose}>
          Close
        </button>
      </header>
      {here.map((s) => (
        <div key={s.id} className={s.id === focus ? "g-here" : undefined} aria-current={s.id === focus ? "true" : undefined}>
          <Control s={s} v={values[s.id]} options={options[s.id]} onChange={onChange} onPropose={onPropose} suggestion={null} />
        </div>
      ))}
    </section>
  );
}
