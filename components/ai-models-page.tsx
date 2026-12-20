"use client";

import { ModelSheet } from "@bitbaum/chatkit/react";
import { useState } from "react";
import { TLONIX_VENDORS, checkByokKey, shortModel, useAskModel } from "@/components/ask-model";
import { SITE } from "@/lib/site";

export function AiModelsClient({ initialFreeModels }: { initialFreeModels: string[] }) {
  const prefs = useAskModel();
  const [open, setOpen] = useState(false);
  const freeModels = prefs.freeModels.length > 0 ? prefs.freeModels : initialFreeModels;
  const activeLabel = prefs.byok
    ? `${prefs.byok.vendor} · ${shortModel(prefs.byok.model)} (your key)`
    : prefs.freePick
      ? `${shortModel(prefs.freePick)} (picked from free chain)`
      : prefs.lastServed
        ? `Automatic — last answered by ${shortModel(prefs.lastServed)}`
        : freeModels[0]
          ? `Automatic — starting with ${shortModel(freeModels[0])}`
          : "Automatic free chain";

  return (
    <>
      <section className="tx-section" aria-labelledby="active-model-title">
        <h2 id="active-model-title">Active model in {SITE.guide}</h2>
        <p className="tx-hint">
          Currently: <strong style={{ color: "var(--ink-1)" }}>{activeLabel}</strong>
        </p>
        <div className="tx-row-actions">
          <button type="button" className="tx-btn primary" onClick={() => setOpen(true)}>
            {prefs.byok ? "Change model or API key" : "Choose model or connect your own key"}
          </button>
          {prefs.byok ? (
            <button type="button" className="tx-btn" onClick={() => prefs.setByok(null)}>
              Switch back to free models
            </button>
          ) : null}
          <a className="tx-btn" href="/ask/embed">
            Open {SITE.guide} chat
          </a>
        </div>
      </section>

      <section className="tx-section" aria-labelledby="free-chain-title">
        <h2 id="free-chain-title">Free model chain (no account or key needed)</h2>
        <p className="tx-hint">
          Powered by <code>@bitbaum/ai-kit</code> with automatic failover across free providers.
          Click any model below to ask it first, or leave on automatic.
        </p>
        {freeModels.length > 0 ? (
          <div className="tx-ai-pills">
            <button
              type="button"
              className={`tx-ai-pill${!prefs.byok && !prefs.freePick ? " on" : ""}`}
              onClick={() => prefs.setFreePick("")}
            >
              Automatic (recommended)
            </button>
            {freeModels.map((id) => (
              <button
                key={id}
                type="button"
                className={`tx-ai-pill${!prefs.byok && prefs.freePick === id ? " on" : ""}`}
                onClick={() => prefs.setFreePick(id)}
                title={id}
              >
                {shortModel(id)}
              </button>
            ))}
          </div>
        ) : (
          <p className="tx-hint">No free provider key is active on this server right now.</p>
        )}
      </section>

      <section className="tx-section" aria-labelledby="providers-title">
        <h2 id="providers-title">Bring your own frontier model</h2>
        <p className="tx-hint">
          Connect any of these 10 providers in one click. Your key is tested live against the
          provider, stored only in your browser&rsquo;s local storage, and never logged or saved on
          Tlonix servers.
        </p>
        <div className="tx-ai-grid">
          {TLONIX_VENDORS.map((vendor) => (
            <div key={vendor.id} className="tx-ai-card">
              <div className="tx-ai-card-head">
                <strong>{vendor.label}</strong>
                {vendor.keyUrl ? (
                  <a href={vendor.keyUrl} target="_blank" rel="noreferrer noopener">
                    Get key ↗
                  </a>
                ) : null}
              </div>
              {vendor.modelExample ? (
                <p className="tx-hint">
                  e.g. <code>{vendor.modelExample}</code>
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section className="tx-section" aria-labelledby="desktop-ai-title">
        <h2 id="desktop-ai-title">On your Tlonix desktop (including offline Ollama)</h2>
        <p className="tx-hint">
          On Linux, Desktop {SITE.guide} (<code>Meta+Space</code>) supports both completely offline
          local weights via Ollama and any OpenAI-compatible, Anthropic, or Gemini endpoint in your{" "}
          <code>flake.nix</code>:
        </p>
        <pre className="tx-code">
          <code>{`# Offline local model on your own machine:
tlonix.ai.local.enable = true;

# Or connect any OpenAI-compatible provider (OpenRouter, DeepSeek, Groq, llama.cpp):
tlonix.guide.provider = {
  kind = "openai-compat";
  baseUrl = "https://openrouter.ai/api/v1";
  model = "anthropic/claude-sonnet-4";
};`}</code>
        </pre>
      </section>

      <ModelSheet
        open={open}
        onClose={() => setOpen(false)}
        vendors={TLONIX_VENDORS}
        current={prefs.byok}
        check={checkByokKey}
        onSave={(choice) => {
          prefs.setByok(choice);
          setOpen(false);
        }}
        onClear={() => prefs.setByok(null)}
        freeModels={freeModels}
        freePick={prefs.freePick}
        onFreePick={(picked) => {
          prefs.setFreePick(picked);
          setOpen(false);
        }}
        format={shortModel}
        labels={{
          title: `Model powering ${SITE.guide}`,
          lead: "Pick a free model or connect your own key for any frontier model.",
          safetyTitle: "Your key stays in your browser",
          safetyBody:
            "Stored only in this browser's local storage and forwarded per request — Tlonix never saves or logs your API key.",
        }}
      />
    </>
  );
}
