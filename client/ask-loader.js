// The Ask panel's loader, served at /ask/loader.js. Plain script, no build.
//
// A page includes it once (it survives the site's soft navigation) and gets
//
//   window.tlonixAskPanel(question?)   open the panel; with a question, ask it
//   window.tlonixAskPanel.close()      close it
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

  var panel = null;
  var frame = null;
  var ready = false;
  var pending = null;
  var opener = null;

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
    });
  }

  // On a phone the panel is the whole screen, and it must end where the
  // keyboard begins: a fixed box does not shrink when the keyboard opens, the
  // visual viewport does.
  function fit() {
    if (!panel || panel.hidden) return;
    var vv = window.visualViewport;
    if (vv && window.matchMedia("(max-width: 640px)").matches) {
      panel.style.top = vv.offsetTop + "px";
      panel.style.height = vv.height + "px";
    } else {
      panel.style.top = "";
      panel.style.height = "";
    }
  }

  function build() {
    var root = document.getElementById("ask-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "ask-root";
      document.body.appendChild(root);
    }
    // :where() keeps these at zero specificity: any rule in the site's own
    // stylesheet for .ask-panel wins without !important.
    var css = document.createElement("style");
    css.textContent =
      ":where(.ask-panel){position:fixed;z-index:2147483000;right:max(1rem,env(safe-area-inset-right));" +
      "bottom:max(1rem,env(safe-area-inset-bottom));width:min(27rem,calc(100vw - 2rem));" +
      "height:min(42rem,calc(100dvh - 2rem));overflow:hidden;" +
      "border:1px solid var(--color-line-strong,rgba(128,128,128,.3));" +
      "border-radius:var(--radius-card,14px);background:var(--ground,#040405);" +
      "box-shadow:0 1.5rem 4rem rgba(0,0,0,.45)}" +
      ":where(.ask-panel[hidden]){display:none}" +
      ":where(.ask-panel iframe){display:block;width:100%;height:100%;border:0;background:transparent;color-scheme:normal}" +
      "@media (max-width:640px){:where(.ask-panel){inset:0;width:100%;height:100dvh;border:0;border-radius:0}}";
    root.appendChild(css);

    panel = document.createElement("div");
    panel.className = "ask-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Ask " + (guideName() || "Virgil"));

    frame = document.createElement("iframe");
    frame.title = "Ask " + (guideName() || "Virgil");
    frame.setAttribute("allow", "microphone; clipboard-write");
    var src = new URL(EMBED);
    src.searchParams.set("theme", theme());
    if (guideName()) src.searchParams.set("name", guideName());
    frame.src = src.href;
    panel.appendChild(frame);
    root.appendChild(panel);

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
    if (window.matchMedia("(max-width: 640px)").matches) close();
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
      if (pending) post({ type: "ask", question: pending });
      else post({ type: "focus" });
      pending = null;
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

  window.tlonixAskPanel = open;
  window.tlonixAskPanel.close = close;
  // A page that defines no entry point of its own gets the panel's.
  if (typeof window.tlonixAsk !== "function") {
    window.tlonixAsk = function (question) {
      open(question);
      return true;
    };
  }
})();
