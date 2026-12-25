"use client";

import { useState } from "react";
import type { ComputerLine } from "@/lib/computer-words";
import { MAX_COMPUTER_NAME } from "@/lib/computers";
import { SteerComputer } from "./steer-computer";

const FAILED = "That did not go through. Nothing was changed; try again.";

async function change(body: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch("/api/account/computers", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * "Your computers": each computer linked to the account, with what it last
 * said about itself. Renaming changes what it is called here; unlinking takes
 * its key away at once, and is asked for twice because the computer then has
 * to be linked again by hand.
 */
export function MyComputers({ initial, setups }: { initial: ComputerLine[]; setups: number }) {
  const [computers, setComputers] = useState(initial);
  const [kept, setKept] = useState(setups);
  const [open, setOpen] = useState<{ id: string; what: "rename" | "unlink" } | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(body: Record<string, unknown>, then: () => void) {
    setBusy(true);
    setError(null);
    const ok = await change(body);
    setBusy(false);
    if (!ok) return setError(FAILED);
    then();
    setOpen(null);
  }

  return (
    <>
      {computers.length === 0 ? (
        <p className="tx-card-note tx-card-note-first">
          No computer is linked. On a Tlonix computer, open a terminal and type{" "}
          <code>tlonix account link</code>. It shows a code; you type the code here. If it does not
          know <code>account</code>, update the computer and start it again first.
        </p>
      ) : (
        <ul className="tx-computers">
          {computers.map((computer) => (
            <li key={computer.id} data-mood={computer.mood}>
              <div className="tx-computer-head">
                <span className="tx-computer-sign" aria-hidden="true" />
                <span className="tx-option-name">{computer.name}</span>
                {computer.version ? (
                  <span className="tx-computer-version">{computer.version}</span>
                ) : null}
              </div>
              <p className="tx-option-what">{computer.state}</p>
              <p className="tx-option-what">{computer.heard}</p>
              <SteerComputer computer={computer} />
              {open?.id === computer.id && open.what === "rename" ? (
                <form
                  className="tx-computer-edit"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = name.trim();
                    void act({ action: "rename", id: computer.id, name: next }, () =>
                      setComputers((now) =>
                        now.map((c) => (c.id === computer.id ? { ...c, name: next } : c)),
                      ),
                    );
                  }}
                >
                  <input
                    className="tx-row-input tx-computer-name"
                    value={name}
                    onChange={(event) => setName(event.target.value.slice(0, MAX_COMPUTER_NAME))}
                    aria-label={`A new name for ${computer.name}`}
                    autoFocus
                  />
                  <button type="submit" className="tx-btn primary" disabled={busy || !name.trim()}>
                    Save
                  </button>
                  <button type="button" className="tx-btn" onClick={() => setOpen(null)}>
                    Cancel
                  </button>
                </form>
              ) : open?.id === computer.id ? (
                <div className="tx-computer-edit">
                  <p className="tx-option-what">
                    Its key stops working now. Nothing on the computer changes; to see it here again
                    you link it again.
                  </p>
                  <button
                    type="button"
                    className="tx-btn primary"
                    disabled={busy}
                    onClick={() =>
                      void act({ action: "remove", id: computer.id }, () =>
                        setComputers((now) => now.filter((c) => c.id !== computer.id)),
                      )
                    }
                  >
                    Unlink {computer.name}
                  </button>
                  <button type="button" className="tx-btn" onClick={() => setOpen(null)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <div className="tx-computer-actions">
                  <button
                    type="button"
                    className="tx-btn quiet"
                    onClick={() => {
                      setName(computer.name);
                      setError(null);
                      setOpen({ id: computer.id, what: "rename" });
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="tx-btn quiet"
                    onClick={() => {
                      setError(null);
                      setOpen({ id: computer.id, what: "unlink" });
                    }}
                  >
                    Unlink
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p className="tx-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="tx-card-actions">
        <a className="tx-btn primary" href="/link">
          Link a computer
        </a>
      </div>
      {kept > 0 ? (
        <>
          <p className="tx-card-note">
            {kept === 1 ? "One setup is" : `${kept} setups are`} kept here, encrypted with your
            phrase. We cannot read {kept === 1 ? "it" : "them"}. A new computer can become like one
            of yours with <code>tlonix setup restore</code>.
          </p>
          <div className="tx-card-actions">
            <button
              type="button"
              className="tx-btn"
              disabled={busy}
              onClick={() => void act({ action: "forget-setups" }, () => setKept(0))}
            >
              Forget {kept === 1 ? "it" : "them"}
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}
