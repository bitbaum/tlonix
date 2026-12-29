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

import { claudePlanWord } from "@bitbaum/ai-kit/market";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createInterface } from "node:readline";
import { anthropicContent, anthropicLook } from "./attachments.mjs";
import { LOOK } from "./limits.mjs";
import { TOOLS } from "./tools.mjs";
import { anthropicUse, plus } from "./used.mjs";

const BUILTINS = ["Bash", "BashOutput", "KillShell", "Edit", "MultiEdit", "Write", "Read", "Glob", "Grep", "LS", "NotebookEdit", "NotebookRead", "WebFetch", "Task", "Agent", "TodoWrite", "ExitPlanMode", "SlashCommand", "Skill", "PowerShell", "Monitor"];

const SEARCH = "WebSearch";

// A CLI plan is separate from BYOK. In particular a service's inherited
// Anthropic key or cloud-provider settings must never pay for this path.
function planEnv() {
  const {
    ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ANTHROPIC_BASE_URL, CLAUDE_CODE_OAUTH_TOKEN,
    CLAUDE_CODE_USE_BEDROCK, CLAUDE_CODE_USE_VERTEX, CLAUDE_CODE_USE_FOUNDRY,
    ...env
  } = process.env;
  return { ...env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
}


/**
 * The Claude plan this person's Claude Code is signed in with ("max_20x", "pro"),
 * or "" when there is none, or a key pays. Claude Code says it itself; nothing
 * is asked of a model, and nothing of the sign-in is read or kept here.
 */
export const claudePlan = (command = "claude") =>
  new Promise((resolve) =>
    execFile(command, ["auth", "status", "--json"], { timeout: 5000, env: planEnv() }, (_, out) => {
      try {
        const is = JSON.parse(out);
        resolve(is.loggedIn && is.authMethod === "claude.ai" ? (claudePlanWord(out) ?? "plan") : "");
      } catch {
        resolve("");
      }
    }).on("error", () => resolve("")),
  );

export class ClaudeCli {
  constructor({ command = "claude", model, systemPrompt, mcp, workDir, log = () => {}, maxTurns = 16, recall = () => "" }) {
    Object.assign(this, { command, model, systemPrompt, mcp, workDir, log, maxTurns, recall });
    this.served = null;
    this.proc = null;
    this.turn = null;
    this.turns = 0;
    this.idleTimer = null;
    this.eyes = null; // a second session, for one look (below)
    this.plan = null; // a Claude plan, not a key that pays for each answer
    this.paid = 0; // what this session has cost: Claude Code tells the sum, not the answer
  }

  args() {
    const server = { command: process.execPath, args: [this.mcp.script], env: { ...this.mcp.env, TLONIX_GUIDE_MCP_SESSION: this.mcpSession } };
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
    this.mcpSession = randomUUID();
    const proc = spawn(this.command, this.args(), { cwd: this.workDir, stdio: ["pipe", "pipe", "pipe"], env: planEnv() });
    this.proc = proc;
    this.turns = 0;
    this.paid = 0;
    this.served = null;
    this.plan = null;
    createInterface({ input: proc.stdout }).on("line", (line) => {
      if (this.proc === proc) this.onLine(line);
    });
    let err = "";
    proc.stderr.on("data", (b) => (err = (err + b).slice(-2000)));
    const ended = (detail) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.log(`model session ended: ${detail}`);
      const turn = this.turn;
      this.turn = null;
      turn?.reject(new Error(detail));
    };
    proc.on("close", (code) => ended(err.trim() || `Claude Code stopped (${code})`));
    proc.on("error", (e) => ended(e.message));
    proc.stdin.on("error", (e) => {
      // The process may close with a more informative diagnostic on stderr.
      if (e.code !== "EPIPE") ended(e.message);
    });
    this.log(`model session starting (${Date.now() - started} ms to spawn)`);
  }

  onLine(line) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === "system" && ev.subtype === "init") {
      this.served = ev.model ?? null;
      this.plan = ev.apiKeySource == null ? null : ev.apiKeySource === "none";
    }
    const t = this.turn;
    if (!t) return;
    // Each message as it stands, for an answer that is stopped before its bill.
    if (ev.type === "assistant" && ev.message?.usage) t.used.set(ev.message.id, ev.message.usage);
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
      const used = this.bill(ev, this.paid);
      this.paid = ev.total_cost_usd ?? this.paid;
      t.resolve({ ok: !ev.is_error, model: this.served, used, text: ev.result, firstToken: t.firstToken, ms: Date.now() - t.at, error: ev.is_error ? ev.result || ev.subtype : undefined, detail: ev.is_error && Array.isArray(ev.errors) ? ev.errors.join("\n") : undefined });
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
      this.turn = { at: Date.now(), on: onEvent, resolve, reject, firstToken: null, searches: new Set(), used: new Map() };
      this.proc.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: [anthropicContent(said, attachments)].flat().map((c) => (typeof c === "string" ? { type: "text", text: c } : c)) } }) + "\n");
    }).finally(() => {
      // A session left idle for long is let go; the next window warms a new one.
      this.idleTimer = setTimeout(() => this.stop(), 15 * 60 * 1000);
      this.idleTimer.unref?.();
    });
  }

  /** One result of Claude Code in our words. `before`: what the session had cost until then. */
  bill(ev, before = 0) {
    const u = anthropicUse(ev.usage, this.served);
    return u && { ...u, usd: Number.isFinite(ev.total_cost_usd) ? Math.max(0, ev.total_cost_usd - before) : u.usd, ...(this.plan ? { plan: true } : {}) };
  }

  /** Fresh eyes: one question about pictures, in a session of its own that knows nothing of the conversation and has no tools. */
  look({ system, text, images }) {
    const a = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--system-prompt", system, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--permission-prompts", "none", "--no-session-persistence"];
    const model = this.model || this.served;
    if (model) a.push("--model", model);
    return new Promise((resolve, reject) => {
      const p = (this.eyes = spawn(this.command, a, { cwd: this.workDir, stdio: ["pipe", "pipe", "ignore"], timeout: LOOK, env: planEnv() }));
      p.on("error", reject);
      p.on("exit", () => reject(new Error("the second look did not end")));
      createInterface({ input: p.stdout }).on("line", (line) => {
        let ev = null;
        try {
          ev = JSON.parse(line);
        } catch {}
        if (ev?.type !== "result") return;
        if (ev.is_error) reject(new Error(String(ev.result || ev.subtype).slice(0, 200)));
        else resolve({ text: ev.result, used: this.bill(ev) });
      });
      p.stdin.on("error", () => {});
      p.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content: anthropicLook(text, images) } }) + "\n");
    });
  }

  acceptsMcp(session) {
    return Boolean(this.turn && session && session === this.mcpSession);
  }

  /** Stop the current answer (and the session; the next ask starts a fresh one). */
  stop() {
    this.eyes?.kill("SIGTERM");
    const p = this.proc;
    this.proc = null;
    if (this.turn) {
      let used = null;
      for (const u of this.turn.used.values()) used = plus(used, anthropicUse(u, this.served));
      this.turn.resolve({ ok: false, stopped: true, model: this.served, used: used && { ...used, ...(this.plan ? { plan: true } : {}) } });
      this.turn = null;
    }
    p?.kill("SIGTERM");
  }
}
