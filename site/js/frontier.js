// The Frontier: new papers on what Tlonix follows, newest first. The list is the server's (/api/frontier: it asks
// arXiv and OpenAlex itself, a few times a day, so this page talks to nobody else); where there is no server, or it
// does not answer, the list is the one the site was built with (data/frontier.json). A topic narrows the list and is
// kept in the address (?topic=post-quantum), so a narrowed list can be shared. Every word of a paper is its source's:
// it is written with textContent, never as markup.
onPage((signal) => {
  const list = document.querySelector("[data-fr-list]");
  if (!list) return;
  const topicsBox = document.querySelector("[data-fr-topics]"), status = document.querySelector("[data-fr-status]"), more = document.querySelector("[data-fr-more]");
  // The topics of scripts/lib/research-topics.mjs, each under a short name of its own (a test keeps the ids the same).
  const TOPICS = [
    ["agent-security", t("Safe AI agents")],
    ["post-quantum", t("Quantum-safe cryptography")],
    ["freedom-tech", t("Money and freedom")],
    ["system-security", t("System security")],
    ["verified-software", t("Proven software")],
    ["computer-agents", t("Agents that use computers")],
    ["models-and-agents", t("Models and their tools")],
    ["self-improvement", t("Self-improving AI")],
    ["reproducible-systems", t("Reproducible systems")],
    ["verifying-machines", t("Machines that verify")],
    ["open-worlds", t("Generated worlds")],
    ["progress", t("AI for science")],
    ["minds-joined", t("Brain interfaces")],
    ["sky", t("Sky and astronomy")],
  ];
  const NAME = new Map(TOPICS);
  const STEP = 40;
  const lang = document.documentElement.lang || "en";
  const day = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const moment = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let data = null, topic = new URLSearchParams(location.search).get("topic") || "", shown = STEP;
  if (!NAME.has(topic)) topic = "";

  const entry = (p) => {
    const li = el("li"), art = el("article", "log-entry fr-entry");
    const meta = el("p", "log-meta");
    const time = el("time", "", day.format(new Date(`${p.publishedOn}T00:00:00Z`)));
    time.dateTime = p.publishedOn;
    meta.append(time, el("span", "", p.where));
    if (p.preprint) meta.append(el("span", "st st-plan", t("preprint, not peer reviewed")));
    const h = el("h2"), a = el("a", "", p.title);
    a.href = p.url; a.rel = "noopener";
    h.append(a);
    art.append(meta, h);
    if (p.authors.length) art.append(el("p", "fr-by", p.moreAuthors ? t("{names} and {count} more", { names: p.authors.join(", "), count: p.moreAuthors }) : p.authors.join(", ")));
    if (p.excerpt) art.append(el("p", "fr-ex", p.excerpt));
    const tags = el("p", "fr-tags");
    for (const id of p.topics) {
      if (!NAME.has(id)) continue;
      const b = el("button", "fr-tag", NAME.get(id));
      b.type = "button"; b.dataset.topic = id;
      tags.append(b);
    }
    art.append(tags);
    li.append(art);
    return li;
  };

  const draw = () => {
    const papers = data.papers.filter((p) => !topic || p.topics.includes(topic));
    list.replaceChildren(...papers.slice(0, shown).map(entry));
    const left = papers.length - Math.min(shown, papers.length);
    more.hidden = left <= 0;
    if (left > 0) more.firstElementChild.textContent = t("Show {count} more", { count: Math.min(STEP, left) });
    for (const b of topicsBox.querySelectorAll("button")) b.setAttribute("aria-pressed", String((b.dataset.topic || "") === topic));
    const when = moment.format(new Date(data.updatedAt));
    const count = topic ? t("{shown} of {all} papers", { shown: papers.length, all: data.papers.length }) : t("{all} papers from the last thirty days", { all: data.papers.length });
    status.textContent = `${count} · ${t("asked {when}", { when })}`;
  };

  const pick = (id) => {
    topic = id === topic ? "" : id;
    shown = STEP;
    const u = new URL(location.href);
    if (topic) u.searchParams.set("topic", topic); else u.searchParams.delete("topic");
    history.replaceState(history.state, "", u);
    draw();
  };

  const start = (got) => {
    if (signal.aborted || !got || !Array.isArray(got.papers)) return false;
    data = got;
    const count = (id) => data.papers.filter((p) => p.topics.includes(id)).length;
    const button = (id, label, n) => {
      const b = el("button"); b.type = "button"; b.dataset.topic = id;
      b.append(el("span", "l", label), el("span", "n", String(n)));
      if (!n) b.classList.add("none");
      return b;
    };
    topicsBox.replaceChildren(button("", t("All"), data.papers.length), ...TOPICS.map(([id, label]) => button(id, label, count(id))));
    topicsBox.hidden = false;
    draw();
    return true;
  };

  topicsBox.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(b.dataset.topic || ""); }, { signal });
  list.addEventListener("click", (e) => { const b = e.target.closest(".fr-tag"); if (b && b.dataset.topic !== topic) { pick(b.dataset.topic); topicsBox.scrollIntoView({ block: "start", behavior: "smooth" }); } }, { signal });
  more.addEventListener("click", () => { shown += STEP; draw(); }, { signal });

  status.textContent = t("Fetching the list…");
  const get = (url) => fetch(url, { signal, headers: { Accept: "application/json" } }).then((res) => (res.ok ? res.json() : null), () => null);
  get("/api/frontier").then((got) => start(got) || get("data/frontier.json").then((built) => {
    if (!start(built) && !signal.aborted) status.textContent = t("The list could not be fetched just now. Try again in a while.");
  }));
});
