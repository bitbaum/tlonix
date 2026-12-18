import { ChainExhaustedError, type Link, type transcribe } from "@bitbaum/ai-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLimits } from "@/lib/limits";
import { MAX_AUDIO_BYTES, handleTranscribe, type TranscribeDeps } from "./transcribe";

type Transcribe = typeof transcribe;
const LINK = { provider: "groq", model: "speech-test" } as unknown as Link;

function setup(overrides: Partial<TranscribeDeps> = {}) {
  const heard: Parameters<Transcribe>[0][] = [];
  const deps: TranscribeDeps = {
    limits: createLimits({}),
    configured: true,
    transcribe: (async (options) => {
      heard.push(options);
      return { text: "  what is a rollback  ", id: "groq/speech-test", link: LINK, raw: null };
    }) as Transcribe,
    env: {},
    ...overrides,
  };
  return { deps, heard };
}

let visitor = 0;
function upload(
  fields: Record<string, string | Blob>,
  from = `203.0.113.${++visitor % 250}`,
  headers: Record<string, string> = {},
) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return new Request("http://localhost/api/transcribe", {
    method: "POST",
    headers: { "x-forwarded-for": from, ...headers },
    body: form,
  });
}
const audio = (bytes = 2_000) => new Blob([new Uint8Array(bytes)], { type: "audio/webm" });

const info = vi.spyOn(console, "info").mockImplementation(() => {});
afterEach(() => info.mockClear());

describe("POST /api/transcribe", () => {
  it("returns the words that were said, trimmed, and passes the language on", async () => {
    const { deps, heard } = setup();
    const res = await handleTranscribe(upload({ audio: audio(), locale: "de-CH" }), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ text: "what is a rollback" });
    expect(heard[0]?.language).toBe("de-CH");
    expect(heard[0]?.audio.size).toBe(2_000);
    expect(heard[0]?.app).toBe("tlonix");
  });

  it("logs which model answered and never the words", async () => {
    const { deps } = setup();
    await handleTranscribe(upload({ audio: audio() }), deps);
    expect(JSON.stringify(info.mock.calls)).toContain("groq/speech-test");
    expect(JSON.stringify(info.mock.calls)).not.toContain("rollback");
  });

  it("refuses a request with no recording, and one that is too large", async () => {
    const { deps, heard } = setup();
    expect((await handleTranscribe(upload({ locale: "en" }), deps)).status).toBe(400);
    expect((await handleTranscribe(upload({ audio: "not a file" }), deps)).status).toBe(400);
    expect((await handleTranscribe(upload({ audio: audio(0) }), deps)).status).toBe(400);
    const big = await handleTranscribe(upload({ audio: audio(MAX_AUDIO_BYTES + 1) }), deps);
    expect(big.status).toBe(413);
    expect(heard).toHaveLength(0);
  });

  it("says it is not configured when this deployment has no speech model", async () => {
    const { deps } = setup({ configured: false });
    const res = await handleTranscribe(upload({ audio: audio() }), deps);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
  });

  it("says busy when no speech model answers", async () => {
    const { deps } = setup({
      transcribe: (async () => {
        throw new ChainExhaustedError([]);
      }) as Transcribe,
    });
    const res = await handleTranscribe(upload({ audio: audio() }), deps);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "busy" });
  });

  it("refuses a recording sent from another site's page", async () => {
    const { deps, heard } = setup();
    const res = await handleTranscribe(
      upload({ audio: audio() }, undefined, { "sec-fetch-site": "cross-site" }),
      deps,
    );
    expect(res.status).toBe(403);
    expect(heard).toHaveLength(0);
  });

  it("limits one visitor to six takes a minute", async () => {
    const { deps } = setup();
    const from = "198.51.100.50";
    for (let i = 0; i < 6; i++) {
      expect((await handleTranscribe(upload({ audio: audio() }, from), deps)).status).toBe(200);
    }
    expect((await handleTranscribe(upload({ audio: audio() }, from), deps)).status).toBe(429);
  });
});
