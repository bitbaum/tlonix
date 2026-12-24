import type { ReactNode } from "react";
import { SITE } from "@/lib/site";

export type ShellTab = "you" | "machine" | "models" | "account";

/**
 * The frame around a person's own screens: You, Machine, Models, Account.
 * On a computer it is the site's bar with the four as tabs under it; on a
 * phone the four sit at the bottom, where a thumb is, as in an app. Each is a
 * screen of its own and none is a section to scroll to.
 *
 * Machine and Models need no account, so they are open to everybody; You and
 * Account lead to the sign-in when nobody is signed in, and are left out
 * where the portal is switched off.
 */
const ICON: Record<ShellTab, string> = {
  you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8a7.5 7.5 0 0 1 15 0",
  machine: "M4 5.5h16v10H4zM2.5 19h19M9.5 19l.5-3.5m4 3.5-.5-3.5",
  models: "M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L10 9Z",
  account: "M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M5.5 10.5h13v9h-13zM12 14.5v1.5",
};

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
  const tabs: Array<{ id: ShellTab; label: string; href: string }> = [
    ...(portal
      ? [{ id: "you" as const, label: "You", href: signedIn ? "/me" : "/sign-in?next=%2Fme" }]
      : []),
    { id: "machine", label: "Machine", href: "/machine" },
    { id: "models", label: "Models", href: "/ai" },
    ...(portal && signedIn
      ? [{ id: "account" as const, label: "Account", href: "/me/account" }]
      : []),
  ];
  return (
    <div className="tx-app">
      <header className="tx-app-bar">
        <a className="tx-app-mark" href="/">
          {SITE.name}
        </a>
        <nav className="tx-app-site" aria-label="The site">
          <a href="/install.html">Install</a>
          <a href="/guide.html">{SITE.guide}</a>
          <a href="/worlds.html">Worlds</a>
          <a href="/library.html">Library</a>
          <a href="/manual.html">Manual</a>
        </nav>
        {portal && !signedIn ? (
          <a className="tx-app-signin" href="/sign-in?next=%2Fme">
            Sign in
          </a>
        ) : null}
      </header>
      <nav className="tx-app-tabs" aria-label="Your screens">
        {tabs.map((tab) => (
          <a
            key={tab.id}
            href={tab.href}
            className="tx-app-tab"
            aria-current={tab.id === current ? "page" : undefined}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
              <path
                d={ICON[tab.id]}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{tab.label}</span>
          </a>
        ))}
      </nav>
      <main className="tx-app-main">
        <h1 className="tx-app-title">{title}</h1>
        {lede ? <p className="tx-app-lede">{lede}</p> : null}
        {children}
      </main>
    </div>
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
