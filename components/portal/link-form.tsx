"use client";

import { showPairingCode } from "@bitbaum/accountkit/pairing";
import { useEffect, useState, type FormEvent } from "react";
import { MAX_COMPUTER_NAME } from "@/lib/computer-name";
import { readFilledIn, takeFilledIn } from "@/lib/kept-link";

const ERRORS: Record<string, string> = {
  invalid_code: "A code is eight letters and digits, as the computer shows it.",
  unknown_code:
    "No computer is waiting with that code. Codes last ten minutes; ask the computer for a new one.",
  invalid_name: "Give it a name of up to 40 letters.",
  too_many_computers: "Twenty computers are linked already. Unlink one first.",
  rate_limited: "That was many tries. Wait ten minutes, then ask the computer for a new code.",
};

/** How a computer is linked, for somebody who came here first. */
export function LinkSteps() {
  return (
    <div className="tx-link-steps">
      <ol>
        <li>
          Go to the computer you want to link and open Virgil: <kbd>Windows key</kbd> +{" "}
          <kbd>Space</kbd>.
        </li>
        <li>
          Tell him: <strong>link this computer</strong>
        </li>
        <li>
          Point your phone’s camera at the picture he shows, or use the page that opens there, and
          press <strong>Yes, it’s mine</strong>.
        </li>
      </ol>
      <details>
        <summary>That did not work, or it is a server without a screen</summary>
        <p>
          In a terminal on it, type <code>tlonix account link</code>. It shows a code to type on{" "}
          <a href="/link">this page</a>. If it says “unknown command”, restart that computer first.
        </p>
      </details>
      <details>
        <summary>It does not run Tlonix</summary>
        <p>
          Other computers and servers are added in{" "}
          <a href="https://loki.orangecat.ch/compute">Loki</a>, which can also work on them.
        </p>
      </details>
    </div>
  );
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
  const [canLoki, setCanLoki] = useState(false);
  const [loki, setLoki] = useState(false);
  const [state, setState] = useState<"idle" | "busy">("idle");
  const [linked, setLinked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      const given = readFilledIn(window.location) ?? takeFilledIn();
      if (!given) return;
      setCode(given.code);
      setName(given.name);
      setFilled(true);
      // The computer says whether Loki's part is on it: a switch nobody could use is not shown.
      setCanLoki(given.loki);
      window.history.replaceState(null, "", window.location.pathname);
    };
    const soon = setTimeout(read, 0);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(soon);
      window.removeEventListener("hashchange", read);
    };
  }, []);

  async function link(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/account/computers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "link", code, name, loki: canLoki && loki }),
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
          {canLoki && loki
            ? "One thing is left: Loki opens on that computer and asks for your yes, because its agents can do more there."
            : "The computer says so within a few seconds. You can close this page."}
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
        <div className="tx-link-ask">
          <h2>Is this computer yours?</h2>
          <p>
            It should show this code too: <strong className="tx-link-code">{code}</strong>
          </p>
        </div>
      ) : (
        <>
          <LinkSteps />
          <label className="tx-row tx-row-tall">
            <span className="tx-row-label">Code, if you have one</span>
            <input
              className="tx-row-input tx-code-input"
              value={code}
              onChange={(event) => setCode(showPairingCode(event.target.value))}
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
        </>
      )}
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
      {canLoki ? (
        <label className="tx-switch">
          <span>
            <span className="tx-option-name">Let Loki’s agents work here</span>
            <span className="tx-option-what">
              Then you can send this computer work from anywhere, and it runs with your files. Loki
              asks you once more. Leave it off if you only want to see how the computer is doing.
            </span>
          </span>
          <input type="checkbox" checked={loki} onChange={(e) => setLoki(e.target.checked)} />
        </label>
      ) : null}
      <p className="tx-card-note" id="link-code-hint">
        {filled
          ? "Say yes only if you just asked for this. Whoever sends you such a page wants their computer on your account."
          : "Use only a code you see on a computer of yours. Whoever sends you one wants theirs on your account."}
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
          {state === "busy" ? "Linking…" : filled ? "Yes, it’s mine" : "Link this computer"}
        </button>
        {filled ? (
          <a className="tx-btn" href="/me/computers">
            No
          </a>
        ) : null}
      </div>
    </form>
  );
}
