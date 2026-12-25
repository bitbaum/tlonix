// Past conversations with Virgil: one file each, in the person's own state
// folder, readable by them alone. They never leave this computer. Pictures
// and files are remembered by name only.
//
// A conversation is a tree, as people know it from ChatGPT: a question asked
// again in other words, or an answer tried again, stands beside the first one
// and takes nothing away. Each message names the one before it (`parent`);
// `head` is the last one of the way that is open.

import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deriveTitle } from "../shared/title.mjs";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_MESSAGES = 1000;

/** What the person calls it stays as they wrote it; the list shortens what is too wide. */
const named = (text) => String(text || "").replace(/\s+/g, " ").trim().slice(0, 200).trim() || "New chat";

/** Without capitals and accents: "zurich" finds "Zürich". */
const plain = (text) => String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const missing = () => Object.assign(new Error("no such message"), { status: 404 });

/** One from before there were versions: each message follows the last. */
function grown(c) {
  if (!c || c.head !== undefined) return c;
  const seen = new Map();
  const messages = c.messages.map((m) => {
    const n = seen.get(m.id) || 0; // "Try again" once kept a thing twice
    seen.set(m.id, n + 1);
    return n ? { ...m, id: `${m.id}-${n}` } : { ...m };
  });
  messages.forEach((m, i) => (m.parent = messages[i - 1]?.id ?? null));
  return { ...c, messages, head: messages.at(-1)?.id ?? null };
}

/** The messages from the first to this one. */
export function way(c, head = c?.head) {
  const byId = new Map((c?.messages || []).map((m) => [m.id, m]));
  const out = [];
  for (let m = byId.get(head); m && out.length <= byId.size; m = byId.get(m.parent)) out.unshift(m);
  return out;
}

export class Chats {
  constructor(dir) {
    this.dir = dir;
    this.lane = Promise.resolve();
  }
  file(id) {
    if (!ID.test(String(id))) throw Object.assign(new Error("no such conversation"), { status: 400 });
    return join(this.dir, `${id}.json`);
  }
  async get(id) {
    return await readFile(this.file(id), "utf8").then((t) => grown(JSON.parse(t))).catch((e) => {
      if (e.status) throw e;
      return null;
    });
  }
  async all() {
    const names = await readdir(this.dir).catch(() => []);
    const all = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => this.get(n.slice(0, -5)).catch(() => null)));
    return all.filter((c) => c?.id);
  }
  /** The conversations in which every one of these words was said, by either side. */
  async holding(query) {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return (await this.all()).filter((c) => {
      const said = plain([c.title, ...c.messages.map((m) => m.content)].join("\n"));
      return words.every((w) => said.includes(w));
    }).map((c) => c.id);
  }
  async list() {
    return (await this.all()).map(({ id, title, updatedAt, pinned }) => ({ id, title, updatedAt, ...(pinned ? { pinned } : {}) })).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }
  // One write at a time, and never half a file.
  write(fn) {
    const next = this.lane.then(fn);
    this.lane = next.catch(() => {});
    return next;
  }
  async put(c) {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const file = this.file(c.id);
    await writeFile(`${file}.new`, JSON.stringify(c), { mode: 0o600 });
    await rename(`${file}.new`, file);
  }
  /** As the window shows it: the open way, and how many versions each message has. */
  async view(id) {
    const c = await this.get(id);
    if (!c) return null;
    return {
      ...c,
      messages: way(c).map(({ parent, ...m }) => {
        const versions = c.messages.filter((x) => x.parent === parent && x.role === m.role).map((x) => x.id);
        return versions.length > 1 ? { ...m, versions } : m;
      }),
    };
  }
  /**
   * Remember one exchange: after the last message, or after the one named
   * (null: at the very beginning), beside what already follows it.
   */
  add(id, messages, after) {
    this.file(id);
    return this.write(async () => {
      const c = (await this.get(id)) || { id, title: deriveTitle(messages.find((m) => m.role === "user")?.content || "") ?? "New chat", messages: [], head: null };
      let parent = after === undefined || (after !== null && !c.messages.some((m) => m.id === after)) ? c.head : after;
      for (const m of messages) {
        c.messages.push({ ...m, parent });
        parent = m.id;
      }
      c.head = parent;
      // Too many: the open way stays, the other versions go first.
      if (c.messages.length > MAX_MESSAGES) {
        c.messages = way(c).slice(-MAX_MESSAGES);
        c.messages[0].parent = null;
      }
      c.updatedAt = new Date().toISOString();
      await this.put(c);
    });
  }
  /** Opens another version: this message, and the newest that follows it. */
  open(id, message) {
    this.file(id);
    return this.write(async () => {
      const c = await this.get(id);
      let at = c?.messages.find((m) => m.id === message);
      if (!at) throw missing();
      for (let next = at; next; next = c.messages.findLast((m) => m.parent === at.id)) at = next;
      c.head = at.id;
      await this.put(c);
      return at.id;
    });
  }
  name(id, title) {
    this.file(id);
    return this.write(async () => {
      const c = await this.get(id);
      if (c) await this.put({ ...c, title: named(title) });
    });
  }
  /** Kept at the top of the list, or not any more. */
  pin(id, pinned) {
    this.file(id);
    return this.write(async () => {
      const c = await this.get(id);
      if (!c) throw missing();
      await this.put({ ...c, pinned: pinned === true });
    });
  }
  remove(id) {
    const file = this.file(id);
    return this.write(() => rm(file, { force: true }));
  }
}

/** What was said before, for a model that was not there: the newest of it, as much as fits. */
export function before(messages, limit = 5000, each = 800) {
  const lines = [];
  let size = 0;
  for (const m of (messages || []).toReversed()) {
    const line = `${m.role === "user" ? "Person" : "You"}: ${String(m.content).slice(0, each)}`;
    if (size + line.length > limit) break;
    size += line.length;
    lines.unshift(line);
  }
  return lines.length ? `(Earlier in this conversation:\n${lines.join("\n")}\n)\n\n` : "";
}

/** The same for a model that takes the messages themselves: whole ones, beginning with the person. */
export function past(messages, limit) {
  const out = [];
  let size = 0;
  for (const { role, content } of (messages || []).toReversed()) {
    size += String(content).length;
    if (size > limit) break;
    if (content) out.unshift({ role, content: String(content) });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}
