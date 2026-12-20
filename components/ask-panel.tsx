"use client";

import { readEventStream } from "@bitbaum/ai-kit/sse";
import {
  ChatScreen,
  ChatStarters,
  ChatThread,
  Composer,
  type ChatMessageData,
  type ComposerHandle,
  type LiveTurn,
  type RenderLink,
} from "@bitbaum/chatkit/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  HOST_SOURCE,
  HOST_TOKENS,
  MAX_QUESTION,
  PANEL_SOURCE,
  type AskEvent,
  type Citations,
} from "@/lib/ask/protocol";
import { suggestTlonixScreens } from "@/lib/ask/screens";
import { SITE } from "@/lib/site";

/**
 * The guide's chat. Every part a visitor touches is @bitbaum/chatkit: the
 * screen, the thread, the composer and its microphone. What is this site's
 * own is the transport (POST /api/ask, read as a stream) and the conversation
 * with the page the panel sits in (lib/ask/protocol.ts).
 *
 * The conversation lives in this component and nowhere else: closing the tab
 * forgets it, and the server never kept it.
 */
const STARTERS = [
  "What is Tlonix, in plain words?",
  "What works today, and what is only planned?",
  "What happens when an update breaks something?",
  "What does the guide do on my computer?",
] as const;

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

// Is this page inside another one? Never changes after load, and the server
// cannot know: read it the way React reads anything outside itself.
const never = () => () => {};
const isFramed = () => window.parent !== window;
const notFramed = () => false;

export function AskPanel({
  initialName,
  initialQuestion,
}: {
  initialName?: string;
  initialQuestion?: string;
}) {
  const [name, setName] = useState(() => cleanName(initialName) || SITE.guide);
  const [hostRoute, setHostRoute] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [live, setLive] = useState<LiveTurn | null>(null);
  const [stopped, setStopped] = useState(false);
  const framed = useSyncExternalStore(never, isFramed, notFramed);

  // What a callback reads must be what is true now, not when it was made.
  const thread = useRef<ChatMessageData[]>([]);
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
    setLive({ status: "Reading the pages" });

    let text = "";
    let citations: Citations = {};
    let failure: Failure | null = null;
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ question: last.content, history }),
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
      said.push({ id: nextId(), role: "assistant", content: text, citations });
    }
    // A stream that ended without a word and without saying why is a failure too.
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
  }, [commit]);

  const ask = useCallback(
    (raw: string): boolean => {
      const question = raw.trim().slice(0, MAX_QUESTION);
      if (!question || running.current) return false;
      commit([...thread.current, { id: nextId(), role: "user", content: question }]);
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

  const toHost = useCallback(
    (message: { type: "ready" | "close" } | { type: "navigate"; href: string }) => {
      window.parent.postMessage({ source: PANEL_SOURCE, ...message }, window.location.origin);
    },
    [],
  );

  // The page the panel sits in: it says which ground and colours to wear, what
  // the guide is called, and what to ask. Only the same origin is listened to.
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
        if (typeof data.route === "string") setHostRoute(data.route);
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
  }, [ask, toHost]);

  // ?q= asks once, on arrival.
  useEffect(() => {
    if (!initialQuestion) return;
    const timer = setTimeout(() => ask(initialQuestion), 0);
    return () => clearTimeout(timer);
  }, [ask, initialQuestion]);

  useEffect(() => () => running.current?.abort(), []);

  // A link to a page of the site opens in the page around the panel (which
  // keeps the panel, and the music, where they are); alone, it opens here.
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
  const lastAssistant =
    !sending && messages.length > 0 && messages[messages.length - 1]?.role === "assistant"
      ? messages[messages.length - 1]
      : null;
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const suggestedScreens = lastAssistant
    ? suggestTlonixScreens(`${lastUser?.content ?? ""} ${lastAssistant.content}`, hostRoute, 2)
    : [];

  return (
    <ChatScreen
      fill="viewport"
      className="tx-ask"
      header={
        <>
          <span className="tx-ask-name">{name}</span>
          {framed ? (
            <button
              type="button"
              className="ck-glass tx-ask-close"
              onClick={() => toHost({ type: "close" })}
            >
              Close
            </button>
          ) : null}
        </>
      }
      composer={
        <Composer
          onSend={(text) => ask(text)}
          placeholder={`Ask ${name} about ${SITE.name}`}
          ariaLabel={`Your question for ${name}`}
          sending={sending}
          onStop={stop}
          handleRef={composer}
          voice={{ transcribeUrl: "/api/transcribe", maxRecordingMs: 60_000 }}
        />
      }
      footnote={
        <>
          {name} answers from this site&rsquo;s pages and can be wrong: follow the sources. Your
          questions are not stored (
          <a href="/privacy.html#ask" target="_top">
            privacy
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
            title={`${name} explains ${SITE.name}, from what these pages say.`}
            starters={STARTERS}
            onPick={(prompt) => ask(prompt)}
          />
        }
      />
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
    </ChatScreen>
  );
}
