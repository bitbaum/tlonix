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
              { id: "profile", label: "My profile", href: "/me" },
              { id: "machine", label: "My machine", href: "/me#machine" },
              { id: "library", label: "My library", href: "/me#library" },
              { id: "ai", label: "AI & Models", href: "/ai" },
              ...(manages ? [{ id: "manage", label: "Manage Tlonix", href: "/manage" }] : []),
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
