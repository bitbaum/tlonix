"use client";

import { DictationField } from "@bitbaum/chatkit/react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LANGUAGES, MAX_LANGUAGES, MAX_NAME } from "@/lib/profile";

type Profile = { name: string; avatarInitial: string | null; languages: string[] };

const ERRORS: Record<string, string> = {
  invalid_name:
    "That name has characters we cannot keep. Letters, digits and punctuation, at most 80.",
  invalid_initial: "The initial is one letter, digit or symbol.",
  invalid_languages: `Choose at most ${MAX_LANGUAGES} languages.`,
  rate_limited: "That was a lot of saving. Try again in a minute.",
};

/**
 * The profile: what the person is called, the letter on their avatar, the
 * languages they read. Everything is optional. Saved to /api/account/profile;
 * the name is the account's own (the one the menu shows).
 */
export function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [letter, setLetter] = useState(initial.avatarInitial ?? "");
  const [languages, setLanguages] = useState<string[]>(initial.languages);
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  function toggle(tag: string) {
    setState("idle");
    setLanguages((now) => (now.includes(tag) ? now.filter((t) => t !== tag) : [...now, tag]));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ name, avatarInitial: letter || null, languages }),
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
    <form className="tx-form" onSubmit={save}>
      <div className="tx-field">
        <DictationField
          id="profile-name"
          label="What should we call you?"
          value={name}
          onValueChange={(value) => {
            setName(value.slice(0, MAX_NAME));
            setState("idle");
          }}
          multiline={false}
          maxLength={MAX_NAME}
          inputProps={{ autoComplete: "nickname" }}
          voice={{ transcribeUrl: "/api/transcribe", maxRecordingMs: 15_000 }}
          hint="Any name, or none. It is shown only to you, in your account menu."
        />
      </div>

      <div className="tx-field">
        <label htmlFor="profile-initial">The letter on your avatar</label>
        <input
          id="profile-initial"
          className="tx-input tx-input-initial"
          value={letter}
          onChange={(e) => {
            setLetter(e.target.value.trim().slice(0, 4));
            setState("idle");
          }}
          maxLength={4}
          autoComplete="off"
          spellCheck={false}
        />
        <p className="tx-hint">One letter, digit or symbol. Empty: the initials of your name.</p>
      </div>

      <fieldset className="tx-field tx-languages">
        <legend>Languages you read</legend>
        <div className="tx-chips">
          {LANGUAGES.map(([tag, label]) => (
            <label key={tag} className="tx-chip" lang={tag}>
              <input
                type="checkbox"
                checked={languages.includes(tag)}
                onChange={() => toggle(tag)}
                disabled={!languages.includes(tag) && languages.length >= MAX_LANGUAGES}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className="tx-hint">
          Up to {MAX_LANGUAGES}. For now this is only kept; later it can pick the pages and works
          you see.
        </p>
      </fieldset>

      {error && (
        <p className="tx-error" role="alert">
          {error}
        </p>
      )}
      <div className="tx-actions">
        <button type="submit" className="tx-button tx-button-primary" disabled={state === "busy"}>
          {state === "busy" ? "Saving…" : "Save profile"}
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
