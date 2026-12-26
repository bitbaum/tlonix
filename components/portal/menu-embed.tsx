"use client";

import { AccountControl, type AccountUser } from "@bitbaum/accountkit";
import { useEffect, useRef } from "react";
import { authClient } from "@/lib/auth-client";

/**
 * The header's account control, made to sit in a frame on the site's pages
 * (client/account-loader.js puts it there): accountkit's AccountControl,
 * "Sign in" or the person's menu, unchanged. This component only speaks to
 * the page around it:
 *
 *   to the page    ready · size {width, height} while closed · open {open}
 *                  navigate {href} · signed-out
 *   from the page  theme {theme, tokens} · close
 *
 * Links open in the page, not in the frame. Nothing is stored.
 */
type Message =
  | { type: "ready" }
  | { type: "size"; width: number; height: number }
  | { type: "open"; open: boolean }
  | { type: "navigate"; href: string }
  | { type: "signed-out" };

/**
 * The small drawn signs of the site's own menu (site/js/common.js GLYPH): the
 * same box, the same thin line, so this menu reads as part of that one.
 */
function Sign({ d }: { d: string }) {
  return (
    <svg className="tx-account-sign" viewBox="0 0 20 20" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const SIGNS = {
  you: "M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 17c.8-3 3.3-4.5 6.5-4.5s5.7 1.5 6.5 4.5",
  machine: "M3.5 4.5h13v9h-13zM7.5 16.5h5M10 13.5v3",
  models:
    "M10 3.5c.6 3.6 2.9 5.9 6.5 6.5-3.6.6-5.9 2.9-6.5 6.5-.6-3.6-2.9-5.9-6.5-6.5 3.6-.6 5.9-2.9 6.5-6.5z",
  account: "M10 3l6 2.5V10c0 3.6-2.5 6.2-6 7.5-3.5-1.3-6-3.9-6-7.5V5.5z",
  manage: "M10 3.5 17 7l-7 3.5L3 7zM3 10.5 10 14l7-3.5M3 14l7 3.5 7-3.5",
} as const;

function tell(message: Message) {
  if (window.parent === window) return;
  window.parent.postMessage({ ...message, source: "tlonix-account" }, window.location.origin);
}

export function MenuEmbed({
  user,
  signInHref,
  manages = false,
}: {
  user: AccountUser | null;
  signInHref: string;
  /** They run Tlonix: the back office is in their menu. */
  manages?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const control = () => box.firstElementChild as HTMLElement | null;
    const trigger = () => box.querySelector<HTMLElement>(".acct-trigger");

    // While closed the frame is exactly the control's size.
    const measure = () => {
      const el = trigger() ?? control();
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.max(rect.width, el.scrollWidth) + 6;
      const height = Math.max(rect.height, el.scrollHeight, 44);
      tell({ type: "size", width, height });
    };
    const resize = new ResizeObserver(measure);
    const first = control();
    if (first) resize.observe(first);

    let open = false;
    const watch = new MutationObserver(() => {
      const now = trigger()?.getAttribute("aria-expanded") === "true";
      if (now !== open) {
        open = now;
        tell({ type: "open", open });
        if (!open) measure();
      }
    });
    watch.observe(box, { attributes: true, subtree: true, attributeFilter: ["aria-expanded"] });

    const fromPage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const data = event.data as {
        source?: string;
        type?: string;
        theme?: string;
        tokens?: Record<string, string>;
      } | null;
      if (!data || data.source !== "tlonix-account-host") return;
      if (data.type === "theme") {
        const html = document.documentElement;
        html.dataset.theme = data.theme === "day" ? "day" : "night";
        for (const [name, value] of Object.entries(data.tokens ?? {})) {
          if (/^--[a-z0-9-]+$/.test(name) && typeof value === "string" && value.length < 64) {
            html.style.setProperty(name, value);
          }
        }
      } else if (data.type === "close") {
        // A press outside the menu, as the menu itself listens for one.
        document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      }
    };
    window.addEventListener("message", fromPage);

    // Every link in the frame (Sign in, My profile) opens in the page.
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!link || event.defaultPrevented || event.button !== 0) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      if (window.parent === window) window.location.assign(url.href);
      else tell({ type: "navigate", href: url.pathname + url.search + url.hash });
    };
    document.addEventListener("click", follow, true);

    tell({ type: "ready" });
    measure();
    return () => {
      resize.disconnect();
      watch.disconnect();
      window.removeEventListener("message", fromPage);
      document.removeEventListener("click", follow, true);
    };
  }, []);

  return (
    <div className="tx-account-embed" ref={root}>
      <AccountControl
        state={user}
        signIn={{ href: signInHref }}
        align="end"
        groups={[
          {
            id: "you",
            items: [
              { id: "profile", label: "You", href: "/me", icon: <Sign d={SIGNS.you} /> },
              {
                id: "machine",
                label: "Machine",
                href: "/machine",
                icon: <Sign d={SIGNS.machine} />,
              },
              { id: "ai", label: "Models", href: "/ai", icon: <Sign d={SIGNS.models} /> },
              {
                id: "account",
                label: "Account",
                href: "/me/account",
                icon: <Sign d={SIGNS.account} />,
              },
              ...(manages
                ? [
                    {
                      id: "manage",
                      label: "Manage Tlonix",
                      href: "/manage",
                      icon: <Sign d={SIGNS.manage} />,
                    },
                  ]
                : []),
            ],
          },
        ]}
        onSignOut={async () => {
          const { error } = await authClient.signOut();
          if (error) throw new Error("sign-out failed");
          tell({ type: "signed-out" });
          if (window.parent === window) window.location.assign("/");
        }}
      />
    </div>
  );
}
