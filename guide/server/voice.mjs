// Speech to text. By default whisper.cpp on this machine: nothing leaves the
// computer. An optional cloud provider (OpenAI-compatible transcription) is
// used only when the person set it; the key stays in the environment or the
// keyring, never in the window.

import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

function exec(cmd, args, timeout = 30000, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      if (signal?.aborted) reject(Object.assign(new Error("stopped"), { stopped: true }));
      else if (err) reject(new Error(String(stderr || err.message).trim().split("\n").slice(-2).join(" ")));
      else resolve(String(stdout));
    });
    signal?.addEventListener("abort", () => child.kill("SIGTERM"), { once: true });
  });
}

export function voiceReady(env = process.env) {
  return Boolean(env.TLONIX_GUIDE_WHISPER_MODEL || cloudConfig(env));
}

export function cloudConfig(env = process.env) {
  const url = env.TLONIX_GUIDE_VOICE_CLOUD_URL;
  let key = env.TLONIX_GUIDE_VOICE_CLOUD_KEY;
  if (!key && env.TLONIX_GUIDE_VOICE_CLOUD_KEY_FILE) {
    try {
      key = readFileSync(env.TLONIX_GUIDE_VOICE_CLOUD_KEY_FILE, "utf8").trim();
    } catch {
      key = "";
    }
  }
  if (!url || !key) return null;
  return { url, key, model: env.TLONIX_GUIDE_VOICE_CLOUD_MODEL || "whisper-1" };
}

async function transcribeLocal(audio, { model, workDir, language, signal }) {
  await mkdir(workDir, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const src = join(workDir, `${id}.in`);
  const wav = join(workDir, `${id}.wav`);
  try {
    await writeFile(src, audio, { mode: 0o600 });
    await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", src, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], 30000, signal);
    // One thread per physical core: whisper.cpp gets slower, not faster, on
    // hyperthreads (measured: 4 threads 1.3 s, 8 threads 3.5 s on a 4-core laptop).
    const threads = String(Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2))));
    const out = await exec(process.env.TLONIX_GUIDE_WHISPER || "whisper-cli", ["-m", model, "-f", wav, "-l", language, "-nt", "-np", "-t", threads], 30000, signal);
    return out.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  } finally {
    await rm(src, { force: true });
    await rm(wav, { force: true });
  }
}

async function transcribeCloud(audio, cloud, { language, signal }) {
  const body = new FormData();
  body.append("file", new Blob([audio], { type: "audio/webm" }), "speech.webm");
  body.append("model", cloud.model);
  if (language && language !== "auto") body.append("language", language);
  const res = await fetch(cloud.url, {
    method: "POST",
    headers: { authorization: `Bearer ${cloud.key}` },
    body,
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message || `the speech service answered ${res.status}`), { status: 502 });
  return String(data.text || "").trim();
}

export async function transcribe(audio, { model, workDir, language = process.env.TLONIX_GUIDE_VOICE_LANGUAGE || "auto", signal, env = process.env } = {}) {
  const cloud = cloudConfig(env);
  const preferCloud = env.TLONIX_GUIDE_VOICE_PROVIDER === "cloud";
  if (preferCloud && cloud) return transcribeCloud(audio, cloud, { language, signal });
  if (model) {
    try {
      return await transcribeLocal(audio, { model, workDir, language, signal });
    } catch (e) {
      if (e.stopped || !cloud) throw e;
    }
  }
  if (cloud) return transcribeCloud(audio, cloud, { language, signal });
  throw Object.assign(new Error("Speaking is coming: no speech model is installed yet. Type for now."), { status: 503 });
}
