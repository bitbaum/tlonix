// The Claude Code CLI as a provider: one warm, headless session that speaks
// stream-json both ways, with every built-in tool removed and one MCP server
// (the catalogue's tools) added. It is started before the person finishes
// typing, so the first word arrives without the cost of a cold start.
//
// What it can touch: the catalogue tools, and its own search of the web.
// --tools leaves that one built-in and no other (no shell, files, pages), --disallowedTools names them again in case a
// default changes, --strict-mcp-config ignores every other MCP server,
// --setting-sources "" ignores the person's own settings and hooks, and the
// system prompt replaces Claude Code's (no CLAUDE.md, no memory).

import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createInterface } from "node:readline";
import { anthropicContent } from "./attachments.mjs";
import { TOOLS } from "./tools.mjs";

const BUILTINS = ["Bash", "BashOutput", "KillShell", "Edit", "MultiEdit", "Write", "Read", "Glob", "Grep", "LS", "NotebookEdit", "NotebookRead", "WebFetch", "Task", "Agent", "TodoWrite", "ExitPlanMode", "SlashCommand", "Skill", "PowerShell", "Monitor"];

const SEARCH = "WebSearch";

export class ClaudeCli {
  constructor({ command = "claude", model, systemPrompt, mcp, workDir, log = () => {}, maxTurns = 16, recall = () => "" }) {
    Object.assign(this, { command, model, systemPrompt, mcp, workDir, log, maxTurns, recall });
    this.served = null;
    this.proc = null;
    this.turn = null;
    this.turns = 0;
    this.idleTimer = null;
  }

  args() {
    const server = { command: process.execPath, args: [this.mcp.script], env: this.mcp.env };
    // It searches with its own maker; pages are read by the guide (web.mjs).
    const allowed = [...TOOLS.filter((t) => t.name !== "search_web").map((t) => `mcp__virgil__${t.name}`), SEARCH];
    const a = [
      "-p",
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--system-prompt", this.systemPrompt,
      "--tools", SEARCH,
      "--strict-mcp-config",
      "--mcp-config", JSON.stringify({ mcpServers: { virgil: server } }),
      "--allowedTools", allowed.join(","),
      "--disallowedTools", [...BUILTINS, "mcp__virgil__search_web"].join(","),
      "--setting-sources", "",
      "--permission-prompts", "none",
      "--no-session-persistence",
    ];
    if (this.model) a.push("--model", this.model);
    return a;
  }

  warm() {
    if (this.proc) return;
    mkdirSync(this.workDir, { recursive: true });
    const started = Date.now();
    const proc = spawn(this.command, this.args(), { cwd: this.workDir, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" } });
    this.proc = proc;
    this.turns = 0;
    createInterface({ input: proc.stdout }).on("line", (line) => this.onLine(line));
    let err = "";
    proc.stderr.on("data", (b) => (err = (err + b).slice(-2000)));
    proc.on("exit", (code) => {
      this.log(`model session ended (${code})${err ? `: ${err.trim().split("\n").at(-1)}` : ""}`);
      if (this.proc === proc) this.proc = null;
      if (this.turn) {
        this.turn.reject(new Error(err.trim().split("\n").at(-1) || "the model stopped"));
        this.turn = null;
      }
    });
    proc.on("error", (e) => this.log(`model: ${e.message}`));
    this.log(`model session starting (${Date.now() - started} ms to spawn)`);
  }

  onLine(line) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === "system" && ev.model) this.served = ev.model;
    const t = this.turn;
    if (!t) return;
    if (ev.type === "stream_event") {
      const d = ev.event?.delta;
      if (ev.event?.type === "content_block_delta" && d?.type === "text_delta") {
        if (!t.firstToken) t.firstToken = Date.now() - t.at;
        t.on({ type: "text", text: d.text });
      }
    } else if (ev.type === "assistant") {
      for (const c of ev.message?.content || []) if (c.type === "tool_use") {
        if (c.name === SEARCH) t.searches.add(c.id);
        t.on({ type: "tool", name: c.name === SEARCH ? "search_web" : c.name.replace(/^mcp__virgil__/, ""), input: c.input });
      }
    } else if (ev.type === "user") {
      // What its own search returned: those addresses may be read (web.mjs).
      // Only from the list of results: the text beside it repeats the question.
      const results = Array.isArray(ev.tool_use_result?.results) ? ev.tool_use_result.results : [];
      for (const c of [ev.message?.content].flat()) if (c?.type === "tool_result" && t.searches.has(c.tool_use_id)) t.on({ type: "found", urls: results.flatMap((r) => (Array.isArray(r?.content) ? r.content : [])).map((x) => x.url) });
    } else if (ev.type === "result") {
      this.turn = null;
      t.resolve({ ok: !ev.is_error, model: this.served, text: ev.result, firstToken: t.firstToken, ms: Date.now() - t.at, error: ev.is_error ? ev.result || ev.subtype : undefined });
    }
  }

  /** One turn. onEvent gets {type:"text"|"tool"}; resolves when the model is done. */
  ask(text, onEvent, attachments = [], beside = "") {
    if (this.turn) return Promise.reject(new Error("still answering"));
    if (this.turns >= this.maxTurns) this.stop();
    this.warm();
    const said = this.recall(this.turns === 0) + text + beside;
    this.turns++;
    clearTimeout(this.idleTimer);
    return new Promise((resolve, reject) => {
      this.turn = { at: Date.now(), on: onEvent, resolve, reject, firstToken: null, searches: new Set() };
      this.proc.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: [anthropicContent(said, attachments)].flat().map((c) => (typeof c === "string" ? { type: "text", text: c } : c)) } }) + "\n");
    }).finally(() => {
      // A session left idle for long is let go; the next window warms a new one.
      this.idleTimer = setTimeout(() => this.stop(), 15 * 60 * 1000);
      this.idleTimer.unref?.();
    });
  }

  /** Stop the current answer (and the session; the next ask starts a fresh one). */
  stop() {
    const p = this.proc;
    this.proc = null;
    if (this.turn) {
      this.turn.resolve({ ok: false, stopped: true });
      this.turn = null;
    }
    p?.kill("SIGTERM");
  }
}
