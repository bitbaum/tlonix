import { createAuthMailer, spacedCode } from "@bitbaum/accountkit/auth/mail";
import { createAuthRuntime } from "@bitbaum/accountkit/auth/next";
import { renderMail } from "@bitbaum/mail-kit";
import { getDb, isDatabaseConfigured } from "@/lib/db/client";
import { publicOrigin } from "@/lib/http";
import { brandAt } from "@/lib/mail";
import { authEnv } from "@/lib/portal";
import { SITE } from "@/lib/site";

/**
 * Accounts for the portal: @bitbaum/accountkit, the fleet's one account
 * system, with passwords switched off. The ways in are a passkey, a sign-in
 * link by email (which also creates the account) and, behind its own switch,
 * Sign in with OrangeCat. Sessions keep no IP address and no user agent;
 * sign-in methods keep no provider token (accountkit's rules).
 *
 * Built on the first request, never at import, so a build needs no secret and
 * no database. Every route in front of it checks `portalOpen()` first
 * (lib/portal.ts), so with the switch off nothing here is reachable.
 */
const site = () => ({ url: publicOrigin(), title: SITE.name, slug: "tlonix" });

type Kind = "verify" | "magicLink" | "reset";

const WORDS: Record<Kind, { subject: string; heading: string; lead: string; button: string }> = {
  magicLink: {
    subject: `Sign in to ${SITE.name}`,
    heading: `Sign in to ${SITE.name}`,
    lead: "Somebody, hopefully you, asked to sign in with this address. The button signs you in; if you have no account yet, it makes one.",
    button: "Sign in",
  },
  verify: {
    subject: `Confirm your address for ${SITE.name}`,
    heading: "Is this address yours?",
    lead: "Confirm it, and this address can sign you in to your Tlonix account.",
    button: "Confirm my address",
  },
  reset: {
    // Passwords are off; better-auth never sends this. Here so the type holds.
    subject: `${SITE.name} account`,
    heading: `${SITE.name} account`,
    lead: "Open the link to continue.",
    button: "Continue",
  },
};

/** The account mails, in Tlonix's own layout (@bitbaum/mail-kit), sent by accountkit's mailer. */
export function renderAuthMail(kind: Kind, url: string, code?: string) {
  const origin = publicOrigin();
  const words = WORDS[kind];
  const { html, text } = renderMail(brandAt(origin), {
    lang: "en",
    preheader: words.lead,
    heading: words.heading,
    blocks: [
      { type: "paragraph", text: words.lead },
      { type: "button", label: words.button, url },
      ...(code
        ? [
            {
              type: "code" as const,
              code: spacedCode(code),
              label: "On another device? Type this code on the page where you asked.",
            },
          ]
        : []),
      {
        type: "note",
        text: "The link works for 10 minutes. If this was not you, do nothing: no account is made and nothing changes.",
      },
    ],
    // Mail the person asked for this minute: no list to leave.
    footer: {
      reason: `You are getting this mail because this address was entered at ${new URL(origin).host}.`,
      unsubscribe: null,
    },
  });
  return { subject: words.subject, html, text };
}

const mail = createAuthMailer({
  site: { url: publicOrigin(), title: SITE.name },
  env: () => authEnv(),
  codes: true,
  render: (kind, url, extra) => renderAuthMail(kind, url, extra.code),
});

export const { GET, POST, getSession, sessionFor, authStatus, getAuth } = createAuthRuntime({
  site: site(),
  mail,
  env: authEnv(),
  passwords: false,
  isDatabaseConfigured: (env) => isDatabaseConfigured(env),
  getDatabase: () => getDb(),
});
