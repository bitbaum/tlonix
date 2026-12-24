// Live controls: each one changes the desktop while it moves. A slider sends
// at most one value per frame-ish (the service collapses a queue to the
// newest value), so dragging feels like dragging the desktop itself.

import { useEffect, useRef, useState } from "react";
import type { Option, Setting, Value } from "./types";

export type Change = (id: string, value: unknown) => void;

function fmt(s: Setting, v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (s.type === "number") {
    const n = Number(v);
    const t = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return s.unit === "×" ? `${t}×` : s.unit === "%" ? `${t}%` : s.unit ? `${t} ${s.unit}` : t;
  }
  if (s.type === "toggle") return v ? "On" : "Off";
  const o = s.options?.find((x) => String(x.value) === String(v));
  return o ? o.label : String(v);
}

function useThrottled(fn: (v: number) => void, ms = 45) {
  const last = useRef(0);
  const timer = useRef<number | null>(null);
  const latest = useRef<number | null>(null);
  return (v: number) => {
    latest.current = v;
    const now = performance.now();
    const wait = ms - (now - last.current);
    if (wait <= 0) {
      last.current = now;
      fn(v);
    } else if (timer.current === null) {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        last.current = performance.now();
        if (latest.current !== null) fn(latest.current);
      }, wait);
    }
  };
}

function Slider({ s, value, onChange }: { s: Setting; value: number; onChange: Change }) {
  const [v, setV] = useState<number>(value);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) setV(value);
  }, [value]);
  const send = useThrottled((n) => onChange(s.id, n));
  const pct = ((v - s.min!) / (s.max! - s.min!)) * 100;
  return (
    <div className="g-slider">
      <input
        type="range"
        min={s.min}
        max={s.max}
        step={s.step}
        value={v}
        aria-label={s.name}
        style={{ ["--fill" as any]: `${s.invert ? 100 - pct : pct}%` }}
        className={s.invert ? "invert" : ""}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => {
          dragging.current = false;
          onChange(s.id, v);
        }}
        onInput={(e) => {
          const n = Number((e.target as HTMLInputElement).value);
          setV(n);
          send(n);
        }}
        onKeyUp={() => onChange(s.id, v)}
      />
      <output>{fmt(s, v)}</output>
    </div>
  );
}

function Toggle({ s, value, onChange }: { s: Setting; value: boolean; onChange: Change }) {
  return (
    <button type="button" role="switch" aria-checked={Boolean(value)} aria-label={s.name} className="g-switch" onClick={() => onChange(s.id, !value)}>
      <span />
    </button>
  );
}

function Choices({ s, value, options, onChange }: { s: Setting; value: unknown; options: Option[]; onChange: Change }) {
  if (!options.length) return <p className="g-quiet">Nothing to choose from right now.</p>;
  const many = options.length > 6;
  return (
    <div className={many ? "g-choices many" : "g-choices"} role="radiogroup" aria-label={s.name}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={String(o.value) === String(value)} onClick={() => onChange(s.id, o.value)} title={o.detail || o.label}>
          {o.label}
          {o.detail ? <small>{o.detail}</small> : null}
        </button>
      ))}
    </div>
  );
}

function Swatches({ s, value, onChange }: { s: Setting; value: string; onChange: Change }) {
  return (
    <div className="g-swatches" role="radiogroup" aria-label={s.name}>
      {(s.options || []).map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={String(value).toUpperCase() === String(o.value).toUpperCase()}
          title={o.label}
          aria-label={o.label}
          className={o.value === "scheme" ? "scheme" : ""}
          style={o.value === "scheme" ? undefined : { ["--sw" as any]: String(o.value) }}
          onClick={() => onChange(s.id, o.value)}
        />
      ))}
    </div>
  );
}

function Layouts({ s, value, onChange }: { s: Setting; value: string[]; onChange: Change }) {
  const [add, setAdd] = useState("");
  const list = Array.isArray(value) ? value : [];
  const re = new RegExp(s.pattern || ".");
  return (
    <div className="g-layouts">
      {list.map((l) => (
        <span key={l} className="g-chip">
          {l}
          {list.length > 1 ? (
            <button type="button" aria-label={`Remove ${l}`} onClick={() => onChange(s.id, list.filter((x) => x !== l))}>
              ×
            </button>
          ) : null}
        </span>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = add.trim().toLowerCase();
          if (re.test(v) && !list.includes(v)) onChange(s.id, [...list, v]);
          setAdd("");
        }}
      >
        <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="add: us, de, ch(fr)…" aria-label="Add a keyboard layout" />
      </form>
    </div>
  );
}

// A system setting with fixed choices (the language, the charge limit): a
// choice proposes the change; nothing happens before the build and password.
function SystemChoices({ s, value, onPropose }: { s: Setting; value: unknown; onPropose: (kind: string, value: string) => void }) {
  const list: Option[] =
    s.type === "number"
      ? Array.from({ length: Math.floor((s.max! - s.min!) / 10) + 1 }, (_, i) => s.max! - i * 10).map((n) => ({ value: n, label: `${n}${s.unit ?? ""}` }))
      : s.options || [];
  return (
    <div className="g-system">
      <div className={`g-choices${list.length > 6 ? " many" : ""}`}>
        {list.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={String(value) === String(o.value)} onClick={() => String(value) !== String(o.value) && onPropose(s.id, String(o.value))}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="g-quiet">Changes the system: built first, then your password approves it.</p>
    </div>
  );
}

function SystemField({ s, value, options, onPropose }: { s: Setting; value: unknown; options: Option[]; onPropose: (kind: string, value: string) => void }) {
  const [text, setText] = useState("");
  const isZone = s.id === "timeZone";
  const hits = isZone && text.length >= 2 ? options.filter((o) => o.label.toLowerCase().includes(text.toLowerCase())).slice(0, 6) : [];
  return (
    <div className="g-system">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = isZone ? hits[0]?.value ?? text : text.trim();
          if (v) onPropose(isZone ? "timezone" : "install", String(v));
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={isZone ? `now ${String(value ?? "")}; type a city` : "a program, e.g. vlc, gimp, inkscape"} aria-label={s.name} />
        <button type="submit" className="g-ghost">
          Propose
        </button>
      </form>
      {hits.length ? (
        <div className="g-choices many">
          {hits.map((o) => (
            <button key={String(o.value)} type="button" onClick={() => onPropose("timezone", String(o.value))}>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
      <p className="g-quiet">Changes the system: built first, then your password approves it.</p>
    </div>
  );
}

export function Control({
  s,
  v,
  options,
  onChange,
  onPropose,
  suggestion,
  onAsk,
}: {
  s: Setting;
  v: Value | undefined;
  options?: Option[];
  onChange: Change;
  onPropose: (kind: string, value: string) => void;
  suggestion?: { value: unknown; label: string } | null;
  /** On a settings page: asks Virgil about this one, right there. */
  onAsk?: () => void;
}) {
  const value = v?.value;
  const inline = s.type === "toggle";
  let body: React.ReactNode = null;
  if (v?.error) body = <p className="g-quiet">Not available here: {v.error}</p>;
  else if (v === undefined) body = <div className="g-shimmer" />;
  else if (s.type === "info") body = <p className="g-info">{String(value ?? "")}</p>;
  else if (s.level === "system" && (s.options || s.type === "number")) body = <SystemChoices s={s} value={value} onPropose={onPropose} />;
  else if (s.level === "system") body = <SystemField s={s} value={value} options={options || []} onPropose={onPropose} />;
  else if (s.type === "number") body = <Slider s={s} value={Number(value ?? s.min)} onChange={onChange} />;
  else if (s.type === "toggle") body = null;
  else if (s.type === "color") body = <Swatches s={s} value={String(value)} onChange={onChange} />;
  else if (s.type === "choice") body = <Choices s={s} value={value} options={s.options || options || []} onChange={onChange} />;
  else if (s.type === "list") body = <Layouts s={s} value={value} onChange={onChange} />;
  return (
    <div className={`g-row${inline ? " inline" : ""}`} data-id={s.id}>
      <div className="g-row-head">
        <span className="g-name">{s.name}</span>
        {onAsk ? (
          <button type="button" className="g-ask" title={`Ask Virgil about ${s.name}`} aria-label={`Ask Virgil about ${s.name}`} onClick={onAsk}>
            ?
          </button>
        ) : null}
        {suggestion ? (
          <button type="button" className="g-suggest" onClick={() => onChange(s.id, suggestion.value)}>
            {suggestion.label}
          </button>
        ) : s.type !== "number" && s.type !== "info" && !inline && s.level === "user" && v?.said ? (
          <span className="g-said">{v.said}</span>
        ) : null}
        {inline && v && !v.error ? <Toggle s={s} value={Boolean(value)} onChange={onChange} /> : null}
      </div>
      {body}
    </div>
  );
}

export { fmt };
