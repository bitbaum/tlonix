// Whether what is on the screen fits it. `faults` runs IN the page, so it is
// whole in itself: nothing outside it may be used.

/**
 * Returns { rule, what } for each thing wrong; `what` is a sentence without the
 * size. The screen's size is told, not read: a phone zooms out until a page that
 * is too wide fits, and innerWidth then says the page's width, not the phone's.
 */
export function faults({ width: vw, height: vh, touch, letters }) {
  const doc = document.documentElement;
  const found = [];
  const say = (rule, what) => {
    // Four of a kind say it: one box too wide takes every line in it along.
    const alike = found.filter((f) => f.rule === rule);
    if (alike.length < 4 && !alike.some((f) => f.what === what)) found.push({ rule, what });
  };
  const one = (el) =>
    el.tagName.toLowerCase() +
    (el.id
      ? `#${el.id}`
      : [...el.classList]
          .slice(0, 2)
          .map((c) => `.${c}`)
          .join(""));
  const name = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      parts.unshift(one(e));
    }
    const words = (el.getAttribute("aria-label") || el.alt || el.textContent || "").trim();
    return `${parts.join(" > ")}${words ? ` "${words.replace(/\s+/g, " ").slice(0, 30)}"` : ""}`;
  };
  // Seen by eye: drawn, and not the two-pixel box a screen reader's words live in.
  const seen = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    for (let e = el; e && e !== doc; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if ((r.width <= 2 || r.height <= 2) && getComputedStyle(e).overflowX !== "visible")
        return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (n.nodeValue.trim().length < 2 || el.closest("svg, canvas, script, style, noscript"))
      continue;
    if (seen(el)) texts.push(n);
  }

  // The page itself goes sideways.
  const over = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
  if (over > 1) say("sideways", "the page scrolls sideways");

  // Words, pictures and controls past the side of the screen that no scroller of
  // their own brings back. A thing parked wholly outside is hidden, not lost.
  const past = (r) => (r.right > vw + 1.5 && r.left < vw - 2) || (r.left < -1.5 && r.right > 2);
  const kept = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const { position, overflowX } = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (position === "fixed" && (r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh))
        return true;
      if (overflowX === "auto" || overflowX === "scroll") return true;
      if ((overflowX === "hidden" || overflowX === "clip") && r.right < vw - 1 && r.left > 1)
        return true;
    }
    return false;
  };
  const range = document.createRange();
  for (const n of texts) {
    range.selectNodeContents(n);
    const out = [...range.getClientRects()].some((r) => r.width >= 2 && r.height >= 2 && past(r));
    if (out && !kept(n.parentElement))
      say("edge", `${name(n.parentElement)} runs off the side of the screen`);
  }
  const things = "img, video, button, input, select, textarea, [role=button]";
  for (const el of document.body.querySelectorAll(things)) {
    if (past(el.getBoundingClientRect()) && seen(el) && !kept(el)) {
      say("edge", `${name(el)} runs off the side of the screen`);
    }
  }

  // A line cut short with no sign that there is more.
  for (const n of texts) {
    const el = n.parentElement;
    const style = getComputedStyle(el);
    const hides = style.overflowX === "hidden" || style.overflowX === "clip";
    if (hides && style.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 2) {
      say("cut", `${name(el)} is cut off in the middle of a word`);
    }
  }

  // Pictures out of shape.
  for (const img of document.images) {
    if (!img.naturalWidth || !seen(img) || getComputedStyle(img).objectFit !== "fill") continue;
    const shape = img.clientWidth / img.clientHeight / (img.naturalWidth / img.naturalHeight);
    if (Math.abs(shape - 1) > 0.03) say("squashed", `${name(img)} is drawn out of shape`);
  }

  if (!letters) return found;

  for (const n of texts) {
    const size = parseFloat(getComputedStyle(n.parentElement).fontSize);
    if (size < 11.99)
      say(
        "small",
        `${name(n.parentElement)} is written at ${Math.round(size * 10) / 10}px, under 12`,
      );
  }

  // What is pressed: 44 pixels for a finger, 24 for a mouse. A link inside a
  // sentence is as tall as its line, and a small box is pressed by its label.
  const need = touch ? 44 : 24;
  const presses =
    "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio], [role=tab], [role=switch]";
  for (const el of document.body.querySelectorAll(presses)) {
    if (!seen(el) || el.disabled) continue;
    const words = (e) => (e?.textContent ?? "").trim().length;
    if (el.tagName === "A" && getComputedStyle(el).display === "inline") {
      if (words(el.parentElement) - words(el) > 5) continue;
    }
    const boxes = [el, ...(el.labels ?? [])].map((e) => e.getBoundingClientRect());
    const least = Math.max(...boxes.map((r) => Math.min(r.width, r.height)));
    if (least < need - 0.5)
      say("press", `${name(el)} is ${Math.round(least)}px to press, under ${need}`);
    // iOS zooms the whole page into a field under 16px.
    if (
      touch &&
      el.matches("input:not([type=radio], [type=checkbox]), select, textarea") &&
      parseFloat(getComputedStyle(el).fontSize) < 16
    ) {
      say("zoom", `${name(el)} makes a phone zoom in: its letters are under 16px`);
    }
  }

  // A control that stands on the bar without being inside it (Ask Virgil, beside
  // the music) is not the page's end: it is fixed itself, and nothing lies on it.
  const onTop = (el) => {
    let held = el;
    while (held && getComputedStyle(held).position !== "fixed") held = held.parentElement;
    if (!held) return false;
    if (document.querySelector("dialog:modal")) return true; // the dialog lies over everything, and closes
    const r = el.getBoundingClientRect();
    return held.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2));
  };

  // The end of the page under a bar that stays at the lower edge.
  const bars = [...document.body.querySelectorAll("nav, footer, div, header")].filter((el) => {
    if (getComputedStyle(el).position !== "fixed" || !seen(el)) return false;
    const r = el.getBoundingClientRect();
    return r.bottom >= vh - 1 && r.top > vh * 0.6 && r.width >= vw * 0.6;
  });
  if (bars.length) {
    const top = Math.min(...bars.map((bar) => bar.getBoundingClientRect().top));
    const at = scrollY;
    scrollTo(0, doc.scrollHeight);
    for (const n of texts) {
      const el = n.parentElement;
      if (bars.some((bar) => bar.contains(el)) || el.closest("dialog")) continue;
      if (onTop(el)) continue;
      if (el.getBoundingClientRect().bottom > top + 1)
        say("covered", `${name(el)} stays under the bar at the bottom`);
    }
    scrollTo(0, at);
  }
  return found;
}

/** One of each fault, at 320 pixels wide. */
export const PLANTED = ["sideways", "edge", "cut", "squashed", "small", "press", "zoom", "covered"];
export const FIXTURE = `<!doctype html><meta name="viewport" content="width=device-width">
<body style="margin:0;font:16px/1.5 sans-serif">
<p style="width:400px">These words are wider than the screen and nothing scrolls them back.</p>
<p style="width:90px;overflow:hidden;white-space:nowrap">Cut in the middle of a word</p>
<img alt="A square" width="90" height="30" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30'/%3E">
<p style="font-size:10px">Too small to read</p>
<button style="width:30px;height:30px">Go</button>
<input style="font-size:13px;height:44px" aria-label="A field">
<p style="height:900px">Long</p>
<p id="last" style="margin:0">Under the bar</p>
<nav style="position:fixed;left:0;right:0;bottom:0;height:60px;background:#ccc">The bar</nav>`;
