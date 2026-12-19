// Speech to text on this machine: the window records, whisper.cpp listens.
// Nothing leaves the computer. Without a model file the microphone says so
// in words (chatkit shows the error) instead of pretending.

import { execFile } from "node:child_process";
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

export async function transcribe(audio, { model, workDir, language = process.env.TLONIX_GUIDE_VOICE_LANGUAGE || "auto" }) {
  if (!model) throw Object.assign(new Error("Speaking is coming: no speech model is installed yet. Type for now."), { status: 503 });
  await mkdir(workDir, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const src = join(workDir, `${id}.in`);
  const wav = join(workDir, `${id}.wav`);
  try {
    await writeFile(src, audio, { mode: 0o600 });
    await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", src, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
    // One thread per physical core: whisper.cpp gets slower, not faster, on
    // hyperthreads (measured: 4 threads 1.3 s, 8 threads 3.5 s on a 4-core laptop).
    const threads = String(Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2))));
    const out = await exec(process.env.TLONIX_GUIDE_WHISPER || "whisper-cli", ["-m", model, "-f", wav, "-l", language, "-nt", "-np", "-t", threads]);
    return out.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  } finally {
    await rm(src, { force: true });
    await rm(wav, { force: true });
  }
}
