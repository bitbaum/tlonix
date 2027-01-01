// The side bar of Virgil's app window, laid out as ChatGPT's: a new chat, the
// a few places, search, the chats before this one, and at the foot a row that
// opens the rest (settings, models, changes, help). The list is chatkit's
// (ChatHistory); the places stand in its slot, above the chats.
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

export type Page = "settings" | "worlds" | "apps" | "models" | "recent" | "help";

const PAGES: { id: Page; name: string; icon: string }[] = [
  { id: "settings", name: "Settings", icon: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5" },
  { id: "worlds", name: "Worlds", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.6 2.5 3.8 5.5 3.8 9s-1.2 6.500-3.8 9c-2.600-2.500-3.800-5.500-3.800-9S9.400 5.500 12 3Z" },
  { id: "apps", name: "Apps", icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" },
  { id: "models", name: "Models", icon: "M12 3l2.100 6.900L21 12l-6.900 2.100L12 21l-2.100-6.900L3 12l6.900-2.100Z" },
  { id: "recent", name: "Changes", icon: "M4 12a8 8 0 1 0 2.600-5.900L4 8.500M4 4v4.500h4.500M12 8v4.300l3 1.700" },
  { id: "help", name: "Help", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.600 9.400a2.500 2.500 0 1 1 3.500 2.700c-.8.400-1.100.9-1.100 1.700M12 16.600v.1" },
];

export function Icon({ d }: { d: string }) {
  return (
    <svg className="g-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Folds the side bar away, and brings it back. */
export function RailButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const what = open ? "Close the side bar" : "Open the side bar";
  return (
    <button type="button" className="g-icon-button" title={what} aria-label={what} aria-expanded={open} onClick={onClick}>
      <Icon d="M4 5h16v14H4zM9.500 5v14" />
    </button>
  );
}

/** A button and what it opens. Esc, a press beside it or a choice closes it; the arrows go through it. */
export function Menu({ className, label, button, children }: { className: string; label: string; button: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const items = () => [...(root.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])];
  const close = () => {
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  };
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const beside = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", beside);
    return () => document.removeEventListener("pointerdown", beside);
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // the window itself stays
      return close();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };
  return (
    <div className={`g-menu ${className}`} ref={root} onKeyDown={onKeyDown}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open ? (
        <div role="menu" aria-label={label}>
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

const UNDER_ME: Page[] = ["settings", "models", "recent", "help"];

export function Pages({ now, without, onPick }: { now: string | null; without: Page[]; onPick: (p: Page) => void }) {
  return (
    <nav className="g-pages" aria-label="Pages">
      <a href="https://loki.orangecat.ch/compute" target="_blank" rel="noopener noreferrer" title="Open your computers in Loki">
        <Icon d="M3 4h18v12H3zM12 16v4M7 20h10" />Compute <small>Loki ↗</small>
      </a>
      {PAGES.filter((p) => (!UNDER_ME.includes(p.id) || p.id === "settings" || p.id === "models") && !without.includes(p.id)).map((p) => (
        <button key={p.id} type="button" aria-current={now === p.id ? "page" : undefined} onClick={() => onPick(p.id)}>
          <Icon d={p.icon} />
          {p.name}
        </button>
      ))}
    </nav>
  );
}

/** The row at the foot: who is here, and behind it what is not needed every day. */
export function Me({ name, line, onPick }: { name: string; line: string; onPick: (p: Page) => void }) {
  return (
    <Menu
      className="g-me"
      label="Settings and more"
      button={
        <>
          <i aria-hidden="true">{(name || "V").slice(0, 1).toUpperCase()}</i>
          <span>
            {name || "This computer"}
            <small>{line}</small>
          </span>
        </>
      }
    >
      {(close) =>
        PAGES.filter((p) => UNDER_ME.includes(p.id)).map((p) => (
          <button key={p.id} type="button" role="menuitem" onClick={() => (close(), onPick(p.id))}>
            <Icon d={p.icon} />
            <span>{p.name}</span>
          </button>
        ))
      }
    </Menu>
  );
}

export function Rail({ me, onFold, children }: { me: ReactNode; onFold: () => void; children: ReactNode }) {
  return (
    <aside className="g-rail" aria-label="Chats and pages">
      <header>
        <span className="g-title">Virgil</span>
        <RailButton open onClick={onFold} />
      </header>
      {children}
      {me}
    </aside>
  );
}
