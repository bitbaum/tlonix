import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { homedir, userInfo } from "node:os";
import { createInterface } from "node:readline";
import { withTextFiles } from "./attachments.mjs";
import { classify } from "./outof.mjs";

function subscriptionEnv() {
  const { OPENAI_API_KEY, CODEX_API_KEY, OPENAI_BASE_URL, ...env } = process.env;
  return { ...env, PATH: [env.PATH, join(homedir(), ".local/bin"), join(homedir(), ".nix-profile/bin"), join("/etc/profiles/per-user", userInfo().username, "bin")].filter(Boolean).join(delimiter) };
}

/** Uses Codex's own sign-in check. Neither the status nor its output is stored. */
export function codexSignedIn(command, cwd) {
  return new Promise((resolve) => {
    execFile(command, ["login", "status"], { cwd, env: subscriptionEnv(), timeout: 5000 }, (error, stdout, stderr) => {
      resolve(!error && /^logged in using chatgpt\s*$/im.test(stdout + "\n" + stderr));
    });
  });
}

export class CodexCli {
  constructor({ command = "codex", workDir, recall = () => "" }) {
    Object.assign(this, { command, workDir, recall, checked: null });
    this.auth = "subscription";
  }

  async available() {
    if (!this.checked || this.checked.until <= Date.now()) {
      // A neutral directory keeps the service's launch directory out of config discovery.
      const dir = await mkdir(this.workDir, { recursive: true, mode: 0o700 }).then(() => mkdtemp(join(this.workDir, "status-")));
      const result = codexSignedIn(this.command, dir).finally(() => rm(dir, { recursive: true, force: true }));
      this.checked = { result, until: Date.now() + 30_000 };
    }
    return this.checked.result;
  }

  warm() {}

  stop() {
    this.turn?.abort();
  }

  async ask(text, onEvent, attachments = [], beside = "") {
    const ctl = new AbortController();
    this.turn = ctl;
    const at = Date.now();
    let dir;
    try {
      await mkdir(this.workDir, { recursive: true, mode: 0o700 });
      dir = await mkdtemp(join(this.workDir, "answer-"));
      if (ctl.signal.aborted) return { ok: false, stopped: true };
      const args = [
        "-a", "never", "exec", "--json", "--color", "never", "--ephemeral", "--ignore-user-config", "--ignore-rules",
        "--sandbox", "read-only", "--skip-git-repo-check",
        "-c", 'forced_login_method="chatgpt"', "-c", 'model_provider="openai"', "-c", 'web_search="disabled"',
        "-c", "mcp_servers={}", "-c", "plugins={}",
        "--disable", "shell_tool", "--disable", "apps", "--disable", "hooks",
        "--disable", "view_image", "--disable", "multi_agent", "--disable", "multi_agent_v2",
        "-",
      ];
      const prompt = [
        "You are answering a question for Virgil, the Tlonix desktop guide. You have no Virgil tools. Do not claim to have inspected or changed the computer. If the person asks for a change that has not already happened, explain that you can offer guidance here. Answer briefly in the person's language.",
        this.recall(true), text, beside,
        ...(attachments.some((a) => a.kind !== "text") ? ["Some attachments were unavailable to you. Say so if relevant."] : []),
      ].filter(Boolean).join("\n\n");
      return await new Promise((resolve, reject) => {
        const proc = spawn(this.command, args, { cwd: dir, env: subscriptionEnv(), stdio: ["pipe", "pipe", "pipe"], signal: ctl.signal, timeout: 180_000 });
        let model, answer, firstToken, error, code, stderr = "", completed = false;
        proc.stderr.on("data", (chunk) => (stderr = (stderr + chunk).slice(-6000)));
        createInterface({ input: proc.stdout }).on("line", (line) => {
          let ev;
          try { ev = JSON.parse(line); } catch { return; }
          const reported = ev.model ?? ev.thread?.model ?? ev.turn?.model ?? ev.metadata?.model;
          if (typeof reported === "string" && reported) model = reported;
          if (ev.type === "item.completed" && ev.item?.type === "agent_message") {
            answer = ev.item.text;
            firstToken ??= Date.now() - at;
          }
          if (ev.type === "error" || ev.type === "turn.failed") {
            const next = ev.error?.message ?? ev.message;
            const nextCode = ev.error?.codex_error_info ?? ev.error?.code;
            if (next && (!error || classify({ error, code }).kind === "other" || classify({ error: next, code: nextCode }).kind !== "other")) {
              error = next;
              code = nextCode;
            }
          }
          if (ev.type === "turn.completed") completed = true;
        });
        proc.on("error", reject);
        proc.on("close", (exit) => {
          if (ctl.signal.aborted) return resolve({ ok: false, stopped: true });
          if (exit !== 0 || !completed || typeof answer !== "string" || !answer.trim())
            return resolve({ ok: false, error: error ?? "Codex did not complete", code, detail: stderr.trim() });
          onEvent({ type: "text", text: answer });
          resolve({ ok: true, model, text: answer, firstToken, ms: Date.now() - at });
        });
        proc.stdin.on("error", () => {});
        proc.stdin.end(withTextFiles(prompt, attachments));
      });
    } catch (error) {
      return ctl.signal.aborted ? { ok: false, stopped: true } : { ok: false, error: error.message };
    } finally {
      if (this.turn === ctl) this.turn = null;
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
