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
  CHOICES,
  MAX_ATTACHMENTS,
  MAX_IMAGE_DATA_BASE64,
  MAX_TEXT_ATTACHMENT_CHARS,
  type AskAttachment,
  type AskEvent,
  type AskMode,
  type Citations,
} from "@/lib/ask/protocol";
import { readOwnKey } from "@/lib/ask/own-key";
import { pickOf, strongModels } from "@/lib/ask/strong";
import { passagesFor, search as defaultSearch, type Search } from "@/lib/ask/retrieve";
import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { limits as defaultLimits, tooMany, type Limits } from "@/lib/limits";
import { paperOnFrontier } from "@/lib/routes/frontier";
import { SITE } from "@/lib/site";
import { visitorKey } from "@/lib/visitor";

/**
 * POST /api/ask — a question for the guide, answered from the site's own pages.
 *
 *   {question, history?, route?, attachments?, choice? | own? | model? | byok?}
 *   ->  a stream of events (text/event-stream):
 *     {type:"meta", mode, citations}   once, before the first text
 *     {type:"text", text}              the answer, as it is written
 *     {type:"done", mode, model?, size?}  the end, naming the model that answered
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

/** About what a strong model thinks before it writes, at low effort; and what a picture weighs. */
const THINKING = 400;
const PICTURE = 1_200;
/** Four characters to a token, about. */
const tokensIn = (messages: readonly ChatMessage[]): number =>
  Math.ceil(
    messages.reduce((sum, { content }) => {
      if (typeof content === "string") return sum + content.length / 4;
      return (content ?? []).reduce(
        (part, one) => part + (one.type === "text" ? one.text.length / 4 : PICTURE),
        sum,
      );
    }, 0),
  );

/** A model that may take the turn, and on whose bill. */
interface Speaker {
  chain: Link[];
  env: Record<string, string | undefined>;
  own: boolean;
}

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
  /** Automatic, the strongest, or only free ones (protocol.ts). */
  choice: z.enum(CHOICES).optional(),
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
  strong: typeof strongModels;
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
    strong: strongModels,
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
  const { question, route, model: preferredModel, choice, attachments } = parsed.data;
  let own = parsed.data.own;
  const kept = own || (choice && choice !== "free") ? readOwnKey(request, deps.env) : null;
  if (!own && kept?.vendor === "openrouter" && choice && choice !== "free")
    own = pickOf(await deps.strong(), choice) ?? undefined;
  if ((own || choice === "strongest") && (!kept || !own)) return json({ error: "no_key" }, 401);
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

  // Whose model is asked: the visitor's own (their key, for this call only), or
  // the site's free chain, begun where they picked. Automatic goes on to the
  // free ones when the visitor's own says nothing; a model they named does not.
  const free: Speaker = {
    chain: preferredModel ? chainFrom(preferredModel, deps.links) : deps.links,
    env: deps.env,
    own: false,
  };
  const speakers: Speaker[] = [free];
  if (byok) {
    const candidate = { vendor: byok.vendor, apiKey: byok.key, model: byok.model };
    if (!isByokConfig(candidate)) return json({ error: "bad_byok" }, 400);
    const { chain, env } = byokChain(candidate, { url: SITE.url, title: SITE.name });
    speakers.unshift({ chain, env, own: true });
    if (choice !== "auto") speakers.pop();
  }

  /** One visitor's day is spent: they rest, the guide does not. */
  const freeAllowed = () =>
    free.chain.length > 0 &&
    deps.limits.askDaily.check(`ask-day:${visitor}`).allowed &&
    deps.limits.askGlobal.check("ask:all").allowed;

  const nothing = aboutPaper
    ? !paper
    : hits.length === 0 && (!attachments || attachments.length === 0);
  const mode: AskMode = nothing ? "unknown" : !byok && !freeAllowed() ? "resting" : "answer";

  const turns: ChatMessage[] = [
    ...history,
    { role: "user", content: buildUserContent(question, attachments) },
  ];

  async function run(emit: (event: AskEvent) => void, signal: AbortSignal): Promise<void> {
    const rest = () => {
      if (byok && speakers.length === 1) {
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
    // another speaker may still have to take the turn.
    let written = "";
    const speak = async (speaker: Speaker): Promise<boolean> => {
      let servedBy = "";
      for await (const delta of deps.stream({
        messages,
        chain: speaker.own ? speaker.chain : aiCooldown.filter(speaker.chain),
        onLinkFailure: speaker.own ? undefined : aiCooldown.record,
        health: speaker.own ? undefined : aiHealth,
        env: speaker.env,
        app: AI_APP,
        feature: "ask",
        ...(speaker.own && byok?.vendor === "openrouter" ? { extraBody: OPENROUTER_BODY } : {}),
        maxTokens: speaker.own
          ? MAX_OWN_ANSWER_TOKENS
          : long
            ? MAX_LONG_ANSWER_TOKENS
            : MAX_ANSWER_TOKENS,
        // The reader waits for the first word while a reasoning model thinks about a whole paper or book.
        ...(long ? { reasoning: "light" as const } : {}),
        temperature: 0.2,
        // A strong model may think before its first word.
        timeoutMs: speaker.own ? 90_000 : 30_000,
        firstTokenMs: speaker.own ? 45_000 : 8_000,
        signal,
      })) {
        if (delta.type === "text") {
          if (!written) emit({ type: "meta", mode: "answer", citations });
          written += delta.text;
          emit({ type: "text", text: delta.text });
        } else if (delta.type === "end") servedBy = delta.id;
      }
      if (!written) return false;
      emit({
        type: "done",
        mode: "answer",
        ...(servedBy ? { model: servedBy } : {}),
        size: { read: tokensIn(messages), written: Math.ceil(written.length / 4) + THINKING },
      });
      console.info(`[ask] answered by ${servedBy || "a model"}`);
      return true;
    };
    try {
      for (const speaker of speakers) {
        if (!speaker.own && byok && !freeAllowed()) break;
        try {
          if (await speak(speaker)) return;
        } catch (error) {
          const silent = error instanceof ChainExhaustedError || error instanceof SpendLimitError;
          if (signal.aborted || written || !silent) throw error;
        }
      }
      return rest();
    } catch (error) {
      if (signal.aborted) return; // the visitor left or pressed Stop
      if (error instanceof StreamInterrupted || written) {
        console.error("[ask] interrupted");
        emit({ type: "error", error: "interrupted" });
        return;
      }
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
