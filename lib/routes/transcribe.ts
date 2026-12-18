import {
  ChainExhaustedError,
  looksLikeSilence,
  speechChain,
  speechConfigured,
  transcribe,
} from "@bitbaum/ai-kit";
import { AI_APP, aiHealth } from "@/lib/ai";
import { forbidden, fromThisSite, json } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { visitorKey } from "@/lib/visitor";

/**
 * POST /api/transcribe — the server leg of the microphone in the Ask panel
 * (@bitbaum/chatkit's Composer): multipart {audio, locale} -> {text}.
 *
 * The recording goes to the speech model and nowhere else. It is not stored,
 * and nothing about it is logged but which model answered. The words come
 * back into the box, where the visitor can change them before asking.
 */
/** A take is cut at a minute in the browser; this is the server's own ceiling. */
export const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

export interface TranscribeDeps {
  limits: Limits;
  configured: boolean;
  transcribe: typeof transcribe;
  env: Record<string, string | undefined>;
}

export function defaultTranscribeDeps(): TranscribeDeps {
  return {
    limits: defaultLimits,
    configured: speechConfigured(process.env),
    transcribe,
    env: process.env,
  };
}

export async function handleTranscribe(request: Request, deps: TranscribeDeps): Promise<Response> {
  if (!fromThisSite(request, deps.env)) return forbidden();
  const visitor = visitorKey(request);
  const burst = deps.limits.transcribeBurst.check(`transcribe:${visitor}`);
  if (!burst.allowed) return tooMany(burst);
  if (!deps.configured) return json({ error: "not_configured" }, 503);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_AUDIO_BYTES + 4_096) {
    return json({ error: "too_large" }, 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return json({ error: "bad_request" }, 400);
  if (audio.size > MAX_AUDIO_BYTES) return json({ error: "too_large" }, 413);

  const daily = deps.limits.transcribeDaily.check(`transcribe-day:${visitor}`);
  if (!daily.allowed) return tooMany(daily);
  if (!deps.limits.transcribeGlobal.check("transcribe:all").allowed) {
    return json({ error: "busy" }, 503);
  }

  try {
    const result = await deps.transcribe({
      audio,
      filename: "dictation.webm",
      language: String(form.get("locale") ?? "") || undefined,
      chain: speechChain(),
      env: deps.env,
      health: aiHealth,
      app: AI_APP,
      feature: "ask-voice",
      timeoutMs: 20_000,
      signal: request.signal,
    });
    console.info(`[transcribe] served by ${result.id}`);
    const said = result.text.trim();
    return json({ text: looksLikeSilence(said) ? "" : said });
  } catch (error) {
    if (error instanceof ChainExhaustedError) return json({ error: "busy" }, 503);
    throw error;
  }
}
