"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Group } from "@/components/portal/shell";
import {
  DEFAULT_MACHINE_PREFS,
  SKY_LOOKS,
  TERMINALS,
  normaliseMachinePrefs,
  renderFlakeSnippet,
  renderProviderSnippet,
  type MachinePrefs,
  type SkyLook,
} from "@/lib/profile";

const example = BYOK_VENDORS[0];
const KEY = "tlonix-machine-v1";
const CHANGED = "tlonix:machine-change";

// The choices as this browser keeps them. Read through useSyncExternalStore,
// so the server's page and the first paint agree (neither knows the browser's
// copy yet) and another tab's change arrives here too.
let seenRaw: string | null | undefined;
let seenPrefs: MachinePrefs | null = null;
function stored(): MachinePrefs | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // A browser that keeps nothing: the choices last as long as the page.
    return seenPrefs;
  }
  if (raw !== seenRaw) {
    seenRaw = raw;
    try {
      seenPrefs = raw ? normaliseMachinePrefs(JSON.parse(raw)) : null;
    } catch {
      seenPrefs = null;
    }
  }
  return seenPrefs;
}
function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}
/** A choice was made: kept in this browser where it keeps things, and told to every reader. */
function choose(next: MachinePrefs) {
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Kept for this page only: stored() goes on returning what is set below.
  }
  seenRaw = raw;
  seenPrefs = next;
  window.dispatchEvent(new Event(CHANGED));
}
const nothingStored = () => null;

/** What each look is, in the words of the option's own description (distro/modules/tlonix.nix). */
const LOOKS: Record<SkyLook, { name: string; what: string }> = {
  auto: { name: "It decides", what: "The wallpaper measures the computer and chooses." },
  full: { name: "Full", what: "The World under the sky is alive." },
  calm: { name: "Calm", what: "The World is a picture; the sky over it moves slowly." },
  still: {
    name: "Still",
    what: "One picture, made again every five minutes. For a computer with no graphics card.",
  },
};

/**
 * A few choices, and the lines they come to for configuration.nix. It needs
 * no account: the choices are kept in this browser, and in the account as
 * well when somebody is signed in, so they are there on another device.
 * Nothing here reaches a computer by itself; the lines are copied by hand.
 */
export function MachineMaker({
  initial,
  signedIn,
}: {
  initial: MachinePrefs | null;
  signedIn: boolean;
}) {
  const chosen = useSyncExternalStore(subscribe, stored, nothingStored);
  const prefs = chosen ?? initial ?? DEFAULT_MACHINE_PREFS;
  const [copied, setCopied] = useState<"no" | "yes" | "refused">("no");
  const lines = useRef<HTMLPreElement>(null);
  const [kept, setKept] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const snippet = useMemo(() => renderFlakeSnippet(prefs), [prefs]);

  function patch(change: Partial<MachinePrefs>) {
    choose({ ...prefs, ...change });
    setKept("idle");
    setCopied("no");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied("yes");
    } catch {
      // An app's built-in browser may refuse: the lines are left selected.
      if (lines.current) window.getSelection()?.selectAllChildren(lines.current);
      setCopied("refused");
    }
  }

  async function keep() {
    setKept("busy");
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ preferences: prefs }),
      });
      setKept(res.ok ? "saved" : "failed");
    } catch {
      setKept("failed");
    }
  }

  return (
    <>
      <Group title="Terminal">
        <div className="tx-options" role="radiogroup" aria-label="Terminal">
          {TERMINALS.map(([id, label]) => (
            <label key={id} className="tx-option">
              <input
                type="radio"
                name="tx-terminal"
                checked={prefs.terminal === id}
                onChange={() => patch({ terminal: id })}
              />
              <span className="tx-option-name">{label}</span>
            </label>
          ))}
        </div>
      </Group>

      <Group title="How much the wallpaper moves">
        <div className="tx-options" role="radiogroup" aria-label="How much the wallpaper moves">
          {SKY_LOOKS.map((look) => (
            <label key={look} className="tx-option">
              <input
                type="radio"
                name="tx-look"
                checked={prefs.skyLook === look}
                onChange={() => patch({ skyLook: look })}
              />
              <span className="tx-option-name">{LOOKS[look].name}</span>
              <span className="tx-option-what">{LOOKS[look].what}</span>
            </label>
          ))}
        </div>
      </Group>

      <Group title="This computer">
        <label className="tx-switch">
          <span>
            <span className="tx-option-name">An older or slower computer</span>
            <span className="tx-option-what">
              No animation, no blur, no indexing of files in the background.
            </span>
          </span>
          <input
            type="checkbox"
            checked={prefs.hardwareProfile === "light"}
            onChange={(e) => patch({ hardwareProfile: e.target.checked ? "light" : "full" })}
          />
        </label>
        <label className="tx-switch">
          <span>
            <span className="tx-option-name">A model on this computer</span>
            <span className="tx-option-what">
              {
                "Nothing said to Virgil leaves the computer. The model is downloaded once; other models are on "
              }
              <a href="/ai">AI</a>.
            </span>
          </span>
          <input
            type="checkbox"
            checked={prefs.aiProvider === "local"}
            onChange={(e) => patch({ aiProvider: e.target.checked ? "local" : "none" })}
          />
        </label>
      </Group>

      {example ? (
        <Group title="Another AI for the computer">
          <details className="tx-fold">
            <summary>By its address, for people who configure by hand</summary>
            <p className="tx-card-note">
              Any provider that speaks the usual protocol. For {example.label}:
            </p>
            <pre className="tx-lines" data-testid="provider-lines">
              <code>{renderProviderSnippet(example.baseUrl, "the model's name")}</code>
            </pre>
          </details>
        </Group>
      ) : null}

      <Group title="Your lines">
        <pre className="tx-lines" data-testid="machine-lines" ref={lines}>
          <code>{snippet}</code>
        </pre>
        <p className="tx-card-note">
          They go into <code>configuration.nix</code> on the computer. Nothing is sent to it from
          here.
        </p>
        <div className="tx-card-actions">
          <button type="button" className="tx-btn primary" onClick={copy}>
            {copied === "yes" ? "Copied" : "Copy"}
          </button>
          {signedIn ? (
            <button type="button" className="tx-btn" onClick={keep} disabled={kept === "busy"}>
              {kept === "saved"
                ? "Kept in your account"
                : kept === "busy"
                  ? "Keeping…"
                  : "Keep in my account"}
            </button>
          ) : null}
        </div>
        {copied === "refused" ? (
          <p className="tx-error" role="alert">
            This browser did not allow the copy. The lines are selected: copy them by hand.
          </p>
        ) : null}
        {kept === "failed" ? (
          <p className="tx-error" role="alert">
            That was not kept. Nothing changed; try again.
          </p>
        ) : null}
      </Group>
    </>
  );
}
