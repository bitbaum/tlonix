import type { ReactNode } from "react";
import { SITE } from "@/lib/site";

/** A page that says one thing and offers one or two ways on. */
export function Notice({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <main className="tx-notice">
      <div className="tx-notice-card">
        <p className="tx-notice-mark">{SITE.name}</p>
        <h1>{title}</h1>
        {children}
        <div className="tx-notice-actions">{actions}</div>
      </div>
    </main>
  );
}

export function HomeLink({ primary = false }: { primary?: boolean }) {
  return (
    // A plain link on purpose: "/" is a file of the static site, not a route
    // of this app, so the router has nothing to prefetch or render for it.
    <a className={primary ? "tx-button tx-button-primary" : "tx-button"} href="/">
      Back to {SITE.name}
    </a>
  );
}
