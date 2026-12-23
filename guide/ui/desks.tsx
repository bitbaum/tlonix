// How the desktop is laid out, chosen by looking: three small drawings of it.
// The layouts themselves are server/desks.mjs.
import type { ReactNode } from "react";

const Windows = ({ left }: { left?: boolean }) => (
  <g>
    <rect className="d-window" x="46" y="22" width="68" height="42" rx="3" />
    {[0, 1, 2].map((i) => (
      <circle key={i} className={i === 0 && left ? "d-lit" : "d-dot"} cx={left ? 51 + i * 4.5 : 109 - i * 4.5} cy="26.5" r="1.3" />
    ))}
  </g>
);
const icons = (from: number, n: number, y: number, size: number, gap: number): ReactNode[] =>
  Array.from({ length: n }, (_, i) => <rect key={i} className={i === 0 ? "d-lit" : "d-icon"} x={from + i * gap} y={y} width={size} height={size} rx={size / 3.5} />);

const DRAWN: Record<string, ReactNode> = {
  tlonix: (
    <>
      <Windows />
      <rect className="d-bar" x="4" y="77" width="152" height="10" rx="3" />
      {icons(8, 6, 79, 6, 8.4)}
      <rect className="d-line" x="126" y="81.2" width="16" height="1.6" rx="0.8" />
      <rect className="d-icon" x="147" y="79" width="5" height="6" rx="1" />
    </>
  ),
  mac: (
    <>
      <rect className="d-bar" x="0" y="0" width="160" height="7" />
      <circle className="d-lit" cx="11" cy="3.5" r="1.7" />
      {[17, 27, 37, 47].map((x) => (
        <rect key={x} className="d-line" x={x} y="2.7" width="7" height="1.6" rx="0.8" />
      ))}
      <rect className="d-line" x="132" y="2.7" width="18" height="1.6" rx="0.8" />
      <Windows left />
      <rect className="d-bar" x="48" y="74" width="64" height="12" rx="4" />
      {icons(52, 6, 76, 8, 9.6)}
    </>
  ),
  windows: (
    <>
      <Windows />
      <rect className="d-bar" x="0" y="80" width="160" height="10" />
      {icons(56, 6, 82, 6, 8.4)}
      <rect className="d-line" x="136" y="82.6" width="16" height="1.5" rx="0.7" />
      <rect className="d-line" x="140" y="85.8" width="12" height="1.5" rx="0.7" />
    </>
  ),
};

const WORDS: Record<string, [string, string]> = {
  tlonix: ["Tlonix", "One bar along the bottom, everything on it."],
  mac: ["Like a Mac", "A bar on top, a dock below, buttons on the left."],
  windows: ["Like Windows", "A taskbar, a start menu, the desktop corner."],
};

export function Desks({ now, onPick, title }: { now: unknown; onPick: (v: string) => void; title: string }) {
  return (
    <div className="g-group">
      <h2>{title}</h2>
      <div className="g-desks">
        {Object.entries(WORDS).map(([id, [name, say]]) => (
          <button key={id} type="button" aria-pressed={now === id} onClick={() => onPick(id)}>
            <svg viewBox="0 0 160 90" aria-hidden="true">
              {DRAWN[id]}
            </svg>
            <b>{name}</b>
            <span>{say}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
