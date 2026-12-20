import {
  ChainExhaustedError,
  SpendLimitError,
  StreamInterrupted,
  completeStream,
  type ChatMessage,
  type Link,
} from "@bitbaum/ai-kit";
import { sseResponse } from "@bitbaum/ai-kit/sse";
import { z } from "zod";
import { AI_APP, aiCooldown, aiHealth, askLinks } from "@/lib/ai";
import {
  MAX_QUESTION,
  ground,
  restingAnswer,
  retrievalQuery,
  systemPrompt,
  trimHistory,
  unknownAnswer,
} from "@/lib/ask/prompt";
import type { AskEvent, AskMode, Citations } from "@/lib/ask/protocol";
import { passagesForRoute, search as defaultSearch, type Search } from "@/lib/ask/retrieve";
import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { visitorKey } from "@/lib/visitor";

/**
 * POST /api/ask — a question for the guide, answered from the site's own pages.
 *
 *   {question, history?}  ->  a stream of events (text/event-stream):
 *     {type:"meta", mode, citations}   once, before the first text
 *     {type:"text", text}              the answer, as it is written
 *     {type:"done", mode}              the end
 *     {type:"error", error}            instead of done, when it broke midway
 *
 * `mode` says who is speaking: "answer" (a model, reading the passages named
 * in `citations`), "unknown" (no page matches; nobody is asked to guess) or
 * "resting" (the day's allowance is spent or no model answered; the matching
 * pages are handed over instead). Only "answer" costs anything.
 *
 * With `Accept: application/json` the same comes back in one piece:
 * {mode, answer, citations}.
 *
 * Nothing is stored and nothing a visitor typed is logged: one line says how
 * the turn ended, and ai-kit's usage log says which model was called.
 */
/** Enough for a full answer, and for a reasoning model's thinking before it. */
export const MAX_ANSWER_TOKENS = 700;

const Body = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION),
  route: z.string().max(200).optional(),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8_000) }))
    .max(40)
    .optional(),
});

export interface AskDeps {
  limits: Limits;
  search: Search;
  /** The models that may answer; empty when this deployment holds no key. */
  links: Link[];
  stream: typeof completeStream;
  env: Record<string, string | undefined>;
}

export function defaultAskDeps(): AskDeps {
  return {
    limits: defaultLimits,
    search: defaultSearch,
    links: askLinks(process.env),
    stream: completeStream,
    env: process.env,
  };
}

const wantsJson = (request: Request) => {
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("application/json") && !accept.includes("text/event-stream");
};

export async function handleAsk(request: Request, deps: AskDeps): Promise<Response> {
  if (!fromThisSite(request, deps.env)) return forbidden();
  const visitor = visitorKey(request);
  const burst = deps.limits.askBurst.check(`ask:${visitor}`);
  if (!burst.allowed) return tooMany(burst);

  const parsed = Body.safeParse(await readJson(request, 64_000));
  if (!parsed.success) return json({ error: "bad_request" }, 400);
  const { question, route } = parsed.data;
  const history = trimHistory(parsed.data.history);

  // Finding the passages is free, so it happens before any allowance is
  // checked: whatever stops the model, the visitor still gets the pages.
  let hits = deps.search(retrievalQuery(question, history), 5);
  if (hits.length === 0 && route) {
    hits = passagesForRoute(route, 3);
  } else if (hits.length > 0 && hits.length < 3 && route) {
    const seenIds = new Set(hits.map((h) => h.id));
    for (const extra of passagesForRoute(route, 2)) {
      if (!seenIds.has(extra.id) && hits.length < 5) {
        hits.push(extra);
        seenIds.add(extra.id);
      }
    }
  }
  const grounding = ground(hits);

  let mode: AskMode = "answer";
  if (hits.length === 0) mode = "unknown";
  else if (deps.links.length === 0) mode = "resting";
  else {
    const daily = deps.limits.askDaily.check(`ask-day:${visitor}`);
    // One visitor's day is spent: they rest, the guide does not.
    if (!daily.allowed) mode = "resting";
    else if (!deps.limits.askGlobal.check("ask:all").allowed) mode = "resting";
  }

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(grounding) },
    ...history,
    { role: "user", content: question },
  ];

  async function run(emit: (event: AskEvent) => void, signal: AbortSignal): Promise<void> {
    const rest = () => {
      emit({ type: "meta", mode: "resting", citations: {} });
      emit({ type: "text", text: restingAnswer(hits) });
      emit({ type: "done", mode: "resting" });
      console.info("[ask] resting");
    };
    if (mode === "unknown") {
      emit({ type: "meta", mode, citations: {} });
      emit({ type: "text", text: unknownAnswer() });
      emit({ type: "done", mode });
      console.info("[ask] unknown");
      return;
    }
    if (mode === "resting") return rest();

    // The model is announced with its first word, not before: until then
    // another speaker (resting) may still have to take the turn.
    let written = false;
    try {
      let servedBy = "";
      for await (const delta of deps.stream({
        messages,
        chain: aiCooldown.filter(deps.links),
        onLinkFailure: aiCooldown.record,
        health: aiHealth,
        env: deps.env,
        app: AI_APP,
        feature: "ask",
        maxTokens: MAX_ANSWER_TOKENS,
        temperature: 0.2,
        timeoutMs: 30_000,
        firstTokenMs: 8_000,
        signal,
      })) {
        if (delta.type === "text") {
          if (!written) emit({ type: "meta", mode: "answer", citations: grounding.citations });
          written = true;
          emit({ type: "text", text: delta.text });
        } else if (delta.type === "end") servedBy = delta.id;
      }
      if (!written) return rest();
      emit({ type: "done", mode: "answer" });
      console.info(`[ask] answered by ${servedBy || "a model"}`);
    } catch (error) {
      if (signal.aborted) return; // the visitor left or pressed Stop
      if (error instanceof StreamInterrupted || written) {
        console.error("[ask] interrupted");
        emit({ type: "error", error: "interrupted" });
        return;
      }
      if (error instanceof ChainExhaustedError || error instanceof SpendLimitError) return rest();
      throw error;
    }
  }

  if (wantsJson(request)) {
    let answer = "";
    let last: AskMode = mode;
    let citations: Citations = {};
    let failed = false;
    try {
      await run((event) => {
        if (event.type === "meta") {
          last = event.mode;
          citations = event.citations;
          answer = "";
        } else if (event.type === "text") answer += event.text;
        else if (event.type === "error") failed = true;
      }, request.signal);
    } catch {
      failed = true;
    }
    if (failed) return json({ error: "failed" }, 502);
    return json({ mode: last, answer, citations });
  }

  return sseResponse<AskEvent>(run, {
    signal: request.signal,
    onError: () => {
      console.error("[ask] failed");
      return { type: "error", error: "failed" };
    },
  });
}
