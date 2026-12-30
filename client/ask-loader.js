// The Ask panel's loader, served at /ask/loader.js. Plain script, no build.
//
// A page includes it once (it survives the site's soft navigation) and gets
//
//   window.tlonixAskPanel(question?)   open the panel; with a question, ask it
//   window.tlonixAskPanel.close()      close it
//   window.tlonixAskPanel.about(paper) open it to questions about a Frontier paper ({id, title})
//
// The panel is /ask/embed in a frame, mounted into <div id="ask-root"> (made
// here if the page has none). Nothing is loaded until the first open. The
// frame is same-origin, so the page's CSP needs no exception, and it is told
// the page's own colours, so the site's stylesheet stays the one place they
// are written down.
(function () {
  "use strict";
  if (typeof window.tlonixAskPanel === "function") return;

  var ORIGIN = location.origin;
  var here = document.currentScript && document.currentScript.src;
  var EMBED = new URL("embed", here || ORIGIN + "/ask/loader.js");
  var NAME_KEY = "tlonix-guide-name"; // the name a visitor gave the guide (site/js/demos.js)
  // The site's tokens the panel is painted with (site/style.css :root).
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

  // Where the panel is the whole screen: a narrow one, and one too short for a
  // box in the corner (a phone on its side is 700 to 930 wide and under 480 high).
  var SMALL = "(max-width:640px),(max-height:480px)";

  var panel = null;
  var frame = null;
  var fab = null;
  var ready = false;
  var pending = null;
  var pendingPaper = null;
  var opener = null;
  var styled = false;

  function theme() {
    return document.documentElement.getAttribute("data-phase") === "day" ? "day" : "night";
  }
  function guideName() {
    try {
      return (localStorage.getItem(NAME_KEY) || "").slice(0, 24);
    } catch (e) {
      return "";
    }
  }
  function ensureRoot() {
    var root = document.getElementById("ask-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "ask-root";
      document.body.appendChild(root);
    }
    if (!styled) {
      styled = true;
      var css = document.createElement("style");
      css.textContent =
        ":where(.ask-panel){position:fixed;z-index:2147483000;right:max(1rem,env(safe-area-inset-right));" +
        "bottom:max(1rem,env(safe-area-inset-bottom));width:min(28rem,calc(100vw - 2rem));" +
        "height:min(44rem,calc(100dvh - 2rem));overflow:hidden;" +
        "border:1px solid var(--color-line-strong,rgba(232,192,122,.28));" +
        "border-radius:var(--radius-card,16px);background:var(--ground,#040405);" +
        "box-shadow:0 1.5rem 4rem rgba(0,0,0,.55)}" +
        ":where(.ask-panel[hidden]){display:none}" +
        ":where(.ask-panel iframe){display:block;width:100%;height:100%;border:0;background:transparent;color-scheme:normal}" +
        ":where(.ask-fab){position:fixed;z-index:2147482900;right:max(5rem,calc(env(safe-area-inset-right) + 4.75rem));" +
        "bottom:max(1rem,env(safe-area-inset-bottom));" +
        "display:inline-flex;align-items:center;gap:.55rem;min-height:2.75rem;padding:.48rem .95rem;" +
        "border:1px solid color-mix(in srgb,var(--accent,#e8c07a) 42%,rgba(128,128,128,.3));" +
        "border-radius:999px;background:color-mix(in srgb,var(--surface-1,#0b0b0e) 90%,transparent);" +
        "-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);" +
        "color:var(--ink-1,#ededf0);font:500 .86rem/1 var(--font-sans,system-ui,sans-serif);" +
        "letter-spacing:.01em;cursor:pointer;box-shadow:0 .6rem 2rem rgba(0,0,0,.35);" +
        "transition:transform .2s ease,border-color .2s ease,opacity .2s ease,box-shadow .2s ease}" +
        ":where(.ask-fab:hover){transform:translateY(-1px);border-color:var(--accent,#e8c07a);" +
        "box-shadow:0 .8rem 2.4rem rgba(0,0,0,.45)}" +
        ":where(.ask-fab:focus-visible){outline:2px solid var(--accent,#e8c07a);outline-offset:3px}" +
        ":where(.ask-fab-dot){width:7px;height:7px;border-radius:50%;background:var(--accent,#e8c07a);" +
        "box-shadow:0 0 10px color-mix(in srgb,var(--accent,#e8c07a) 75%,transparent)}" +
        ":where(.ask-fab-page,.ask-fab-verb){display:none}" +
        ":where(.ask-fab kbd){font:400 .7rem/1 var(--font-mono,ui-monospace,monospace);" +
        "color:var(--ink-3,#a4a4ae);padding:.16rem .36rem;border-radius:5px;" +
        "border:1px solid rgba(128,128,128,.28);background:rgba(128,128,128,.1)}" +
        ":where(html.ask-open .ask-fab),html.menu-open .ask-fab{opacity:0;pointer-events:none;transform:translateY(6px)}" +
        "@media (max-width:899px){:where(.ask-fab){right:max(1rem,env(safe-area-inset-right));bottom:max(4.6rem,calc(env(safe-area-inset-bottom) + 4.1rem));padding:.42rem .85rem}}" +
        "@media (max-width:899px),(hover:none){.ask-fab kbd{display:none}}" +
        "@media " +
        SMALL +
        "{:where(.ask-panel){inset:0;width:100%;height:100dvh;border:0;border-radius:0}}" +
        // Said over the site's own sheet, which leaves the page showing above
        // the panel: a short screen has no height to give away. The sides stay
        // clear of a phone's notch, which the page in the frame is not told of.
        "@media (max-height:480px){.ask-panel.ask-panel{border:0;border-radius:0;" +
        "padding:0 env(safe-area-inset-right) 0 env(safe-area-inset-left)}}";
      root.appendChild(css);
    }
    return root;
  }
  // The button's words in the page's language (site/js/common.js), else English:
  // `ask` where it is a button, `page` where it is a line to write on (a
  // phone's bottom bar), `verb` where there is room for one word (the margin).
  function words() {
    var who = guideName() || "Virgil";
    var own = typeof window.tlonixAskWords === "function" ? window.tlonixAskWords(who) : {};
    return {
      ask: own.ask || "Ask " + who,
      page: own.page || "Ask " + who + " about this page",
      verb: own.verb || "Ask",
    };
  }
  function labelFab() {
    var say = words();
    if (panel) panel.setAttribute("aria-label", say.ask);
    if (frame) frame.title = say.ask;
    if (!fab) return;
    fab.setAttribute("aria-label", say.ask + " (Ctrl+.)");
    var parts = [
      ["span", "ask-fab-dot", ""],
      ["span", "ask-fab-t", say.ask],
      ["span", "ask-fab-page", say.page],
      ["span", "ask-fab-verb", say.verb],
      ["kbd", "", "Ctrl+."],
    ].map(function (p) {
      var el = document.createElement(p[0]);
      if (p[1]) el.className = p[1];
      el.textContent = p[2];
      el.setAttribute("aria-hidden", "true");
      return el;
    });
    fab.replaceChildren.apply(fab, parts);
  }
  function mountFab() {
    if (fab || !document.body) return;
    // Never mount a nested launcher inside the Ask iframe itself.
    if (location.pathname.indexOf("/ask/") === 0) return;
    var root = ensureRoot();
    fab = document.createElement("button");
    fab.type = "button";
    fab.className = "ask-fab";
    labelFab();
    fab.addEventListener("click", function () {
      if (panel && !panel.hidden) close();
      else open();
    });
    root.appendChild(fab);
  }
  window.addEventListener("storage", function (e) {
    if (!e || !e.key || e.key === NAME_KEY) {
      labelFab();
      paint();
    }
  });
  window.addEventListener("tlonix:guide-name", function () {
    labelFab();
    paint();
  });
  function tokens() {
    var style = getComputedStyle(document.documentElement);
    var out = {};
    for (var i = 0; i < TOKENS.length; i++) {
      var value = style.getPropertyValue(TOKENS[i]).trim();
      if (value) out[TOKENS[i]] = value;
    }
    return out;
  }
  function post(message) {
    if (!frame || !frame.contentWindow) return;
    message.source = "tlonix-ask-host";
    frame.contentWindow.postMessage(message, ORIGIN);
  }
  function paint() {
    post({
      type: "theme",
      theme: theme(),
      tokens: tokens(),
      name: guideName(),
      route: location.pathname,
      papers: papers(),
    });
  }
  // The first papers on the visitor's screen, on the page that lists them (site/js/frontier.js).
  function papers() {
    return typeof window.tlonixAskPapers === "function" ? window.tlonixAskPapers() : [];
  }

  // On a small screen the panel is all of it, and it must end where the
  // keyboard begins: a fixed box does not shrink when the keyboard opens, the
  // visual viewport does.
  function fit() {
    if (!panel || panel.hidden) return;
    var vv = window.visualViewport;
    if (vv && window.matchMedia(SMALL).matches) {
      panel.style.top = vv.offsetTop + "px";
      panel.style.height = vv.height + "px";
    } else {
      panel.style.top = "";
      panel.style.height = "";
    }
  }

  function build() {
    var root = ensureRoot();

    panel = document.createElement("div");
    panel.className = "ask-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", words().ask);

    frame = document.createElement("iframe");
    frame.title = words().ask;
    frame.setAttribute("allow", "microphone; clipboard-write");
    var src = new URL(EMBED);
    src.searchParams.set("theme", theme());
    src.searchParams.set("route", location.pathname);
    if (guideName()) src.searchParams.set("name", guideName());
    frame.src = src.href;
    panel.appendChild(frame);
    root.appendChild(panel);
    // On a phone the page shows above the sheet, and a tap on it is on the
    // panel's own empty edge: it puts the sheet away.
    panel.addEventListener("click", function (event) {
      if (event.target === panel) close();
    });

    // The page turns with the hour (site/js/theme.js); the panel turns with it.
    new MutationObserver(paint).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-phase"],
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", fit);
      window.visualViewport.addEventListener("scroll", fit);
    }
    window.addEventListener("resize", fit);
  }

  function open(question) {
    if (!panel) build();
    if (panel.hidden) {
      opener = document.activeElement;
      panel.hidden = false;
      document.documentElement.classList.add("ask-open");
    }
    fit();
    if (ready) paint(); // the papers on the screen may be others by now
    question = typeof question === "string" ? question.trim() : "";
    if (!ready) pending = question || pending;
    else if (question) post({ type: "ask", question: question });
    else post({ type: "focus" });
    try {
      frame.focus();
    } catch (e) {
      /* not focusable yet */
    }
  }

  function close() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    document.documentElement.classList.remove("ask-open");
    if (opener && typeof opener.focus === "function") opener.focus();
    opener = null;
  }

  // A link in an answer opens in the page, not in the frame. It is clicked as
  // a link of the page's own, so the site's soft navigation (the music keeps
  // playing) takes it like any other.
  function follow(href) {
    var url;
    try {
      url = new URL(href, ORIGIN);
    } catch (e) {
      return;
    }
    if (url.origin !== ORIGIN) return;
    if (window.matchMedia(SMALL).matches) close();
    var a = document.createElement("a");
    a.href = url.href;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN || !frame || event.source !== frame.contentWindow) return;
    var data = event.data;
    if (!data || data.source !== "tlonix-ask") return;
    if (data.type === "ready") {
      ready = true;
      paint();
      if (pendingPaper) post({ type: "paper", paper: pendingPaper });
      if (pending) post({ type: "ask", question: pending });
      else if (!pendingPaper) post({ type: "focus" });
      pending = null;
      pendingPaper = null;
    } else if (data.type === "close") close();
    else if (data.type === "navigate" && typeof data.href === "string") follow(data.href);
  });
  document.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && event.key === ".") {
      event.preventDefault();
      if (panel && !panel.hidden) close();
      else open();
      return;
    }
    if (event.key === "Escape" && panel && !panel.hidden) close();
  });

  // Track soft-navigation route changes so the panel always knows which page the visitor is reading.
  var lastPath = location.pathname;
  var syncRoute = function () {
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      paint();
    }
  };
  ["pushState", "replaceState"].forEach(function (fn) {
    var orig = history[fn];
    if (typeof orig === "function") {
      history[fn] = function () {
        var r = orig.apply(this, arguments);
        syncRoute();
        return r;
      };
    }
  });
  window.addEventListener("popstate", syncRoute);

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", mountFab, { once: true });
  else mountFab();

  // A paper of the Frontier page ({id, title}): the panel opens to questions about it.
  function about(paper) {
    if (!paper || typeof paper.id !== "string" || typeof paper.title !== "string") return open();
    paper = { id: paper.id, title: paper.title };
    if (ready) post({ type: "paper", paper: paper });
    else pendingPaper = paper;
    open();
  }

  window.tlonixAskPanel = open;
  window.tlonixAskPanel.close = close;
  window.tlonixAskPanel.about = about;
  // A page that defines no entry point of its own gets the panel's.
  if (typeof window.tlonixAsk !== "function") {
    window.tlonixAsk = function (question) {
      open(question);
      return true;
    };
  }
})();
