"use client";

import { useEffect } from "react";

/** The website's own scripts, in its own order (the <head> of any page in site/). */
export const SITE_SCRIPTS = [
  "js/vendor/langkit-format.js",
  "js/common.js",
  "account/loader.js",
  "js/music.js",
  "js/sky-spec.js",
  "js/molecules-data.js",
  "js/molecules.js",
  "js/place.js",
  "js/sky-data.js",
  "js/sky.js",
];

/** Loads them once, after hydration: they add the header before <main> and the footer after it. */
export function SiteScripts() {
  useEffect(() => {
    if (document.querySelector("script[data-site]")) return;
    for (const src of SITE_SCRIPTS) {
      const script = document.createElement("script");
      script.src = `/${src}`;
      script.async = false; // in this order
      script.dataset.site = "";
      document.head.append(script);
    }
  }, []);
  return null;
}
