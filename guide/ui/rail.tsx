// The side bar of Virgil's app window: a new chat, the pages, the chats
// before this one. The list is chatkit's (ChatHistory); the pages stand in
// its slot, between the search and the chats.
import type { ReactNode } from "react";

export type Page = "worlds" | "desktop" | "apps" | "models" | "recent" | "help";

const PAGES: { id: Page; name: string; icon: string }[] = [
  { id: "worlds", name: "Worlds", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c2.6 2.5 3.8 5.5 3.8 9s-1.2 6.500-3.8 9c-2.600-2.500-3.800-5.500-3.800-9S9.400 5.500 12 3Z" },
  { id: "desktop", name: "Desktop", icon: "M4 5h16v11H4zM9 20h6M12 16v4" },
  { id: "apps", name: "Apps", icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" },
  { id: "models", name: "Models", icon: "M12 3l2.100 6.900L21 12l-6.900 2.100L12 21l-2.100-6.900L3 12l6.900-2.100Z" },
  { id: "recent", name: "Changes", icon: "M4 12a8 8 0 1 0 2.600-5.900L4 8.500M4 4v4.500h4.500M12 8v4.300l3 1.700" },
  { id: "help", name: "Help", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.600 9.400a2.500 2.500 0 1 1 3.500 2.700c-.8.400-1.100.9-1.100 1.700M12 16.600v.1" },
];

export const pageName = (id: string | null) => PAGES.find((p) => p.id === id)?.name;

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

export function Pages({ now, without, onPick }: { now: string | null; without: Page[]; onPick: (p: Page) => void }) {
  return (
    <nav className="g-pages" aria-label="Pages">
      {PAGES.filter((p) => !without.includes(p.id)).map((p) => (
        <button key={p.id} type="button" aria-current={now === p.id ? "page" : undefined} onClick={() => onPick(p.id)}>
          <Icon d={p.icon} />
          {p.name}
        </button>
      ))}
    </nav>
  );
}

export function Rail({ mark, onFold, children }: { mark: ReactNode; onFold: () => void; children: ReactNode }) {
  return (
    <aside className="g-rail" aria-label="Chats and pages">
      <header>
        {mark}
        <span className="g-title">Virgil</span>
        <RailButton open onClick={onFold} />
      </header>
      {children}
    </aside>
  );
}
