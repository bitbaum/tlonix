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
import { TLONIX_VENDORS, checkByokKey, shortModel, useAskModel } from "@/components/ask-model";
import {
  HOST_SOURCE,
  HOST_TOKENS,
  MAX_ATTACHMENTS,
  MAX_IMAGE_BYTES,
  MAX_QUESTION,
  MAX_TEXT_ATTACHMENT_CHARS,
  PANEL_SOURCE,
  type AskAttachment,
  type AskEvent,
  type Citations,
} from "@/lib/ask/protocol";
import { suggestTlonixScreens } from "@/lib/ask/screens";
import { SITE } from "@/lib/site";

/**
 * The guide's chat. Every part a visitor touches is @bitbaum/chatkit: the
 * screen, the thread, the composer (with microphone and file/image attachments),
 * the model chip and the model sheet.
 *
 * The conversation lives in this component and nowhere else: closing the tab
 * forgets it, and the server never keeps questions, attachments, or keys.
 */
const DEFAULT_STARTERS = [
  "What is Tlonix, in plain words?",
  "How does it run on weak or old laptops?",
  "What works today, and what is only planned?",
  "What does Virgil do on my computer?",
] as const;

/** A paper on the Frontier page the visitor asks about (site/js/frontier.js hands it over). */
interface AskPaper {
  id: string;
  title: string;
}
const PAPER_STARTERS = [
  "What is this paper about, in plain words?",
  "What did the authors find, and how sure can we be?",
  "What is new here, compared with what came before?",
  "What are its limits and open questions?",
] as const;
function cleanPaper(value: unknown): AskPaper | null {
  const paper = value as { id?: unknown; title?: unknown } | null;
  if (!paper || typeof paper.id !== "string" || typeof paper.title !== "string") return null;
  const id = paper.id.trim().slice(0, 300);
  const title = paper.title.replace(/\s+/g, " ").trim().slice(0, 300);
  return id && title ? { id, title } : null;
}

const ROUTE_CONTEXT: Record<string, { label: string; starters: readonly string[] }> = {
  "technology.html": {
    label: "Technology",
    starters: [
      "How does Tlonix run on weak or old laptops?",
      "What actually ships in Tlonix 0.3.0-preview?",
      "How does Tlonix compare with macOS and NixOS?",
      "What happens when an update breaks something?",
    ],
  },
  "library.html": {
    label: "Library",
    starters: [
      "What is Tlonix's answer to AI safetyism?",
      "Which works in the Library are best to start with?",
      "How do the Library's ideas connect to Tlonix?",
      "What is the Orbis?",
    ],
  },
  "install.html": {
    label: "Install",
    starters: [
      "I'm switching from Windows for the first time — walk me through it.",
      "Can an older laptop with 4 GB RAM run Tlonix?",
      "How do I install Tlonix on top of NixOS?",
      "How do I turn off Secure Boot to boot from USB?",
    ],
  },
  "apps.html": {
    label: "Apps",
    starters: [
      "How do I run or replace Photoshop on Tlonix?",
      "How do I switch between Kitty + Zellij and Ghostty?",
      "Do Steam games and Office work on Tlonix?",
      "What private messengers run cleanly on Tlonix?",
    ],
  },
  "sovereignty.html": {
    label: "Freedom tech",
    starters: [
      "Where are my files and secrets kept if my laptop is lost?",
      "How does Tlonix stay model-agnostic?",
      "How do Tlonix, Loki, OrangeCat, and Substrata connect?",
      "How do SimpleX, Tor, and IPFS work on Linux?",
    ],
  },
  "music.html": {
    label: "Music",
    starters: [
      "What can I do in Klangy?",
      "How do I mix two pieces that fit?",
      "Can Klangy make new music?",
      "Is all the music free to share?",
    ],
  },
  "worlds.html": {
    label: "Worlds",
    starters: [
      "How do Full, Calm, and Still looks work?",
      "How do Worlds change each day?",
      "How can I teleport to another World?",
      "Does the sky send my exact location?",
    ],
  },
  "sky.html": {
    label: "The sky",
    starters: [
      "How is the live sky computed?",
      "What data leaves my computer for weather?",
      "How do I install just the sky wallpaper?",
      "How do Full, Calm, and Still looks save CPU?",
    ],
  },
  "guide.html": {
    label: "Virgil",
    starters: [
      "Which AI models and providers can Virgil use?",
      "How does Virgil's Keep and Undo approval work?",
      "Can Virgil run completely offline with Ollama?",
      "What settings can Virgil change today?",
    ],
  },
  "whitepaper.html": {
    label: "White paper",
    starters: [
      "What are the real limits of rollback?",
      "How does the change loop protect my system?",
      "What works today versus what is planned?",
      "How is trust verified outside the vendor?",
    ],
  },
  "manual.html": {
    label: "Manual",
    starters: [
      "How do I roll back a bad system update?",
      "What network calls does Tlonix make on its own?",
      "How do I switch between Full and Light profiles?",
      "How does the flake layout work?",
    ],
  },
};

function pageKey(route: string | null): string {
  if (!route) return "";
  return (
    route
      .replace(/^\/(ru|de|fr|es|pt-BR|ja|zh|ko|ar)(?:\/|$)/, "/")
      .replace(/^\/+/, "")
      .split(/[?#]/)[0] || "index.html"
  );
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
  offline: { message: "No connection to the site just now.", retry: true },
} satisfies Record<string, Failure>;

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

export function AskPanel({
  initialName,
  initialQuestion,
}: {
  initialName?: string;
  initialQuestion?: string;
}) {
  const [name, setName] = useState(() => cleanName(initialName) || SITE.guide);
  const [hostRoute, setHostRoute] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("route");
  });
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [paper, setPaper] = useState<AskPaper | null>(null);
  const paperRef = useRef<AskPaper | null>(null);
  const [live, setLive] = useState<LiveTurn | null>(null);
  const [stopped, setStopped] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const framed = useSyncExternalStore<boolean | null>(never, isFramed, notKnownYet);

  const modelPrefs = useAskModel();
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

  /** Ask the question that is the thread's last message. */
  const answer = useCallback(async () => {
    const turns = thread.current;
    const last = turns[turns.length - 1];
    if (!last || last.role !== "user") return;
    const history = turns
      .slice(0, -1)
      .filter((m) => !m.failed && m.content)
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
          ...(prefs.byok ? { byok: prefs.byok } : prefs.freePick ? { model: prefs.freePick } : {}),
        }),
        signal: control.signal,
      });
      if (res.status === 429) failure = FAILURES.rate;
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
    setStopped(halted);
    setLive(null);
  }, [commit, hostRoute]);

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
    ? { label: "this paper", starters: PAPER_STARTERS }
    : ROUTE_CONTEXT[pageKey(hostRoute)];
  const starters = pageCtx?.starters ?? DEFAULT_STARTERS;
  const lastAssistant =
    !sending && messages.length > 0 && messages[messages.length - 1]?.role === "assistant"
      ? messages[messages.length - 1]
      : null;
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const suggestedScreens = lastAssistant
    ? suggestTlonixScreens(`${lastUser?.content ?? ""} ${lastAssistant.content}`, hostRoute, 2)
    : [];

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
              {pageCtx ? (
                <span className="tx-ask-ctx">{paper ? "Paper" : pageCtx.label}</span>
              ) : null}
            </span>
            <span className="tx-ask-actions">
              <ModelChip
                model={modelPrefs.byok?.model}
                picked={modelPrefs.freePick}
                served={modelPrefs.lastServed ?? modelPrefs.freeModels[0] ?? null}
                label="Auto"
                format={shortModel}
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
              placeholder={pageCtx ? `Ask about ${pageCtx.label}…` : `Ask about ${SITE.name}…`}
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
                    ? `Reading ${pageCtx.label}. Ask ${name} anything about ${SITE.name}.`
                    : `${name} explains ${SITE.name}, grounded in these pages.`
              }
              starters={starters}
              onPick={(prompt) => ask(prompt)}
            />
          }
        >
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
        current={modelPrefs.byok}
        check={checkByokKey}
        onSave={(choice) => {
          modelPrefs.setByok(choice);
          setModelSheetOpen(false);
        }}
        onClear={() => modelPrefs.setByok(null)}
        freeModels={modelPrefs.freeModels}
        freePick={modelPrefs.freePick}
        onFreePick={(picked) => {
          modelPrefs.setFreePick(picked);
          setModelSheetOpen(false);
        }}
        compareHref="/ai"
        format={shortModel}
        labels={{
          title: `Model powering ${name}`,
          lead: "Free models answer for everyone automatically, or connect your own key for any frontier model.",
          safetyTitle: "Your key stays in your browser",
          safetyBody:
            "Stored only in this browser's local storage and forwarded per request — Tlonix never saves or logs your API key.",
        }}
      />
    </>
  );
}
