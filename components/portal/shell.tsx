import type { ReactNode } from "react";
import { Band, SiteFrame } from "@/components/site-frame";

export type ShellTab = "you" | "machine" | "models" | "account";

/**
 * A person's own screens: You, Machine, Models, Account. They are pages of
 * the site (components/site-frame.tsx) with the four as tabs under the title,
 * the same on a phone and on a computer.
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
    <SiteFrame>
      <Band title={title} lede={lede}>
        <nav className="tx-app-tabs" aria-label="Your screens">
          {tabs.map((tab) => (
            <a
              key={tab.id}
              href={tab.href}
              className="tx-app-tab"
              aria-current={tab.id === current ? "page" : undefined}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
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
      </Band>
      <div className="wrap tx-app-main">{children}</div>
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
