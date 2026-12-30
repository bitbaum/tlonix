import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SITE } from "@/lib/site";
import "./globals.css";

/**
 * The frame around the few pages this server renders itself: the Ask panel
 * and the two sign-up pages. The website is the static files in site/, which
 * Next serves from public/ untouched; none of it passes through here.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: SITE.name,
  // The site's own pages are what a search engine should find, not these.
  robots: { index: false, follow: false },
  icons: { icon: "/img/brand/favicon.svg", apple: "/img/brand/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The keyboard takes room from the page instead of covering the composer.
  interactiveWidget: "resizes-content",
};

// Before first paint: day or night as the page that opened this one says
// (?theme=), so a panel opened at noon never flashes the night ground.
const THEME =
  "try{(function(){var t=new URLSearchParams(location.search).get('theme');" +
  "document.documentElement.dataset.theme=t==='day'?'day':'night'})()}catch(e){}";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="night" suppressHydrationWarning>
      <body className="tx">
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        {children}
      </body>
    </html>
  );
}
