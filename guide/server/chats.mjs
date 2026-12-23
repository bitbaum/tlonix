// Past conversations with Virgil: one file each, in the person's own state
// folder, readable by them alone. They never leave this computer. Pictures
// and files are remembered by name only.

import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TITLE = 48;
const MAX_MESSAGES = 400;

const titleOf = (text) => {
  const line = String(text || "").replace(/\s+/g, " ").trim();
  if (line.length <= TITLE) return line || "New chat";
  return `${line.slice(0, TITLE).replace(/\s+\S*$/, "")}…`;
};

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
    return await readFile(this.file(id), "utf8").then(JSON.parse).catch((e) => {
      if (e.status) throw e;
      return null;
    });
  }
  async list() {
    const names = await readdir(this.dir).catch(() => []);
    const all = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => this.get(n.slice(0, -5)).catch(() => null)));
    return all.filter((c) => c?.id).map(({ id, title, updatedAt }) => ({ id, title, updatedAt })).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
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
  /** Remember one exchange. */
  add(id, messages) {
    this.file(id);
    return this.write(async () => {
      const c = (await this.get(id)) || { id, title: titleOf(messages.find((m) => m.role === "user")?.content), messages: [] };
      c.messages = [...c.messages, ...messages].slice(-MAX_MESSAGES);
      c.updatedAt = new Date().toISOString();
      await this.put(c);
    });
  }
  name(id, title) {
    this.file(id);
    return this.write(async () => {
      const c = await this.get(id);
      if (c) await this.put({ ...c, title: titleOf(title) });
    });
  }
  remove(id) {
    const file = this.file(id);
    return this.write(() => rm(file, { force: true }));
  }
}

/** What was said before, for a model that was not there: the last of it, short. */
export function before(conversation, limit = 5000) {
  const lines = [];
  let size = 0;
  for (const m of (conversation?.messages || []).toReversed()) {
    const line = `${m.role === "user" ? "Person" : "You"}: ${String(m.content).slice(0, 800)}`;
    if (size + line.length > limit) break;
    size += line.length;
    lines.unshift(line);
  }
  return lines.length ? `(Earlier in this conversation:\n${lines.join("\n")}\n)\n\n` : "";
}
