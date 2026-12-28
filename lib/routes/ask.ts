import {
  ChainExhaustedError,
  SpendLimitError,
  StreamInterrupted,
  chainFrom,
  completeStream,
  type ChatMessage,
  type ContentPart,
  type Link,
} from "@bitbaum/ai-kit";
import { byokChain, isByokConfig } from "@bitbaum/ai-kit/byok";
import { sseResponse } from "@bitbaum/ai-kit/sse";
import { z } from "zod";
import { AI_APP, aiCooldown, aiHealth, askLinks } from "@/lib/ai";
import {
  MAX_QUESTION,
  ground,
  groundPaper,
  hasWork,
  ownSilentAnswer,
  paperGoneAnswer,
  paperPrompt,
  restingAnswer,
  retrievalQuery,
  systemPrompt,
  trimHistory,
  unknownAnswer,
  type PaperSource,
} from "@/lib/ask/prompt";
import {
  MAX_ATTACHMENTS,
  MAX_IMAGE_DATA_BASE64,
  MAX_TEXT_ATTACHMENT_CHARS,
  type AskAttachment,
  type AskEvent,
  type AskMode,
  type Citations,
} from "@/lib/ask/protocol";
import { readOwnKey } from "@/lib/ask/own-key";
import { passagesFor, search as defaultSearch, type Search } from "@/lib/ask/retrieve";
import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { paperOnFrontier } from "@/lib/routes/frontier";
import { SITE } from "@/lib/site";
import { visitorKey } from "@/lib/visitor";

/**
 * POST /api/ask — a question for the guide, answered from the site's own pages.
 *
 *   {question, history?, route?, attachments?, model?, byok?}
 *   ->  a stream of events (text/event-stream):
 *     {type:"meta", mode, citations}   once, before the first text
 *     {type:"text", text}              the answer, as it is written
 *     {type:"done", mode, model?}      the end, naming the model that answered
 *     {type:"error", error}            instead of done, when it broke midway
 *
 * Nothing is stored and nothing a visitor typed or attached is logged: one
 * line says how the turn ended, and ai-kit's usage log says which model was
 * called.
 */
/** Enough for a full answer, and for a reasoning model's thinking before it. */
export const MAX_ANSWER_TOKENS = 700;
/**
 * A question about a paper or a work of the Library: the model thinks over
 * thousands of the paper's words, or over both sides of a book, before it
 * writes, and 700 ended answers in the middle of a sentence.
 */
export const MAX_LONG_ANSWER_TOKENS = 1_800;

/** On the visitor's own bill, and thinking counts: enough for both, and an end to it. */
export const MAX_OWN_ANSWER_TOKENS = 4_000;
/**
 * Through OpenRouter a question goes only to hosts that do not train on it,
 * whoever made the model, and the model thinks briefly: a visitor waits.
 */
const OPENROUTER_BODY = {
  provider: { data_collection: "deny" },
  reasoning: { effort: "low" },
} as const;

const TextAttachmentSchema = z.object({
  kind: z.literal("text"),
  name: z.string().min(1).max(160),
  content: z.string().max(MAX_TEXT_ATTACHMENT_CHARS),
});

const ImageAttachmentSchema = z.object({
  kind: z.literal("image"),
  name: z.string().min(1).max(160),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]),
  dataBase64: z.string().min(1).max(MAX_IMAGE_DATA_BASE64),
});

const AttachmentSchema = z.discriminatedUnion("kind", [
  TextAttachmentSchema,
  ImageAttachmentSchema,
]);

const ByokSchema = z.object({
  vendor: z.string().min(1).max(40),
  key: z.string().min(1).max(400),
  model: z.string().min(1).max(160),
});

const Body = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION),
  route: z.string().max(200).optional(),
  model: z.string().trim().max(160).optional(),
  byok: ByokSchema.optional(),
  /** A model on the visitor's own bill, by the key their browser keeps sealed (lib/ask/own-key.ts). */
  own: z.string().trim().min(1).max(160).optional(),
  attachments: z.array(AttachmentSchema).max(MAX_ATTACHMENTS).optional(),
  /** A paper's id on the Frontier list: the question is about that paper. */
  paper: z.string().min(1).max(300).optional(),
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
  /** A paper of the Frontier list by its id, and its words; null when the list does not hold it. */
  paper: (id: string) => { read: () => Promise<PaperSource> } | null;
}

export function defaultAskDeps(): AskDeps {
  return {
    limits: defaultLimits,
    search: defaultSearch,
    links: askLinks(process.env),
    stream: completeStream,
    env: process.env,
    paper: (id) => {
      const found = paperOnFrontier(id);
      if (!found) return null;
      return {
        read: async () => {
          const { paper, text, full } = await found.read();
          return { ...paper, text, full };
        },
      };
    },
  };
}

const wantsJson = (request: Request) => {
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("application/json") && !accept.includes("text/event-stream");
};

function buildUserContent(
  question: string,
  attachments: readonly AskAttachment[] | undefined,
): string | ContentPart[] {
  if (!attachments || attachments.length === 0) return question;
  const textBlocks: string[] = [question];
  const images: ContentPart[] = [];
  for (const att of attachments) {
    if (att.kind === "text") {
      textBlocks.push(`--- Attached file: ${att.name} ---\n${att.content}`);
    } else {
      images.push({
        type: "image_url",
        image_url: {
          url: `data:${att.mimeType};base64,${att.dataBase64}`,
          detail: "auto",
        },
      });
    }
  }
  const combinedText = textBlocks.join("\n\n");
  if (images.length === 0) return combinedText;
  return [{ type: "text", text: combinedText }, ...images];
}

export async function handleAsk(request: Request, deps: AskDeps): Promise<Response> {
  if (!fromThisSite(request, deps.env)) return forbidden();
  const visitor = visitorKey(request);
  const burst = deps.limits.askBurst.check(`ask:${visitor}`);
  if (!burst.allowed) return tooMany(burst);

  const parsed = Body.safeParse(await readJson(request, 6_000_000));
  if (!parsed.success) return json({ error: "bad_request" }, 400);
  const { question, route, model: preferredModel, own, attachments } = parsed.data;
  const kept = own ? readOwnKey(request, deps.env) : null;
  if (own && !kept) return json({ error: "no_key" }, 401);
  const byok = own && kept ? { ...kept, model: own } : parsed.data.byok;
  // A question about a paper is answered from the paper: the page the visitor is on adds nothing.
  const aboutPaper = parsed.data.paper !== undefined;
  const paper = aboutPaper ? deps.paper(parsed.data.paper ?? "") : null;
  const history = trimHistory(parsed.data.history);

  // Finding the passages is free, so it happens before any allowance is
  // checked: whatever stops the model, the visitor still gets the pages.
  const asked = retrievalQuery(question, history);
  let hits = aboutPaper
    ? deps.search(asked, 5).slice(0, 3)
    : passagesFor(asked, route, deps.search);
  if (!aboutPaper && hits.length === 0 && attachments && attachments.length > 0) {
    hits = deps.search("install hardware desktop virgil nixos", 3);
  }
  const grounding = ground(hits);

  // Resolve BYOK (reader's own vendor key, scoped strictly to this call) or
  // the site's free chain (optionally starting at the reader's picked model).
  let callChain: Link[] = deps.links;
  let callEnv: Record<string, string | undefined> = deps.env;
  let usingByok = false;

  if (byok) {
    const candidate = { vendor: byok.vendor, apiKey: byok.key, model: byok.model };
    if (!isByokConfig(candidate)) return json({ error: "bad_byok" }, 400);
    const resolved = byokChain(candidate, { url: SITE.url, title: SITE.name });
    callChain = resolved.chain;
    callEnv = resolved.env;
    usingByok = true;
  } else if (preferredModel) {
    callChain = chainFrom(preferredModel, deps.links);
  }

  let mode: AskMode = "answer";
  if (aboutPaper ? !paper : hits.length === 0 && (!attachments || attachments.length === 0))
    mode = "unknown";
  else if (callChain.length === 0) mode = "resting";
  else if (!usingByok) {
    const daily = deps.limits.askDaily.check(`ask-day:${visitor}`);
    // One visitor's day is spent: they rest, the guide does not.
    if (!daily.allowed) mode = "resting";
    else if (!deps.limits.askGlobal.check("ask:all").allowed) mode = "resting";
  }

  const turns: ChatMessage[] = [
    ...history,
    { role: "user", content: buildUserContent(question, attachments) },
  ];

  async function run(emit: (event: AskEvent) => void, signal: AbortSignal): Promise<void> {
    const rest = () => {
      if (usingByok) {
        emit({ type: "meta", mode: "resting", citations: {} });
        emit({ type: "text", text: ownSilentAnswer(byok?.model ?? "") });
        emit({ type: "done", mode: "resting" });
        console.info("[ask] a visitor's own model did not answer");
        return;
      }
      emit({ type: "meta", mode: "resting", citations: {} });
      emit({ type: "text", text: restingAnswer(hits) });
      emit({ type: "done", mode: "resting" });
      console.info("[ask] resting");
    };
    if (mode === "unknown") {
      emit({ type: "meta", mode, citations: {} });
      emit({ type: "text", text: aboutPaper ? paperGoneAnswer() : unknownAnswer() });
      emit({ type: "done", mode });
      console.info("[ask] unknown");
      return;
    }
    if (mode === "resting") return rest();

    // The paper is read only now, when a model will answer: arXiv is not asked for nothing.
    let system = systemPrompt(grounding);
    let citations = grounding.citations;
    if (paper) {
      const source = await paper.read();
      if (signal.aborted) return;
      const about = groundPaper(source, hits);
      system = paperPrompt(about, source);
      citations = about.citations;
    }
    const long = paper !== null || hasWork(grounding);
    const messages: ChatMessage[] = [{ role: "system", content: system }, ...turns];

    // The model is announced with its first word, not before: until then
    // another speaker (resting) may still have to take the turn.
    let written = false;
    try {
      let servedBy = "";
      const activeChain = usingByok ? callChain : aiCooldown.filter(callChain);
      for await (const delta of deps.stream({
        messages,
        chain: activeChain,
        onLinkFailure: usingByok ? undefined : aiCooldown.record,
        health: usingByok ? undefined : aiHealth,
        env: callEnv,
        app: AI_APP,
        feature: "ask",
        ...(byok?.vendor === "openrouter" ? { extraBody: OPENROUTER_BODY } : {}),
        maxTokens: usingByok
          ? MAX_OWN_ANSWER_TOKENS
          : long
            ? MAX_LONG_ANSWER_TOKENS
            : MAX_ANSWER_TOKENS,
        // The reader waits for the first word while a reasoning model thinks about a whole paper or book.
        ...(long ? { reasoning: "light" as const } : {}),
        temperature: 0.2,
        // A strong model may think before its first word, and there is no next one to go to.
        timeoutMs: usingByok ? 90_000 : 30_000,
        firstTokenMs: usingByok ? 45_000 : 8_000,
        signal,
      })) {
        if (delta.type === "text") {
          if (!written) emit({ type: "meta", mode: "answer", citations });
          written = true;
          emit({ type: "text", text: delta.text });
        } else if (delta.type === "end") servedBy = delta.id;
      }
      if (!written) return rest();
      emit({ type: "done", mode: "answer", ...(servedBy ? { model: servedBy } : {}) });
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
    let servedModel: string | undefined;
    let failed = false;
    try {
      await run((event) => {
        if (event.type === "meta") {
          last = event.mode;
          citations = event.citations;
          answer = "";
        } else if (event.type === "text") answer += event.text;
        else if (event.type === "done" && event.model) servedModel = event.model;
        else if (event.type === "error") failed = true;
      }, request.signal);
    } catch {
      failed = true;
    }
    if (failed) return json({ error: "failed" }, 502);
    return json({ mode: last, answer, citations, ...(servedModel ? { model: servedModel } : {}) });
  }

  return sseResponse<AskEvent>(run, {
    signal: request.signal,
    onError: () => {
      console.error("[ask] failed");
      return { type: "error", error: "failed" };
    },
  });
}
