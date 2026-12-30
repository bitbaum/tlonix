// Sound into the shape a speech model takes, and whisper.cpp, which hears the
// languages the quicker models do not. Which of them listens: speech.mjs.

import { execFile, spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

function exec(cmd, args, timeout = 30000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split("\n").slice(-2).join(" ")));
      else resolve(String(stdout));
    });
  });
}

// One thread per physical core: speech models get slower, not faster, on
// hyperthreads (measured: 4 threads 1.3 s, 8 threads 3.5 s on a 4-core laptop).
export const threads = () => String(Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2))));

/** A recording as 16 kHz mono s16le, without touching the disk. */
export function toPcm(audio) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1"]);
    const out = [];
    let said = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (said += d));
    p.stdin.on("error", () => {});
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(said.trim().split("\n").pop() || `ffmpeg ended (${code})`))));
    p.stdin.end(audio);
  });
}

export async function transcribe(audio, { model, workDir, language = process.env.TLONIX_GUIDE_VOICE_LANGUAGE || "auto" }) {
  await mkdir(workDir, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const src = join(workDir, `${id}.in`);
  const wav = join(workDir, `${id}.wav`);
  try {
    await writeFile(src, audio, { mode: 0o600 });
    await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", src, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
    const out = await exec(process.env.TLONIX_GUIDE_WHISPER || "whisper-cli", ["-m", model, "-f", wav, "-l", language, "-nt", "-np", "-t", threads()]);
    return out.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  } finally {
    await rm(src, { force: true });
    await rm(wav, { force: true });
  }
}
