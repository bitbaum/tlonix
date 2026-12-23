"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MAX_NAME } from "@/lib/profile";

type Profile = { name: string; avatarInitial: string | null };

const ERRORS: Record<string, string> = {
  invalid_name:
    "That name has characters we cannot keep. Letters, digits and punctuation, at most 80.",
  invalid_initial: "The letter is one letter, digit or symbol.",
  rate_limited: "That was a lot of saving. Try again in a minute.",
};

/**
 * What a person is called here, and the letter on their avatar. Both are
 * optional, and both are seen by nobody else: they are what the account menu
 * shows. Saved to /api/account/profile; the name is the account's own.
 */
export function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [letter, setLetter] = useState(initial.avatarInitial ?? "");
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const changed = name !== initial.name || letter !== (initial.avatarInitial ?? "");

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ name, avatarInitial: letter || null }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(ERRORS[body?.error ?? ""] ?? "That did not save. Nothing was changed; try again.");
        setState("idle");
        return;
      }
      setState("saved");
      router.refresh();
    } catch {
      setError("That did not save. Nothing was changed; try again.");
      setState("idle");
    }
  }

  return (
    <form className="tx-rows" onSubmit={save}>
      <label className="tx-row">
        <span className="tx-row-label">Name</span>
        <input
          id="profile-name"
          className="tx-row-input"
          value={name}
          onChange={(e) => {
            setName(e.target.value.slice(0, MAX_NAME));
            setState("idle");
          }}
          maxLength={MAX_NAME}
          autoComplete="nickname"
          placeholder="Any name, or none"
        />
      </label>
      <label className="tx-row">
        <span className="tx-row-label">Letter on your avatar</span>
        <input
          id="profile-initial"
          className="tx-row-input tx-row-input-short"
          value={letter}
          onChange={(e) => {
            setLetter(e.target.value.trim().slice(0, 4));
            setState("idle");
          }}
          maxLength={4}
          autoComplete="off"
          spellCheck={false}
          placeholder="·"
        />
      </label>
      <p className="tx-card-note">
        Only you see them, in your account menu. With no letter, the avatar shows the first letters
        of your name.
      </p>
      {error && (
        <p className="tx-error" role="alert">
          {error}
        </p>
      )}
      <div className="tx-card-actions">
        <button type="submit" className="tx-btn primary" disabled={state === "busy" || !changed}>
          {state === "busy" ? "Saving…" : "Save"}
        </button>
        {state === "saved" && (
          <span className="tx-hint" role="status">
            Saved.
          </span>
        )}
      </div>
    </form>
  );
}
