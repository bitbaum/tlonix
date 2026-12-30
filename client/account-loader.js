// The portal's loader, served at /account/loader.js. Plain script, no build.
//
// A page of the site includes it once, in <head>:
//
//   <script src="/account/loader.js" defer></script>
//
// and gets two things, both from this server and both invisible until the
// portal is switched on (/api/account/summary answers 404 until then, and
// this script then does nothing at all):
//
//   - The account control in the header: "Sign in", or the person's avatar
//     and menu (@bitbaum/accountkit's, rendered by /account/menu in a frame).
//     It goes into the element marked [data-account-slot]; without one, into
//     the header row (.top .wrap), before the menu button.
//   - A save star on every element marked [data-work-id="<id>"] (the Library's
//     entries), for a signed-in person only. The star goes into the entry's
//     [data-work-title] element, else its first h2-h4, else the entry itself.
//
// The frame is same-origin (the page's CSP needs no exception) and is told the
// page's colours, as the Ask panel is. Nothing here stores anything in the
// browser, and a signed-out visitor is sent no cookie.
(function () {
  "use strict";
  if (window.tlonixAccountLoaded) return;
  window.tlonixAccountLoaded = true;

  var ORIGIN = location.origin;
  var here = document.currentScript && document.currentScript.src;
  var MENU = new URL("menu", here || ORIGIN + "/account/loader.js");
  var SUMMARY = ORIGIN + "/api/account/summary";
  var SAVED = ORIGIN + "/api/library/saved";
  var WORK_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
  // The site's tokens the menu is painted with (site/style.css :root).
  var TOKENS = [
    "--ground",
    "--surface-1",
    "--surface-2",
    "--surface-3",
    "--ink-1",
    "--ink-2",
    "--ink-3",
    "--ink-5",
    "--fg-rgb",
    "--accent",
    "--accent-ink",
  ];
  // The star's words in the site's languages; English for any other.
  var WORDS = {
    en: ["Save to my library", "Saved in my library"],
    ru: ["Сохранить в мою библиотеку", "Сохранено в моей библиотеке"],
    de: ["In meiner Bibliothek speichern", "In meiner Bibliothek gespeichert"],
    fr: ["Enregistrer dans ma bibliothèque", "Enregistré dans ma bibliothèque"],
    es: ["Guardar en mi biblioteca", "Guardado en mi biblioteca"],
    "pt-BR": ["Salvar na minha biblioteca", "Salvo na minha biblioteca"],
    ja: ["マイライブラリに保存", "マイライブラリに保存済み"],
    zh: ["保存到我的书架", "已保存到我的书架"],
    ko: ["내 서재에 저장", "내 서재에 저장됨"],
    ar: ["حفظ في مكتبتي", "محفوظ في مكتبتي"],
  };

  var slot = null;
  var frame = null;
  var open = false;
  var closedSize = { width: 44, height: 44 };
  var saved = null; // a Set of work ids once known, for a signed-in person

  // :where() keeps these at zero specificity: the site's own stylesheet wins.
  function style() {
    var css = document.createElement("style");
    css.textContent =
      ":where(.tlx-account){position:relative;display:inline-block;flex:none;vertical-align:middle;width:2.75rem;height:2.75rem}" +
      ":where(.tlx-account iframe){position:absolute;top:0;inset-inline-end:0;width:100%;height:100%;border:0;" +
      "background:transparent;color-scheme:inherit;z-index:2147482000}" +
      ":where(.tlx-save){display:inline-flex;align-items:center;justify-content:center;min-width:2.75rem;min-height:2.75rem;" +
      "margin-block:-0.5rem;margin-inline-start:0.25rem;padding:0;border:0;border-radius:999px;background:none;" +
      "color:var(--ink-3,#a4a4ae);font:inherit;font-size:1.25em;line-height:1;vertical-align:middle;cursor:pointer}" +
      ":where(.tlx-save:hover){color:var(--ink-1,#ededf0)}" +
      ':where(.tlx-save[aria-pressed="true"]){color:var(--accent,#e8c07a)}' +
      ":where(.tlx-save:focus-visible){outline:2px solid var(--accent,#e8c07a);outline-offset:2px}" +
      ":where(.tlx-save[disabled]){opacity:.6;cursor:progress}";
    document.head.appendChild(css);
  }

  function theme() {
    return document.documentElement.getAttribute("data-phase") === "day" ? "day" : "night";
  }
  function tokens() {
    var computed = getComputedStyle(document.documentElement);
    var out = {};
    for (var i = 0; i < TOKENS.length; i++) {
      var value = computed.getPropertyValue(TOKENS[i]).trim();
      if (value) out[TOKENS[i]] = value;
    }
    return out;
  }
  function words() {
    var lang = document.documentElement.lang || "en";
    return WORDS[lang] || WORDS[lang.split("-")[0]] || WORDS.en;
  }
  function post(message) {
    if (!frame || !frame.contentWindow) return;
    message.source = "tlonix-account-host";
    frame.contentWindow.postMessage(message, ORIGIN);
  }
  function paint() {
    var mode = theme();
    if (frame) frame.style.colorScheme = mode === "day" ? "light" : "dark";
    post({ type: "theme", theme: mode, tokens: tokens() });
  }
  function signInHere() {
    location.assign("/sign-in?next=" + encodeURIComponent(location.pathname + location.search));
  }

  // ---- the header control -------------------------------------------------

  function findSlot() {
    var marked = document.querySelector("[data-account-slot]");
    if (marked) return marked;
    var row = document.querySelector(".top .wrap");
    if (!row) return null;
    var made = document.createElement("span");
    var menuButton = row.querySelector(".menu-btn");
    row.insertBefore(made, menuButton && menuButton.parentNode === row ? menuButton : null);
    return made;
  }

  // The frame is the control's exact size while closed, so the header lays out
  // as if it were a button. Opened, it grows down and towards the start from
  // the control's corner, so the control does not move and the panel has room.
  // On a phone the language and the menu button stand after the control, so
  // there it grows past the corner too, as far as the screen goes, and the page
  // in it leaves the same room at its end: the control stays under the finger.
  function fit() {
    if (!frame || !slot) return;
    if (!open) {
      frame.style.width = "";
      frame.style.height = "";
      endRoom(0);
      slot.style.width = closedSize.width + "px";
      slot.style.height = closedSize.height + "px";
      return;
    }
    var rect = slot.getBoundingClientRect();
    var phone = window.innerWidth < 480;
    var width = phone ? window.innerWidth - 16 : Math.min(320, rect.right - 8);
    var height = Math.max(closedSize.height, Math.min(520, window.innerHeight - rect.top - 8));
    frame.style.width = Math.max(width, closedSize.width) + "px";
    frame.style.height = height + "px";
    endRoom(phone ? Math.max(0, window.innerWidth - 8 - rect.right) : 0);
  }
  function endRoom(px) {
    frame.style.insetInlineEnd = px ? -px + "px" : "";
    var body = frame.contentDocument && frame.contentDocument.body;
    if (body) body.style.paddingInlineEnd = px ? px + "px" : "";
  }

  function mountMenu(summary) {
    slot = findSlot();
    if (!slot) {
      // The header is written by the site's own script; wait for it a while.
      var waited = 0;
      var timer = setInterval(function () {
        waited += 100;
        if (document.querySelector("[data-account-slot], .top .wrap")) {
          clearInterval(timer);
          mountMenu(summary);
        } else if (waited > 10000) clearInterval(timer);
      }, 100);
      return;
    }
    slot.classList.add("tlx-account");
    closedSize = summary.signedIn ? { width: 44, height: 44 } : { width: 112, height: 44 };
    frame = document.createElement("iframe");
    frame.title = summary.signedIn ? "Your account" : "Sign in";
    frame.setAttribute("scrolling", "no");
    frame.style.colorScheme = theme() === "day" ? "light" : "dark";
    var src = new URL(MENU);
    src.searchParams.set("theme", theme());
    src.searchParams.set("from", location.pathname + location.search);
    frame.src = src.href;
    slot.appendChild(frame);
    fit();

    new MutationObserver(paint).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-phase"],
    });
    window.addEventListener("resize", fit);
    // A press anywhere on the page closes the menu, as a press outside it
    // inside the frame does.
    document.addEventListener("pointerdown", function (event) {
      if (open && !slot.contains(event.target)) post({ type: "close" });
    });
    document.addEventListener("keydown", function (event) {
      if (open && event.key === "Escape") post({ type: "close" });
    });
  }

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN || !frame || event.source !== frame.contentWindow) return;
    var data = event.data;
    if (!data || data.source !== "tlonix-account") return;
    if (data.type === "ready") paint();
    else if (data.type === "size") {
      var w = Number(data.width);
      var h = Number(data.height);
      if (w > 0 && w < 400 && h > 0 && h < 200)
        closedSize = { width: Math.ceil(w), height: Math.ceil(h) };
      fit();
    } else if (data.type === "open") {
      open = data.open === true;
      fit();
    } else if (data.type === "navigate" && typeof data.href === "string") {
      var url;
      try {
        url = new URL(data.href, ORIGIN);
      } catch (e) {
        return;
      }
      if (url.origin === ORIGIN) location.assign(url.href);
    } else if (data.type === "signed-out") location.reload();
  });

  // ---- the Library's stars ---------------------------------------------------

  function show(button, on) {
    var w = words();
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute("aria-label", w[0]);
    button.title = on ? w[1] : w[0];
    button.firstChild.textContent = on ? "★" : "☆";
  }

  function toggle(button, id) {
    var next = !saved.has(id);
    button.disabled = true;
    fetch(SAVED, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ workId: id, saved: next }),
    })
      .then(function (res) {
        if (res.status === 401) return signInHere();
        if (!res.ok) throw new Error(String(res.status));
        if (next) saved.add(id);
        else saved.delete(id);
        // Every star for this work (the same work can appear twice on a page).
        var all = document.querySelectorAll('.tlx-save[data-for="' + id + '"]');
        for (var i = 0; i < all.length; i++) show(all[i], next);
      })
      .catch(function () {
        button.title = "Not saved. Try again.";
      })
      .then(function () {
        button.disabled = false;
      });
  }

  function stars() {
    if (!saved) return;
    var entries = document.querySelectorAll("[data-work-id]:not([data-tlx-star])");
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var id = entry.getAttribute("data-work-id");
      entry.setAttribute("data-tlx-star", "");
      if (!id || !WORK_ID.test(id)) continue;
      var button = document.createElement("button");
      button.type = "button";
      button.className = "tlx-save";
      button.setAttribute("data-for", id);
      var glyph = document.createElement("span");
      glyph.setAttribute("aria-hidden", "true");
      button.appendChild(glyph);
      show(button, saved.has(id));
      button.addEventListener(
        "click",
        (function (b, workId) {
          return function (event) {
            event.preventDefault();
            event.stopPropagation();
            toggle(b, workId);
          };
        })(button, id),
      );
      var host =
        entry.querySelector("[data-work-title]") || entry.querySelector("h2, h3, h4") || entry;
      host.appendChild(button);
    }
  }

  function watchStars() {
    var pending = false;
    // The site swaps <main> on soft navigation; new entries get their star.
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        stars();
      });
    }).observe(document.body, { childList: true, subtree: true });
    stars();
  }

  function loadSaved() {
    return fetch(SAVED, {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (body) {
        if (!body || !Array.isArray(body.saved)) return;
        saved = new Set(
          body.saved.map(function (s) {
            return s.workId;
          }),
        );
        watchStars();
      });
  }

  // ---- start: only if the portal answers ---------------------------------

  function start(summary) {
    style();
    mountMenu(summary);
    if (summary.signedIn) loadSaved().catch(function () {});
  }

  fetch(SUMMARY, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  })
    .then(function (res) {
      // 404: the portal is off. Anything else unexpected: the same, silently.
      return res.ok ? res.json() : null;
    })
    .then(function (summary) {
      if (!summary || typeof summary.signedIn !== "boolean") return;
      if (document.body) start(summary);
      else
        document.addEventListener("DOMContentLoaded", function () {
          start(summary);
        });
    })
    .catch(function () {});
})();
