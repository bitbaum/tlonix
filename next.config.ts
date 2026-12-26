import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import {
  CACHE_ASSET,
  CACHE_CODE,
  CACHE_PAGE,
  CACHE_PERSONAL,
  EMBED_SECURITY_HEADERS,
  SECURITY_HEADERS,
} from "./lib/security";

/**
 * The commit this build was made from, so /api/health can say what the box
 * serves. CI and the deploy set GITHUB_SHA or COMMIT_SHA; a local build asks
 * git; anything else is reported as unknown, never guessed.
 */
function buildCommit(): string {
  const fromEnv = process.env.GITHUB_SHA || process.env.COMMIT_SHA;
  if (fromEnv) return fromEnv;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

// The website is site/, staged into public/ by scripts/stage.mjs and served by
// Next as files: byte ranges (Safari will not play audio without them), ETags
// and Content-Length come from its file server. These patterns say which
// paths are the site's pages.
const PAGE = "/:page([^/.]+)"; // /technology
const HTML = "/:file(.+\\.html)"; // /technology.html
const SITE_FILE = "/((?!_next/|api/|ask/embed|account/menu|signup/).*)";
const CODE_FILE = "/((?!_next/|api/).*\\.(?:js|mjs|css|json|frag|glsl|xml|webmanifest))";
// The portal's pages are one person's: never kept by any cache (lib/portal.ts).
const PERSONAL = [
  "/link",
  "/me",
  "/me/:path*",
  "/machine",
  "/sign-in",
  "/account/menu",
  "/ai",
  "/manage/:path*",
];

// The translated sites live in site/<code>/ (site/i18n/locales.json lists
// them). /de and /de/ serve de/index.html; /de/technology serves its .html.
function siteLocales(): string[] {
  try {
    const list = JSON.parse(readFileSync("site/i18n/locales.json", "utf8")) as { code: string }[];
    return list.map((l) => l.code).filter((c) => c !== "en" && /^[A-Za-z-]+$/.test(c));
  } catch {
    return [];
  }
}
const LOCALES = siteLocales();
const LANG = LOCALES.length ? `/:lang(${LOCALES.join("|")})` : "";

const nextConfig: NextConfig = {
  // The box's launch.sh starts the standalone server.js (loki deploy.sh).
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  reactStrictMode: true,
  poweredByHeader: false,
  // Caddy compresses in front of this process (loki lib.sh caddy_vhost);
  // compressing here as well would only cost a byte range its exact length.
  compress: false,
  env: { BUILD_COMMIT: buildCommit(), BUILD_TIME: new Date().toISOString() },
  async rewrites() {
    return {
      // The pages link to each other as mission.html; /mission serves it too.
      beforeFiles: [
        { source: "/", destination: "/index.html" },
        ...(LANG ? [{ source: LANG, destination: "/:lang/index.html" }] : []),
      ],
      afterFiles: [
        { source: PAGE, destination: "/:page.html" },
        ...(LANG ? [{ source: `${LANG}/:page([^/.]+)`, destination: "/:lang/:page.html" }] : []),
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Tlonix's mark, and nothing else, may stand on another site: the shared
      // sign-in shows it beside "Continue to Tlonix". Its page is always light, so it
      // takes the mark in ink; favicon.svg follows the visitor's own light or dark.
      {
        source: "/img/brand/:mark(favicon|mark-day).svg",
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      },
      // When two rules set one header the later rule wins.
      { source: "/ask/embed", headers: EMBED_SECURITY_HEADERS },
      // The header's account control is that page in a frame on the site's pages.
      { source: "/account/menu", headers: EMBED_SECURITY_HEADERS },
      {
        source: "/log.xml",
        headers: [{ key: "Content-Type", value: "application/atom+xml; charset=utf-8" }],
      },
      { source: SITE_FILE, headers: [{ key: "Cache-Control", value: CACHE_ASSET }] },
      // After SITE_FILE, so it wins for code and data (lib/security.ts says why).
      { source: CODE_FILE, headers: [{ key: "Cache-Control", value: CACHE_CODE }] },
      { source: "/", headers: [{ key: "Cache-Control", value: CACHE_PAGE }] },
      { source: PAGE, headers: [{ key: "Cache-Control", value: CACHE_PAGE }] },
      ...(LANG
        ? [
            { source: LANG, headers: [{ key: "Cache-Control", value: CACHE_PAGE }] },
            {
              source: `${LANG}/:page([^/.]+)`,
              headers: [{ key: "Cache-Control", value: CACHE_PAGE }],
            },
          ]
        : []),
      { source: HTML, headers: [{ key: "Cache-Control", value: CACHE_PAGE }] },
      // Last, so it wins over PAGE (/me and /sign-in look like a page's address).
      ...PERSONAL.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: CACHE_PERSONAL }],
      })),
    ];
  },
};

export default nextConfig;
