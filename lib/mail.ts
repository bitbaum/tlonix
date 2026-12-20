import {
  conventionalFrom,
  isMailConfigured,
  listUnsubscribeHeaders,
  renderMail,
  sendMail,
  type MailBrand,
  type SendResult,
} from "@bitbaum/mail-kit";
import { SITE } from "@/lib/site";

/**
 * The mail this site sends by itself, in answer to the sign-up form and to
 * nothing else: "confirm that this address is yours", or, for an address that
 * is confirmed already, "you are on the list, and here is the way off it".
 * Sent through @bitbaum/mail-kit (the fleet's mail account and layout). It
 * never throws, and nothing here logs who a mail was for or the link it
 * carried: the link is the key to that person's row.
 */
type Env = Record<string, string | undefined>;

export const mailConfigured = (env: Env = process.env): boolean => isMailConfigured(env);

export function signupLinks(origin: string, token: string) {
  const query = `?token=${encodeURIComponent(token)}`;
  return {
    /** A page with one button; a link scanner that opens it confirms nothing. */
    confirm: `${origin}/signup/confirm${query}`,
    unsubscribe: `${origin}/signup/unsubscribe${query}`,
    /** What a mail client POSTs to for its own "unsubscribe" button (RFC 8058). */
    oneClick: `${origin}/api/signup/unsubscribe${query}`,
  };
}

/** confirm: the address is new or waiting. listed: it is confirmed already. */
export type SignupMailKind = "confirm" | "listed";

/** Tlonix's look in mail: the one accent, night and day. */
export const brandAt = (origin: string): MailBrand => ({
  name: SITE.name,
  url: origin,
  accent: SITE.accent,
  onAccent: "#ffffff",
  accentDark: SITE.accentNight,
});

// Mail programs only press an https address; a local run has none to offer.
const oneClickHeaders = (origin: string, url: string): Record<string, string> =>
  origin.startsWith("https://") ? listUnsubscribeHeaders(url) : {};

/**
 * For an address that is on the list already and was entered again. It is how
 * somebody who lost every earlier mail gets the link that removes them, and
 * it tells the owner of the address, and nobody else, that it is listed.
 */
export function listedMail(origin: string, token: string) {
  const links = signupLinks(origin, token);
  const host = new URL(origin).host;
  const { html, text } = renderMail(brandAt(origin), {
    lang: "en",
    preheader: "Nothing to do. This mail also carries the link that removes you.",
    heading: "You are already on the list",
    blocks: [
      {
        type: "paragraph",
        text: `This address was entered for ${SITE.name} early access again. It is confirmed already, so there is nothing to do: we write when there is something to try.`,
      },
      {
        type: "note",
        text: "If you would rather not hear from us, the link below deletes your address for good.",
      },
    ],
    footer: {
      reason: `You are getting this mail because this address was entered at ${host}.`,
      unsubscribe: { label: "Remove my address", url: links.unsubscribe },
    },
  });
  return {
    subject: `You are already on the ${SITE.name} early-access list`,
    html,
    text,
    headers: oneClickHeaders(origin, links.oneClick),
  };
}

export function confirmationMail(origin: string, token: string) {
  const links = signupLinks(origin, token);
  const brand = brandAt(origin);
  const host = new URL(origin).host;
  const { html, text } = renderMail(brand, {
    lang: "en",
    preheader: "One click, and you hear from us when there is something to try.",
    heading: "Is this address yours?",
    blocks: [
      {
        type: "paragraph",
        text: `Somebody, hopefully you, asked for early access to ${SITE.name} with this address. Confirm it and we write once when there is something to try, then once at each milestone.`,
      },
      { type: "button", label: "Confirm my address", url: links.confirm },
      {
        type: "note",
        text: "If this was not you, do nothing: an address that is not confirmed gets no further mail. The link below removes it right away.",
      },
    ],
    footer: {
      reason: `You are getting this one mail because this address was entered at ${host}.`,
      unsubscribe: { label: "Remove my address", url: links.unsubscribe },
    },
  });
  return {
    subject: `Confirm your address for ${SITE.name} early access`,
    html,
    text,
    headers: oneClickHeaders(origin, links.oneClick),
  };
}

export type SendConfirmation = (
  to: string,
  token: string,
  origin: string,
  kind: SignupMailKind,
) => Promise<SendResult>;

export const sendConfirmation: SendConfirmation = (to, token, origin, kind) => {
  const env: Env = process.env;
  return sendMail(
    {
      to,
      // The fleet's shared sender (mail-kit) unless this deployment has its own.
      from: env.RESEND_FROM?.trim() || conventionalFrom(SITE.name),
      ...(kind === "listed" ? listedMail(origin, token) : confirmationMail(origin, token)),
    },
    // No idempotency key: the provider would swallow a second mail for a day,
    // and "send it again" after ten minutes (lib/limits.ts) is the way out for
    // somebody whose first one never arrived.
    { env },
  );
};
