"use client";

import { useEffect, useRef, useState } from "react";
import type { ComputerLine } from "@/lib/computer-words";
import { WISHES, type WishAnswer, type WishKind } from "@/lib/wishes";

const ASK_AGAIN_MS = 1_000;
const TRIES = 20;

const SAID: Record<WishAnswer, string> = {
  done: "Done.",
  asking: "Virgil is building it there. He asks at the computer before anything changes.",
  refused: "The computer said no to that.",
  failed: "That did not work there. Nothing was changed.",
};
const NO: Record<string, string> = {
  away: "It is not listening now: it is off, asleep or offline.",
  not_allowed: "That is not allowed there any more.",
  full: "It has not got to the last ones yet. Try again in a minute.",
};

async function post(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch("/api/account/computers", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Steering a computer from here: the few things its owner allowed at the
 * computer (lib/wishes.ts). What came of a wish is the computer's own word,
 * never a guess of this page.
 */
export function SteerComputer({ computer }: { computer: ComputerLine }) {
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [app, setApp] = useState("");
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  async function ask(what: WishKind, value = "") {
    setBusy(true);
    setSaid("Asking …");
    setSaid(await outcome(what, value));
    setBusy(false);
  }

  async function outcome(what: WishKind, value: string): Promise<string> {
    const asked = await post({ action: "ask", id: computer.id, what, value });
    if (typeof asked?.wish !== "string")
      return NO[String(asked?.error)] ?? "That did not go through. Nothing was asked; try again.";
    for (let i = 0; i < TRIES && here.current; i++) {
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
      const now = await post({ action: "asked", wish: asked.wish });
      if (typeof now?.answer === "string") return SAID[now.answer as WishAnswer];
    }
    return "It has not answered yet. If it is asleep, nothing will happen later either.";
  }

  if (!computer.allows.length)
    return (
      <p className="tx-option-what">
        To steer it from here, type <code>tlonix account steer on</code> there. It shows what that
        allows, and asks you.
      </p>
    );
  if (!computer.listening)
    return (
      <p className="tx-option-what">
        You can steer it from here when it is on, online and you are logged in there.
      </p>
    );

  const may = (what: WishKind) => computer.allows.includes(what);
  const button = (what: WishKind, words: string, value = "") =>
    may(what) ? (
      <button type="button" className="tx-btn" disabled={busy} onClick={() => ask(what, value)}>
        {words}
      </button>
    ) : null;
  const wanted = app.trim();

  return (
    <div className="tx-steer" role="group" aria-label={`Steer ${computer.name}`}>
      <div className="tx-steer-row">
        {button("music", "Play or pause", "toggle")}
        {button("music", "Next song", "next")}
        {button("world", "Another World", "next")}
        {button("find", "Where is it?")}
        {button("lock", "Lock it")}
      </div>
      {may("volume") ? (
        <div className="tx-steer-row" role="group" aria-label="Volume">
          <span className="tx-option-what">Volume</span>
          {button("volume", "Off", "0")}
          {button("volume", "Quiet", "25")}
          {button("volume", "Half", "50")}
          {button("volume", "Loud", "80")}
        </div>
      ) : null}
      {may("app") ? (
        <form
          className="tx-steer-row"
          onSubmit={(event) => {
            event.preventDefault();
            void ask("app", wanted);
          }}
        >
          <input
            className="tx-row-input tx-computer-name"
            value={app}
            onChange={(event) => setApp(event.target.value)}
            placeholder="An app, e.g. blender"
            aria-label={`An app to put forward on ${computer.name}`}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="submit" className="tx-btn" disabled={busy || !WISHES.app.test(wanted)}>
            Put it forward
          </button>
        </form>
      ) : null}
      <p className="tx-option-what" role="status">
        {said}
      </p>
    </div>
  );
}
