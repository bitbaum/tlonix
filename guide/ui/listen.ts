// Listening for the speak shortcut: record until a pause, then hand the
// take to the same transcribe() the microphone button uses. The window
// shows listening, then thinking, then done. Stop and Esc throw the take away.

export type ListenHandle = { stop: () => void; cancel: () => void };

const MAX_MS = 15000;
const SILENCE_MS = 1100;
const MIN_SPEECH_MS = 400;

export async function startListen(opts: {
  onLevel?: (n: number) => void;
  onDone: (audio: Blob) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}): Promise<ListenHandle> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    opts.onError("The microphone is not available. Type instead, or allow the microphone.");
    return { stop() {}, cancel() {} };
  }

  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  src.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);

  let stopped = false;
  let heard = false;
  let speechAt = 0;
  let silentAt = 0;
  let raf = 0;
  const started = Date.now();

  const finish = (keep: boolean) => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
      if (!keep) return opts.onCancel();
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      if (!blob.size) return opts.onCancel();
      opts.onDone(blob);
    };
    try {
      if (rec.state !== "inactive") rec.stop();
      else rec.onstop?.(new Event("stop"));
    } catch {
      rec.onstop?.(new Event("stop"));
    }
  };

  const tick = () => {
    if (stopped) return;
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) {
      const n = (v - 128) / 128;
      sum += n * n;
    }
    const level = Math.min(1, Math.sqrt(sum / data.length) * 4);
    opts.onLevel?.(level);
    const now = Date.now();
    if (level > 0.08) {
      if (!heard) speechAt = now;
      heard = true;
      silentAt = 0;
    } else if (heard && !silentAt) silentAt = now;
    if (heard && silentAt && now - silentAt > SILENCE_MS && now - speechAt > MIN_SPEECH_MS) return finish(true);
    if (now - started > MAX_MS) return finish(heard);
    raf = requestAnimationFrame(tick);
  };

  rec.start(120);
  raf = requestAnimationFrame(tick);
  return {
    stop: () => finish(true),
    cancel: () => finish(false),
  };
}
