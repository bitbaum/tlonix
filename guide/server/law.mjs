// The law as it stands, from Solon (https://solon.orangecat.ch), which holds
// official texts and says where each was read. No account is needed, and only
// the words of the search and the places leave the computer, as with a search
// of the web.
//
// It is there so that Virgil reads an article before he speaks of one: a model
// remembers law as it was, from everywhere at once, with numbers it made up.

export const SOLON = "https://solon.orangecat.ch/api/mcp";
const TEXT = 9_000; // letters of one provision
const PLACE = /^[a-z0-9-]{2,40}$/;

const words = (v, n, len) => (Array.isArray(v) ? v : []).map((x) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, len)).filter(Boolean).slice(0, n);
const clean = (s) => String(s ?? "").replace(/\[\[|\]\]/g, "").trim();

export class Law {
  constructor({ fetchImpl = fetch, url = SOLON, patience = 15_000 } = {}) {
    Object.assign(this, { fetch: fetchImpl, url, patience });
  }

  async #call(name, args) {
    let r;
    try {
      r = await this.fetch(this.url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        redirect: "error",
        signal: AbortSignal.timeout(this.patience),
      });
    } catch {
      throw new Error("Solon, where the law is looked up, does not answer. Say so; do not answer from memory as if you had read it");
    }
    const out = await r.json().catch(() => null);
    const text = out?.result?.content?.find((c) => c.type === "text")?.text;
    if (!r.ok || out?.error || out?.result?.isError || !text) throw new Error(`Solon could not answer: ${clean(out?.error?.message || text || r.status).slice(0, 300)}`);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Solon answered in a way that is not understood");
    }
  }

  /** Provisions in force that speak of every idea, the fundamental act first. */
  async search({ ideas, places, title } = {}) {
    const wanted = (Array.isArray(ideas) ? ideas : []).map((i) => words(Array.isArray(i) ? i : [i], 8, 60)).filter((i) => i.length).slice(0, 5);
    if (!wanted.length) throw new Error('say what to look for: ideas, each a list of the law\'s own words for it, such as [["Miete","Mietzins"],["Erhöhung","erhöhen"]]');
    const where = words(places, 10, 40).map((p) => p.toLowerCase());
    if (!where.length || !where.every((p) => PLACE.test(p))) throw new Error('say whose law: places, such as ["ch","zh"] for Zürich. If you do not know where they are, ask them');
    const { hits = [] } = await this.#call("law_search", { ideas: wanted, authorities: where, ...(words([title], 1, 80).length ? { title: words([title], 1, 80)[0] } : {}), limit: 8 });
    if (!hits.length) return { none: "Solon holds nothing in force with these words there. Try the law's own words in its own language, or fewer ideas; if there is still nothing, say that you found nothing, not that there is no such law" };
    return {
      found: hits.map((h) => ({ act: h.act, path: h.path, whose: h.authorityName, title: clean(h.title), number: h.number, article: clean(h.heading), excerpt: clean(h.excerpt), url: h.solonUrl })),
      note: "These are excerpts. Read an article with do read before you say what it says.",
    };
  }

  /** One provision, whole, as in force today. */
  async read({ act, path } = {}) {
    if (!/^[\w-]{1,80}$/.test(String(act ?? "")) || !/^[\w.-]{1,120}$/.test(String(path ?? ""))) throw new Error("act and path come from a search: search first");
    const p = await this.#call("law_read_provision", { act: String(act), path: String(path) });
    const text = clean(p.text);
    if (!text) throw new Error("Solon holds this article without its text; give the address and say so");
    return {
      article: clean(p.heading), text: text.slice(0, TEXT), language: p.lang, inForceSince: p.inForceFrom, url: p.solonUrl, official: p.sourceUrl,
      ...(text.length > TEXT ? { cut: "only the first part of the article" } : {}),
      note: "Say what it means for them in plain words, name the article and give url. Say what else it depends on. You are no lawyer: with a deadline or much at stake, they should ask one.",
    };
  }
}
