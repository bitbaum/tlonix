import type { ReactNode } from "react";
import { SiteScripts } from "./site-scripts";

/**
 * A page this server renders, inside the website's own frame: the same
 * header and menu, the same hour, the same sky, music and footer. They are
 * not copied here. site/js/common.js draws them on every page of the site,
 * and it draws them on these too, so there is one header to change.
 *
 * The order is the site's own <head>: what decides the light runs before the
 * first paint, everything else after React has taken the page over (the
 * scripts put elements beside <main>, never into it).
 */

// `data-own`: common.js leaves out what only the files of the site can do
// (swapping <main> without a load, and the languages they are translated to).
// The base is the site's root: the site's scripts name its pages without a slash.
const BEFORE = `(function(){var d=document.documentElement;d.dataset.own="";d.classList.add("js");
var b=document.createElement("base");b.href="/";document.head.prepend(b)})()`;
// The portal's tokens name two lights; the site's, four (app/globals.css, site/style.css).
const LIGHT = `(function(){var d=document.documentElement;
function s(){d.dataset.theme=d.dataset.phase==="day"?"day":"night"}
s();new MutationObserver(s).observe(d,{attributes:true,attributeFilter:["data-phase"]})})()`;

export function SiteFrame({ children }: { children: ReactNode }) {
  return (
    <>
      {/* The site's own files, as every page in site/ loads them. The scripts block on purpose: they
          decide the light, and a page drawn before they ran would flash in the wrong one. */}
      {/* eslint-disable @next/next/no-sync-scripts, @next/next/no-css-tags */}
      <link rel="stylesheet" href="/style.css" precedence="site" />
      <link rel="stylesheet" href="/css/sky.css" precedence="site" />
      <script dangerouslySetInnerHTML={{ __html: BEFORE }} />
      <script src="/brand.js" />
      <script src="/js/tz-places.js" />
      <script src="/js/astro.js" />
      <script src="/js/theme.js" />
      {/* eslint-enable @next/next/no-sync-scripts, @next/next/no-css-tags */}
      <script dangerouslySetInnerHTML={{ __html: LIGHT }} />
      <main id="main" className="tx-own">
        {children}
      </main>
      <SiteScripts />
    </>
  );
}

/** The top of such a page: the sky of the hour, what the page is, and its tabs if it has any. */
export function Band({
  title,
  lede,
  children,
}: {
  title: string;
  lede?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="band-top tx-band" aria-labelledby="page-title">
      <div className="sky" data-sky="band" data-mood="clear" aria-hidden="true" />
      <div className="wrap">
        <h1 className="tx-app-title" id="page-title">
          {title}
        </h1>
        {lede ? <p className="lede">{lede}</p> : null}
        {children}
      </div>
    </section>
  );
}
