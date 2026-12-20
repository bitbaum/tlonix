"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  AI_PROVIDERS,
  BACKUP_BACKENDS,
  HARDWARE_PROFILES,
  MAX_FLAKE_URL,
  SKY_LOOKS,
  TERMINALS,
  WORLD_CHOICES,
  renderFlakeSnippet,
  type MachinePrefs,
} from "@/lib/profile";

/**
 * The Tlonix Machine Workbench on /me.
 *
 * Lets a signed-in person record their flake repository, preferred terminal
 * (Kitty + Zellij, Ghostty, Alacritty, WezTerm, Konsole), hardware profile,
 * sky look, AI provider, encrypted backup backend, and favourite Worlds —
 * and generates a live, copyable NixOS snippet matching their choices.
 * Everything here stays optional and works identically on the desktop without
 * an account.
 */
export function MachineWorkbench({ initial }: { initial: MachinePrefs }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState<MachinePrefs>(initial);
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const snippet = useMemo(() => renderFlakeSnippet(prefs), [prefs]);

  function patch<K extends keyof MachinePrefs>(key: K, value: MachinePrefs[K]) {
    setPrefs((prev) => ({ ...prev, [key]: value }));
    setState("idle");
  }

  function toggleWorld(id: string) {
    setPrefs((prev) => ({
      ...prev,
      favoriteWorlds: prev.favoriteWorlds.includes(id)
        ? prev.favoriteWorlds.filter((w) => w !== id)
        : [...prev.favoriteWorlds, id],
    }));
    setState("idle");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ preferences: prefs }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(
          body?.error === "invalid_preferences"
            ? "Check the flake URL (must start with https://, git@, github:, gitlab: or codeberg:)."
            : "Could not save machine preferences. Try again.",
        );
        setState("idle");
        return;
      }
      setState("saved");
      router.refresh();
    } catch {
      setError("Could not save machine preferences. Try again.");
      setState("idle");
    }
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <form className="tx-form" onSubmit={save}>
      <p className="tx-hint">
        Keep your Tlonix setup in one place so a new laptop can be rebuilt in minutes. Everything
        here can also be set locally in your flake or in Virgil with no account at all.
      </p>

      <div className="tx-field">
        <label htmlFor="tx-flake-url">Machine flake repository (optional)</label>
        <input
          id="tx-flake-url"
          className="tx-input"
          type="text"
          value={prefs.flakeUrl}
          onChange={(e) => patch("flakeUrl", e.target.value.slice(0, MAX_FLAKE_URL))}
          placeholder="https://github.com/you/my-tlonix  or  github:you/my-tlonix"
          autoComplete="off"
          spellCheck={false}
        />
        <p className="tx-hint">
          Where Layer 1 (your text-only system recipe) lives. Never put passwords or personal files
          inside a public flake.
        </p>
      </div>

      <div className="tx-wb-grid">
        <fieldset className="tx-field tx-languages">
          <legend>Hardware profile</legend>
          <div className="tx-chips">
            {HARDWARE_PROFILES.map((mode) => (
              <label key={mode} className="tx-chip">
                <input
                  type="radio"
                  name="tx-hw-profile"
                  checked={prefs.hardwareProfile === mode}
                  onChange={() => patch("hardwareProfile", mode)}
                />
                <span>{mode === "full" ? "Full" : "Light (old laptops)"}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="tx-field tx-languages">
          <legend>Sky look</legend>
          <div className="tx-chips">
            {SKY_LOOKS.map((look) => (
              <label key={look} className="tx-chip">
                <input
                  type="radio"
                  name="tx-sky-look"
                  checked={prefs.skyLook === look}
                  onChange={() => patch("skyLook", look)}
                />
                <span>
                  {look === "full" ? "Full (live)" : look === "calm" ? "Calm" : "Still (0.9% CPU)"}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="tx-field tx-languages">
        <legend>Preferred terminal</legend>
        <div className="tx-chips">
          {TERMINALS.map(([id, label]) => (
            <label key={id} className="tx-chip">
              <input
                type="radio"
                name="tx-terminal"
                checked={prefs.terminal === id}
                onChange={() => patch("terminal", id)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className="tx-hint">
          Compare terminals and apps on <a href="/apps.html">Apps &amp; switching</a>.
        </p>
      </fieldset>

      <div className="tx-wb-grid">
        <div className="tx-field">
          <label htmlFor="tx-ai-provider">Virgil AI provider</label>
          <select
            id="tx-ai-provider"
            className="tx-input"
            value={prefs.aiProvider}
            onChange={(e) => patch("aiProvider", e.target.value as MachinePrefs["aiProvider"])}
          >
            {AI_PROVIDERS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="tx-field">
          <label htmlFor="tx-backup-backend">Encrypted backup backend (Layer 2)</label>
          <select
            id="tx-backup-backend"
            className="tx-input"
            value={prefs.backupBackend}
            onChange={(e) =>
              patch("backupBackend", e.target.value as MachinePrefs["backupBackend"])
            }
          >
            {BACKUP_BACKENDS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="tx-field tx-languages">
        <legend>Favourite Worlds</legend>
        <div className="tx-chips">
          {WORLD_CHOICES.map(([id, label]) => (
            <label key={id} className="tx-chip">
              <input
                type="checkbox"
                checked={prefs.favoriteWorlds.includes(id)}
                onChange={() => toggleWorld(id)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="tx-snippet">
        <div className="tx-snippet-head">
          <span>Your generated NixOS snippet</span>
          <button type="button" className="tx-button tx-button-quiet" onClick={copySnippet}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <pre>
          <code>{snippet}</code>
        </pre>
      </div>

      {error && (
        <p className="tx-error" role="alert">
          {error}
        </p>
      )}

      <div className="tx-actions">
        <button type="submit" className="tx-button" disabled={state === "busy"}>
          {state === "busy" ? "Saving…" : "Save machine setup"}
        </button>
        {state === "saved" && <span className="tx-hint">Saved.</span>}
      </div>
    </form>
  );
}
