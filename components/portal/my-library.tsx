"use client";

import { useState } from "react";

export type SavedEntry = { workId: string; title: string | null; savedAt: string };

/**
 * "My library": the works saved from the site's Library, oldest first, each a
 * link back to its entry. Removing one here is the same as un-starring it
 * there. With nothing saved, it says where the stars are.
 */
export function MyLibrary({ initial }: { initial: SavedEntry[] }) {
  const [entries, setEntries] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(workId: string) {
    setBusy(workId);
    setError(null);
    try {
      const res = await fetch("/api/library/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ workId, saved: false }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setEntries((now) => now.filter((e) => e.workId !== workId));
    } catch {
      setError("That did not go through. The work is still saved; try again.");
    } finally {
      setBusy(null);
    }
  }

  if (entries.length === 0) {
    return (
      <p className="tx-hint">
        Nothing saved yet. Every work in the <a href="/library.html">Library</a> has a star while
        you are signed in; a work you star is kept here.
      </p>
    );
  }

  return (
    <>
      {error && (
        <p className="tx-error" role="alert">
          {error}
        </p>
      )}
      <ul className="tx-saved">
        {entries.map((entry) => (
          <li key={entry.workId}>
            <a href={`/library.html#${encodeURIComponent(entry.workId)}`}>
              <span className="tx-saved-id">{entry.workId.toUpperCase()}</span>{" "}
              <cite>{entry.title ?? "A work no longer on the shelf"}</cite>
            </a>
            <button
              type="button"
              className="tx-button tx-button-quiet"
              onClick={() => remove(entry.workId)}
              disabled={busy === entry.workId}
              aria-label={`Remove ${entry.title ?? entry.workId} from my library`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
