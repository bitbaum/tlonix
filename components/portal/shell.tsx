import type { ReactNode } from "react";
import { SiteFrame } from "@/components/site-frame";

export type ShellTab = "account" | "ai" | "computers" | "machine" | "saved" | "security";

/**
 * A person's settings, laid out like the settings people know from the chat
 * they use every day: the sections in a list beside the one that is open, and
 * on a phone the list first and one section at a time, with a way back.
 *
 * AI and "Set up a computer" need no account, so they are open to everybody;
 * the others are left out until somebody is signed in, and the sign-in where
 * the portal is switched off.
 */
const ICON: Record<ShellTab | "enter", string> = {
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8a7.5 7.5 0 0 1 15 0",
  ai: "M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L10 9Z",
  computers: "M4 5.5h16v10H4zM2.5 19h19M9.5 19l.5-3.5m4 3.5-.5-3.5",
  machine:
    "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  saved: "M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9Z",
  security: "M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M5.5 10.5h13v9h-13zM12 14.5v1.5",
  enter: "M13.5 4.5h5v15h-5M4 12h10m-3.5-3.5L14 12l-3.5 3.5",
};

const LABEL: Record<ShellTab, { label: string; href: string }> = {
  account: { label: "Account", href: "/me" },
  ai: { label: "AI", href: "/ai" },
  computers: { label: "Your computers", href: "/me/computers" },
  machine: { label: "Set up a computer", href: "/machine" },
  saved: { label: "Saved", href: "/me/saved" },
  security: { label: "Security", href: "/me/security" },
};
const MINE: ShellTab[] = ["account", "ai", "computers", "machine", "saved", "security"];
const EVERYBODYS: ShellTab[] = ["ai", "machine"];

function Icon({ name }: { name: keyof typeof ICON }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={ICON[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AccountShell({
  current,
  signedIn,
  portal,
  title,
  lede,
  children,
}: {
  current: ShellTab;
  signedIn: boolean;
  portal: boolean;
  title: string;
  lede?: ReactNode;
  children: ReactNode;
}) {
  const mine = portal && signedIn;
  return (
    <SiteFrame>
      {/* data-list: what a phone does with the list. "first" on the first page of the settings,
          "away" behind the way back on the others, "row" for a visitor's two pages. */}
      <div
        className="wrap tx-set"
        data-list={!mine ? "row" : current === "account" ? "first" : "away"}
      >
        <nav className="tx-set-nav" aria-label="Settings">
          <p className="tx-set-title">Settings</p>
          {(mine ? MINE : EVERYBODYS).map((id) => (
            <a
              key={id}
              href={LABEL[id].href}
              className="tx-set-link"
              aria-current={id === current ? "page" : undefined}
            >
              <Icon name={id} />
              <span>{LABEL[id].label}</span>
            </a>
          ))}
          {portal && !signedIn ? (
            <a
              className="tx-set-link"
              href={`/sign-in?next=${encodeURIComponent(LABEL[current].href)}`}
            >
              <Icon name="enter" />
              <span>Sign in</span>
            </a>
          ) : null}
        </nav>
        <div className="tx-set-main">
          {mine && current !== "account" ? (
            <a className="tx-set-back" href="/me">
              <span aria-hidden="true">‹</span> Settings
            </a>
          ) : null}
          <h1 className="tx-app-title" id="page-title">
            {title}
          </h1>
          {lede ? <p className="tx-set-lede">{lede}</p> : null}
          {children}
        </div>
      </div>
    </SiteFrame>
  );
}

/** One group of things on a screen: a small title over a card. */
export function Group({
  title,
  id,
  children,
}: {
  title?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section className="tx-group" id={id} aria-label={title}>
      {title ? <h2 className="tx-group-title">{title}</h2> : null}
      <div className="tx-card">{children}</div>
    </section>
  );
}

/** A thing with its state in words, and what can be done about it beside it. */
export function Setting({
  name,
  what,
  children,
}: {
  name: string;
  what: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="tx-setting">
      <div>
        <p className="tx-option-name">{name}</p>
        <p className="tx-option-what">{what}</p>
      </div>
      {children ? <div className="tx-setting-do">{children}</div> : null}
    </div>
  );
}
