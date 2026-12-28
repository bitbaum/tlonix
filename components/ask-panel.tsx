"use client";

import { readEventStream } from "@bitbaum/ai-kit/sse";
import type { Attachment } from "@bitbaum/chatkit";
import {
  ChatScreen,
  ChatStarters,
  ChatThread,
  Composer,
  ModelChip,
  ModelSheet,
  type ChatMessageData,
  type ComposerHandle,
  type LiveTurn,
  type RenderLink,
} from "@bitbaum/chatkit/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  TLONIX_VENDORS,
  asChoice,
  checkByokKey,
  chooseOwn,
  connectOpenRouter,
  costOf,
  dollars,
  forgetOwn,
  shortModel,
  useAskModel,
  useMarket,
} from "@/components/ask-model";
import {
  HOST_SOURCE,
  HOST_TOKENS,
  MAX_ATTACHMENTS,
  MAX_IMAGE_BYTES,
  MAX_QUESTION,
  MAX_TEXT_ATTACHMENT_CHARS,
  PANEL_SOURCE,
  type AnswerSize,
  type AskAttachment,
  type AskEvent,
  type Choice,
  type Citations,
} from "@/lib/ask/protocol";
import { suggestTlonixScreens } from "@/lib/ask/screens";
import {
  DEFAULT_STARTERS,
  OFFERED_PAPERS,
  PAPER_STARTERS,
  PAGE_STARTERS,
  pageKey,
  paperStarter,
} from "@/lib/ask/starters";
import { SITE } from "@/lib/site";

/** A paper on the Frontier page the visitor asks about (site/js/frontier.js hands it over). */
interface AskPaper {
  id: string;
  title: string;
}
function cleanPaper(value: unknown): AskPaper | null {
  const paper = value as { id?: unknown; title?: unknown } | null;
  if (!paper || typeof paper.id !== "string" || typeof paper.title !== "string") return null;
  const id = paper.id.trim().slice(0, 300);
  const title = paper.title.replace(/\s+/g, " ").trim().slice(0, 300);
  return id && title ? { id, title } : null;
}

/** The papers on the visitor's screen, as the Frontier page names them (site/js/frontier.js). */
function cleanPapers(value: unknown): AskPaper[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, OFFERED_PAPERS)
    .map(cleanPaper)
    .filter((paper) => paper !== null);
}

/** A colour or a number list, as the site's stylesheet writes them. Nothing else is applied. */
const TOKEN_VALUE = /^[#a-z0-9(),.%\s-]{1,80}$/i;

const cleanName = (value: unknown): string =>
  typeof value === "string"
    ? value
        .replace(/[^\p{L}\p{N} .'-]/gu, "")
        .trim()
        .slice(0, 24)
    : "";

let counter = 0;
const nextId = () => `m${++counter}`;

type Failure = { message: string; retry: boolean };

const FAILURES = {
  rate: {
    message: "That was a lot of questions in a short time. Give it a minute, then ask again.",
    retry: true,
  },
  interrupted: { message: "The answer broke off before it was finished.", retry: true },
  failed: { message: "The answer did not arrive. The pages it reads from are open.", retry: true },
  noKey: {
    message:
      "This browser no longer holds the key to your own model. Connect it again under Models.",
    retry: false,
  },
  offline: { message: "No connection to the site just now.", retry: true },
} satisfies Record<string, Failure>;

/** The choices beside Automatic, as the model window's list holds them. */
const pickId = (choice: Choice): string => (choice === "auto" ? "" : `@${choice}`);

const never = () => () => {};
const isFramed = () => window.parent !== window;
const notKnownYet = () => null;

function toAskAttachments(list: readonly Attachment[] | undefined): AskAttachment[] {
  if (!list || list.length === 0) return [];
  const out: AskAttachment[] = [];
  for (const item of list.slice(0, MAX_ATTACHMENTS)) {
    if (item.kind === "text") {
      out.push({
        kind: "text",
        name: item.name.slice(0, 160),
        content: item.content.slice(0, MAX_TEXT_ATTACHMENT_CHARS),
      });
    } else if (
      item.kind === "image" &&
      (item.mimeType === "image/png" ||
        item.mimeType === "image/jpeg" ||
        item.mimeType === "image/webp" ||
        item.mimeType === "image/gif")
    ) {
      out.push({
        kind: "image",
        name: item.name.slice(0, 160),
        mimeType: item.mimeType,
        dataBase64: item.dataBase64,
      });
    }
  }
  return out;
}

/**
 * The guide's chat. Every part a visitor touches is @bitbaum/chatkit: the
 * screen, the thread, the composer (with microphone and file/image attachments),
 * the model chip and the model sheet.
 *
 * The conversation lives in this component and nowhere else: closing the tab
 * forgets it, and the server never keeps questions, attachments, or keys.
 */
export function AskPanel({
  initialName,
  initialQuestion,
  initialRoute,
}: {
  initialName?: string;
  initialQuestion?: string;
  /** The page the visitor is on: known to the server, so its questions are the first ones drawn. */
  initialRoute?: string;
}) {
  const [name, setName] = useState(() => cleanName(initialName) || SITE.guide);
  const [hostRoute, setHostRoute] = useState<string | null>(initialRoute ?? null);
  const [offered, setOffered] = useState<AskPaper[]>([]);
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [paper, setPaper] = useState<AskPaper | null>(null);
  const paperRef = useRef<AskPaper | null>(null);
  const [live, setLive] = useState<LiveTurn | null>(null);
  const [stopped, setStopped] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const framed = useSyncExternalStore<boolean | null>(never, isFramed, notKnownYet);

  const modelPrefs = useAskModel();
  const market = useMarket();
  /** How long the last answer was and who gave it: what asking a stronger one would cost. */
  const [last, setLast] = useState<{ size: AnswerSize; model: string } | null>(null);
  const modelPrefsRef = useRef(modelPrefs);
  useEffect(() => {
    modelPrefsRef.current = modelPrefs;
  }, [modelPrefs]);

  const thread = useRef<ChatMessageData[]>([]);
  const lastAttachments = useRef<AskAttachment[]>([]);
  const running = useRef<AbortController | null>(null);
  const composer = useRef<ComposerHandle | null>(null);

  const commit = useCallback((next: ChatMessageData[]) => {
    thread.current = next;
    setMessages(next);
  }, []);

  /**
   * Ask the thread's last question. `again`: a stronger model answers it too,
   * without being shown the first answer, and the setting stays as it is.
   */
  const answer = useCallback(
    async (again?: "strongest") => {
      const turns = thread.current;
      const at = turns.findLastIndex((m) => m.role === "user");
      const last = turns[at];
      if (!last || (!again && at !== turns.length - 1)) return;
      const history = turns
        .slice(0, at)
        .filter((m) => !m.failed && m.content)
        // Of two answers to one question the later one, the stronger, is what was said.
        .filter((m, i, all) => m.role === "user" || all[i + 1]?.role !== "assistant")
        .map((m) => ({ role: m.role, content: m.content }));

      const control = new AbortController();
      running.current = control;
      setStopped(false);
      const about = paperRef.current;
      setLive({ status: about ? "Reading the paper" : "Reading the pages" });

      const prefs = modelPrefsRef.current;
      const attachments = lastAttachments.current;
      let text = "";
      let citations: Citations = {};
      let servedModel: string | null = null;
      let size: AnswerSize | null = null;
      setLast(null);
      let failure: Failure | null = null;
      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify({
            question: last.content,
            history,
            ...(hostRoute ? { route: hostRoute } : {}),
            ...(about ? { paper: about.id } : {}),
            ...(attachments.length > 0 ? { attachments } : {}),
            ...(again
              ? { choice: again }
              : prefs.own
                ? { own: prefs.own.model }
                : prefs.freePick
                  ? { model: prefs.freePick }
                  : { choice: prefs.choice }),
          }),
          signal: control.signal,
        });
        if (res.status === 429) failure = FAILURES.rate;
        else if (res.status === 401) failure = FAILURES.noKey;
        else if (!res.ok || !res.body) failure = FAILURES.failed;
        else {
          await readEventStream<AskEvent>(res.body, (event) => {
            if (event.type === "meta") {
              citations = event.citations;
            } else if (event.type === "text") {
              text += event.text;
              setLive({ text });
            } else if (event.type === "done" && event.model) {
              servedModel = event.model;
              size = event.size ?? null;
              prefs.recordServed(event.model);
            } else if (event.type === "error") {
              failure = event.error === "interrupted" ? FAILURES.interrupted : FAILURES.failed;
            }
          });
        }
      } catch {
        if (!control.signal.aborted) failure = FAILURES.offline;
      }
      if (running.current === control) running.current = null;

      const halted = control.signal.aborted;
      const said: ChatMessageData[] = [];
      if (text.trim()) {
        said.push({
          id: nextId(),
          role: "assistant",
          content: text,
          citations,
          ...(servedModel ? { footer: { model: shortModel(servedModel) } } : {}),
        });
      }
      const problem: Failure | null = failure ?? (!text.trim() && !halted ? FAILURES.failed : null);
      if (problem && !text.trim()) {
        said.push({
          id: nextId(),
          role: "assistant",
          content: "",
          failed: true,
          failure: {
            message: problem.message,
            retry: problem.retry,
            action: { label: "Open the manual", href: "/manual.html" },
          },
        });
      }
      commit([...thread.current, ...said]);
      setLast(size && servedModel ? { size, model: servedModel } : null);
      setStopped(halted);
      setLive(null);
    },
    [commit, hostRoute],
  );

  const ask = useCallback(
    (raw: string, attachments?: Attachment[]): boolean => {
      const prepared = toAskAttachments(attachments);
      const question = raw.trim().slice(0, MAX_QUESTION);
      if ((!question && prepared.length === 0) || running.current) return false;
      const effectiveQuestion = question || "Look at the attached file and help me with Tlonix.";
      lastAttachments.current = prepared;
      const chips = prepared.map((a) => ({ label: a.name }));
      commit([
        ...thread.current,
        {
          id: nextId(),
          role: "user",
          content: effectiveQuestion,
          ...(chips.length > 0 ? { chips } : {}),
        },
      ]);
      void answer();
      return true;
    },
    [answer, commit],
  );

  const retry = useCallback(() => {
    if (running.current) return;
    const turns = [...thread.current];
    while (turns.length > 0 && turns[turns.length - 1]?.role === "assistant") turns.pop();
    if (turns.length === 0) return;
    commit(turns);
    void answer();
  }, [answer, commit]);

  const stop = useCallback(() => running.current?.abort(), []);

  /**
   * Talk about this paper, or (null) about Tlonix again. Either way it is a
   * new conversation: an answer about one thing is no history for the other.
   */
  const about = useCallback(
    (next: AskPaper | null) => {
      if ((paperRef.current?.id ?? null) === (next?.id ?? null)) return;
      running.current?.abort();
      running.current = null;
      lastAttachments.current = [];
      paperRef.current = next;
      setPaper(next);
      setLive(null);
      setStopped(false);
      commit([]);
    },
    [commit],
  );

  const toHost = useCallback(
    (message: { type: "ready" | "close" } | { type: "navigate"; href: string }) => {
      window.parent.postMessage({ source: PANEL_SOURCE, ...message }, window.location.origin);
    },
    [],
  );

  useEffect(() => {
    const inFrame = window.parent !== window;
    const root = document.documentElement;

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const data = event.data as {
        source?: unknown;
        type?: unknown;
        theme?: unknown;
        tokens?: unknown;
        name?: unknown;
        question?: unknown;
        route?: unknown;
        paper?: unknown;
        papers?: unknown;
      } | null;
      if (!data || data.source !== HOST_SOURCE) return;
      if (data.type === "theme") {
        root.dataset.theme = data.theme === "day" ? "day" : "night";
        const tokens = (data.tokens ?? {}) as Record<string, unknown>;
        for (const token of HOST_TOKENS) {
          const value = tokens[token];
          if (typeof value === "string" && TOKEN_VALUE.test(value)) {
            root.style.setProperty(token, value);
          } else root.style.removeProperty(token);
        }
        const called = cleanName(data.name);
        setName(called || SITE.guide);
        if (typeof data.route === "string") {
          setHostRoute(data.route);
          setOffered(cleanPapers(data.papers));
          // The visitor went on to another page: the paper stays behind on the Frontier.
          if (pageKey(data.route) !== "frontier.html") about(null);
        }
      } else if (data.type === "paper") {
        about(cleanPaper(data.paper));
        composer.current?.focus();
      } else if (data.type === "ask" && typeof data.question === "string") {
        ask(data.question);
      } else if (data.type === "focus") {
        composer.current?.focus();
      }
    }

    if (inFrame) {
      window.addEventListener("message", onMessage);
      toHost({ type: "ready" });
    }
    return () => window.removeEventListener("message", onMessage);
  }, [about, ask, toHost]);

  useEffect(() => {
    if (!initialQuestion) return;
    const timer = setTimeout(() => ask(initialQuestion), 0);
    return () => clearTimeout(timer);
  }, [ask, initialQuestion]);

  useEffect(() => () => running.current?.abort(), []);

  useEffect(() => {
    if (!framed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !modelSheetOpen) toHost({ type: "close" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [framed, modelSheetOpen, toHost]);

  // The links chatkit writes itself (the manual under a failed answer, the
  // model sheet's comparison) would open in the frame, and those pages refuse
  // to be framed: the panel would be lost, with Close and the conversation.
  useEffect(() => {
    if (!framed) return;
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.download || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (link.origin !== window.location.origin) return;
      event.preventDefault();
      toHost({ type: "navigate", href: link.pathname + link.search + link.hash });
    };
    document.addEventListener("click", follow, true);
    return () => document.removeEventListener("click", follow, true);
  }, [framed, toHost]);

  const clear = useCallback(() => {
    running.current?.abort();
    running.current = null;
    lastAttachments.current = [];
    setLive(null);
    setStopped(false);
    commit([]);
    composer.current?.focus();
  }, [commit]);

  const renderLink: RenderLink = ({ href, internal, className, children }) => (
    <a
      href={href}
      className={className}
      {...(internal
        ? { target: framed ? "_top" : undefined }
        : { target: "_blank", rel: "noreferrer noopener" })}
      onClick={(event) => {
        if (!internal || !framed || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        toHost({ type: "navigate", href });
      }}
    >
      {children}
    </a>
  );

  const sending = live !== null;
  const pageCtx = paper
    ? { label: "Paper", about: "this paper", starters: PAPER_STARTERS }
    : PAGE_STARTERS[pageKey(hostRoute)];
  // On the Frontier the visitor is offered the papers in front of them.
  const papersAsked = new Map(
    paper ? [] : offered.map((one) => [paperStarter(one.title), one] as const),
  );
  const starters = [...papersAsked.keys(), ...(pageCtx?.starters ?? DEFAULT_STARTERS)].slice(0, 4);
  const pick = (prompt: string) => {
    const one = papersAsked.get(prompt);
    if (one) about(one);
    ask(one ? PAPER_STARTERS[0] : prompt);
  };
  const lastAssistant =
    !sending && messages.length > 0 && messages[messages.length - 1]?.role === "assistant"
      ? messages[messages.length - 1]
      : null;
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  // Under an answer about a paper, a page on apps helps nobody.
  const suggestedScreens =
    lastAssistant && !paper
      ? suggestTlonixScreens(`${lastUser?.content ?? ""} ${lastAssistant.content}`, hostRoute, 2)
      : [];

  const { strongest, value } = market;
  // Offered while a stronger one than the one that answered exists, at the price of this very question.
  const stronger =
    lastAssistant && !lastAssistant.failed && last && strongest && market.connection?.canConnect
      ? last.model.endsWith(strongest.id)
        ? null
        : { name: strongest.name, cost: dollars(costOf(strongest, last.size)) }
      : null;
  const named: Record<string, string> = {
    "@strongest": strongest
      ? `Strongest: ${strongest.name}, ${dollars(strongest.per100)} for 100 questions`
      : "Strongest",
    "@free": "Free: never on your bill",
  };
  const picked = modelPrefs.own ? "" : modelPrefs.freePick || pickId(modelPrefs.choice);

  return (
    <>
      <ChatScreen
        fill="viewport"
        className="tx-ask"
        header={
          <div className="tx-ask-bar">
            <span className="tx-ask-brand">
              <span className="tx-ask-dot" aria-hidden="true" />
              <span className="tx-ask-name">{name}</span>
              {pageCtx ? <span className="tx-ask-ctx">{pageCtx.label}</span> : null}
            </span>
            <span className="tx-ask-actions">
              <ModelChip
                model={modelPrefs.own?.model}
                picked={picked}
                label="Automatic"
                format={(id) =>
                  id.startsWith("@") ? (named[id]?.split(":")[0] ?? id) : shortModel(id)
                }
                onOpen={() => setModelSheetOpen(true)}
                className="ck-glass tx-ask-model-chip"
              />
              {messages.length > 0 ? (
                <button type="button" className="ck-glass tx-ask-btn" onClick={clear}>
                  New
                </button>
              ) : null}
              {framed ? (
                <button
                  type="button"
                  className="ck-glass tx-ask-close"
                  onClick={() => toHost({ type: "close" })}
                >
                  Close
                </button>
              ) : framed === false ? (
                // A page of its own: nothing to close, and an installed app
                // has no Back button to leave it by.
                <a className="ck-glass tx-ask-close" href="/ai">
                  Back
                </a>
              ) : null}
            </span>
          </div>
        }
        composer={
          <>
            {paper ? (
              <p className="tx-ask-paper">
                <span className="tx-ask-paper-k">About</span>
                <span className="tx-ask-paper-t" title={paper.title}>
                  {paper.title}
                </span>
                <button
                  type="button"
                  className="tx-ask-paper-x"
                  aria-label={`Stop asking about this paper and ask about ${SITE.name}`}
                  onClick={() => about(null)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </p>
            ) : null}
            <Composer
              onSend={(text, attachments) => ask(text, attachments)}
              placeholder={pageCtx ? `Ask about ${pageCtx.about}…` : `Ask about ${SITE.name}…`}
              ariaLabel={`Your question for ${name}`}
              sending={sending}
              onStop={stop}
              handleRef={composer}
              attach={{
                maxFiles: MAX_ATTACHMENTS,
                maxImageEdge: 1024,
                maxImageBytes: MAX_IMAGE_BYTES,
                maxTextChars: MAX_TEXT_ATTACHMENT_CHARS,
              }}
              attachmentOnlyText="Look at the attached file and help me with Tlonix."
              stagedPosition="above"
              voice={{ transcribeUrl: "/api/transcribe", maxRecordingMs: 60_000 }}
            />
          </>
        }
        footnote={
          <>
            {paper
              ? `${name} answers from the paper\u2019s own text, which goes to the model with your question. Nothing is stored (`
              : `${name} answers from this site\u2019s pages with citations. Questions and attachments are not stored (`}
            <a href="/privacy.html#ask" target="_top">
              privacy
            </a>
            {" · "}
            <a href="/ai" target="_top">
              models &amp; keys
            </a>
            ).
          </>
        }
      >
        <ChatThread
          messages={messages}
          live={live}
          stopped={stopped}
          onStop={stop}
          onRetry={retry}
          renderLink={renderLink}
          share={false}
          empty={
            <ChatStarters
              title={
                paper
                  ? `Ask ${name} about \u201c${paper.title}\u201d instead of reading it.`
                  : pageCtx
                    ? `Ask ${name} about ${pageCtx.about}, or anything about ${SITE.name}.`
                    : `${name} explains ${SITE.name}, grounded in these pages.`
              }
              starters={starters}
              onPick={pick}
            />
          }
        >
          {stronger ? (
            <button
              type="button"
              className="tx-screen-card tx-stronger"
              onClick={() => (market.all ? void answer("strongest") : connectOpenRouter())}
            >
              <span className="tx-screen-card-head">
                <span>Ask a stronger model</span>
                <span aria-hidden="true">→</span>
              </span>
              <span className="tx-screen-card-reason">
                {market.all
                  ? `${stronger.name} answers the same question, for ${stronger.cost} on your own bill.`
                  : `${stronger.name} would answer this for ${stronger.cost}. Connect OpenRouter once; you pay there, up to a limit you set.`}
              </span>
            </button>
          ) : null}
          {suggestedScreens.length > 0 ? (
            <div className="tx-screen-suggestions" role="group" aria-label="Suggested pages">
              {suggestedScreens.map((screen) => (
                <a
                  key={screen.id}
                  href={screen.href}
                  target={framed ? "_top" : undefined}
                  className="tx-screen-card"
                  onClick={(event) => {
                    if (!framed || event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    toHost({ type: "navigate", href: screen.href });
                  }}
                >
                  <span className="tx-screen-card-head">
                    <span>{screen.label}</span>
                    <span aria-hidden="true">→</span>
                  </span>
                  <span className="tx-screen-card-reason">{screen.reason}</span>
                </a>
              ))}
            </div>
          ) : null}
        </ChatThread>
      </ChatScreen>
      <ModelSheet
        open={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        vendors={TLONIX_VENDORS}
        current={asChoice(modelPrefs.own)}
        check={checkByokKey}
        onSave={(choice) => void chooseOwn(choice).then((ok) => ok && setModelSheetOpen(false))}
        onClear={forgetOwn}
        {...(market.connection?.canConnect && !market.all
          ? { plan: { onOpen: () => connectOpenRouter() } }
          : {})}
        freeModels={["@strongest", "@free", ...(modelPrefs.freePick ? [modelPrefs.freePick] : [])]}
        freePick={picked}
        onFreePick={(id) => {
          if (id === "@strongest" && !market.all) connectOpenRouter("strongest");
          else if (id === "@strongest") modelPrefs.setChoice("strongest");
          else if (id === "@free") modelPrefs.setChoice("free");
          else if (id) modelPrefs.setFreePick(id);
          else modelPrefs.setChoice("auto");
          setModelSheetOpen(false);
        }}
        compareHref="/ai"
        format={(id) => named[id] ?? shortModel(id)}
        labels={{
          title: `Who answers for ${name}`,
          lead: "Leave it on Automatic, or choose.",
          pickTitle: "Answers",
          pickHint: market.all
            ? "On your own bill at OpenRouter, up to the limit you set there."
            : "Free until you connect something of your own.",
          autoHint:
            market.all && value
              ? `Good enough for most questions, at the lowest price: ${value.name}, ${dollars(value.per100)} for 100 questions.`
              : "The first free model that answers.",
          planTitle: "The strong ones, with one sign-in",
          planBody:
            "Claude, GPT, Gemini, Grok, DeepSeek, Kimi and more. You say yes at OpenRouter, set a limit there, and pay only for what you ask. Automatic then uses a better model than the free ones, for a few cents per hundred questions.",
          planAction: "Continue with OpenRouter",
          strongest: "suggested",
          compare: "Every model, with its price",
          ownTitle: "Or a key of your own",
          remove: "Disconnect",
          safetyTitle: "Where your key goes",
          safetyBody:
            "Into a cookie of this browser, encrypted, which no script can read. Our server opens it to ask your question and keeps no copy.",
        }}
      />
    </>
  );
}
