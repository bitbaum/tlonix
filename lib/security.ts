/**
 * The security headers, in one place. next.config.ts puts them on every
 * response: the site's files, the pages and the API.
 *
 * The site makes no third-party request and carries one inline script per page
 * (the no-js -> js class swap), hence 'unsafe-inline' for scripts and nothing
 * else. Loosening anything here needs its reason written next to the change.
 */
type FrameAncestors = "none" | "self";

export function contentSecurityPolicy(frameAncestors: FrameAncestors = "none"): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors '${frameAncestors}'`,
    "upgrade-insecure-requests",
  ].join("; ");
}

type Header = { key: string; value: string };

function headers(frameAncestors: FrameAncestors): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(frameAncestors) },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: frameAncestors === "self" ? "SAMEORIGIN" : "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      // microphone=(self): the Ask panel's composer has a microphone (the
      // fleet's chat standard), and a frame may only use what its page may.
      // geolocation=(self): "Use my location" in the site's place chooser. The
      // browser still asks the visitor each time; with () it refused without
      // asking, so the button never worked for anybody (until 2026-12-25).
      // Everything else stays off for every frame.
      value:
        "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=(), browsing-topics=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  ];
}

/** Every response: nothing may frame the site. */
export const SECURITY_HEADERS: Header[] = headers("none");

/**
 * /ask/embed and /account/menu only: the Ask panel and the header's account
 * control are those pages in a frame on the site's own pages, so this origin
 * (and no other) may frame them.
 */
export const EMBED_SECURITY_HEADERS: Header[] = headers("self");

// HTML is revalidated on every visit so a deploy shows at once. Asset names are
// not content-hashed: media (pictures, sound, fonts) is kept for an hour, then
// revalidated by ETag (a 304 costs a round trip, not the file). Code and data
// (scripts, styles, JSON, shaders, the feed) are revalidated on every visit like
// the pages, so a release never mixes a new page with yesterday's script; this
// was seen on 2026-12-20, when an old menu and an old cloud layer stayed visible
// for a day after the release that replaced them.
export const CACHE_PAGE = "no-cache";
export const CACHE_ASSET = "public, max-age=3600, stale-while-revalidate=86400";
export const CACHE_CODE = "no-cache";
/** A page that is one person's (the portal): no cache keeps it, anywhere. */
export const CACHE_PERSONAL = "private, no-store";
