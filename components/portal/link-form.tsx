"use client";

import { useEffect, useState, type FormEvent } from "react";
import { MAX_COMPUTER_NAME } from "@/lib/computers";

const ERRORS: Record<string, string> = {
  invalid_code: "A code is eight letters and digits, as the computer shows it.",
  unknown_code:
    "No computer is waiting with that code. Codes last ten minutes; ask the computer for a new one.",
  invalid_name: "Give it a name of up to 40 letters.",
  too_many_computers: "Twenty computers are linked already. Unlink one first.",
  rate_limited: "That was many tries. Wait ten minutes, then ask the computer for a new code.",
};

/** Where the code comes from. It is said before one is asked for. */
export function LinkSteps() {
  return (
    <div className="tx-link-steps">
      <p>
        <strong>The code comes from the computer you want to link.</strong> It has to run Tlonix.
      </p>
      <ol>
        <li>
          On that computer, open a terminal and type <code>tlonix account link</code>. Say yes.
        </li>
        <li>
          The code appears right there, like <code>ABCD-1234</code>. It is good for ten minutes.
        </li>
        <li>If it says “unknown command”, restart the computer and try again.</li>
      </ol>
      <p>
        On the newest Tlonix, tell Virgil “link this computer to my account” instead: this page
        opens with the code filled in.
      </p>
    </div>
  );
}

/** As it is typed: capitals, and the dash after the fourth sign. */
function shown(value: string): string {
  const signs = value
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .slice(0, 8);
  return signs.length > 4 ? `${signs.slice(0, 4)}-${signs.slice(4)}` : signs;
}

/**
 * The owner's half of linking: the code the computer shows, and a name for
 * it. The yes is the button; the computer collects its key by itself a few
 * seconds later. The computer opens this page with its code behind the "#",
 * where no server sees it. Anybody can send such an address, so the code is
 * then to be compared, not only accepted.
 */
export function LinkForm() {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [filled, setFilled] = useState(false);
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [linked, setLinked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const given = shown(window.location.hash.slice(1, 20));
    if (given.length !== 9) return;
    setCode(given);
    setFilled(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function link(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/account/computers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "link", code, name }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; name?: string } | null;
      if (res.ok) setLinked(body?.name ?? name);
      else
        setError(
          ERRORS[body?.error ?? ""] ?? "That did not go through. Nothing was linked; try again.",
        );
    } catch {
      setError("That did not go through. Nothing was linked; try again.");
    }
    setState("idle");
  }

  if (linked) {
    return (
      <div className="tx-card">
        <p className="tx-now" role="status">
          {linked} is linked.
        </p>
        <p className="tx-card-note tx-card-note-first">
          The computer says so within a few seconds, and reports for the first time right after.
        </p>
        <div className="tx-card-actions">
          <a className="tx-btn primary" href="/me/computers">
            See your computers
          </a>
        </div>
      </div>
    );
  }

  return (
    <form className="tx-card tx-rows" onSubmit={link}>
      {filled ? (
        <p className="tx-card-note tx-card-note-first">
          Your computer filled in its code. Check that it shows the same one, give it a name, and
          press the button.
        </p>
      ) : (
        <LinkSteps />
      )}
      <label className="tx-row tx-row-tall">
        <span className="tx-row-label">Code</span>
        <input
          className="tx-row-input tx-code-input"
          value={code}
          onChange={(event) => setCode(shown(event.target.value))}
          placeholder="XXXX-XXXX"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby="link-code-hint"
          required
        />
      </label>
      <label className="tx-row">
        <span className="tx-row-label">Its name</span>
        <input
          className="tx-row-input"
          value={name}
          onChange={(event) => setName(event.target.value.slice(0, MAX_COMPUTER_NAME))}
          placeholder="Laptop"
          autoComplete="off"
          required
        />
      </label>
      <p className="tx-card-note" id="link-code-hint">
        Use only a code you see on a computer of yours. Whoever sends you one wants theirs on your
        account.
      </p>
      {error ? (
        <p className="tx-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="tx-card-actions">
        <button
          type="submit"
          className="tx-btn primary"
          disabled={state === "busy" || code.length !== 9 || !name.trim()}
        >
          {state === "busy" ? "Linking…" : "Link this computer"}
        </button>
      </div>
    </form>
  );
}
