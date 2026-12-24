"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import { ModelSheet } from "@bitbaum/chatkit/react";
import { useState } from "react";
import { TLONIX_VENDORS, checkByokKey, shortModel, useAskModel } from "@/components/ask-model";
import { Group } from "@/components/portal/shell";
import { renderProviderSnippet } from "@/lib/profile";
import { SITE } from "@/lib/site";

/**
 * The Models screen. Everything on it is read from what is running: the free
 * models are the ones this server has a working link to at this moment, and
 * the providers are the list the server accepts a key for. Nothing is named
 * here that is not in one of those two lists.
 */
export function AiModelsClient({ initialFreeModels }: { initialFreeModels: string[] }) {
  const prefs = useAskModel();
  const [open, setOpen] = useState(false);
  const freeModels = prefs.freeModels.length > 0 ? prefs.freeModels : initialFreeModels;
  const automatic = !prefs.byok && !prefs.freePick;
  const now = prefs.byok
    ? `${shortModel(prefs.byok.model)}, with your own key`
    : prefs.freePick
      ? shortModel(prefs.freePick)
      : prefs.lastServed
        ? `Automatic. The last answer came from ${shortModel(prefs.lastServed)}.`
        : "Automatic";
  const example = BYOK_VENDORS[0];

  return (
    <>
      <Group title="Answering now">
        <p className="tx-now" data-testid="model-now">
          {now}
        </p>
        <div className="tx-card-actions">
          <a className="tx-btn primary" href="/ask/embed">
            Ask {SITE.guide}
          </a>
          {prefs.byok ? (
            <button type="button" className="tx-btn" onClick={() => prefs.setByok(null)}>
              Back to the free models
            </button>
          ) : null}
        </div>
      </Group>

      <Group title="Free">
        {freeModels.length > 0 ? (
          <>
            <div className="tx-options" role="radiogroup" aria-label="Free models">
              <label className="tx-option">
                <input
                  type="radio"
                  name="tx-free"
                  checked={automatic}
                  onChange={() => prefs.setFreePick("")}
                />
                <span className="tx-option-name">Automatic</span>
                <span className="tx-option-what">
                  The first one that answers. If it is busy, the next.
                </span>
              </label>
              {freeModels.map((id) => (
                <label key={id} className="tx-option">
                  <input
                    type="radio"
                    name="tx-free"
                    checked={!prefs.byok && prefs.freePick === id}
                    onChange={() => prefs.setFreePick(id)}
                  />
                  <span className="tx-option-name">{shortModel(id)}</span>
                  {id !== shortModel(id) ? (
                    <span className="tx-option-what tx-mono">{id}</span>
                  ) : null}
                </label>
              ))}
            </div>
            <p className="tx-card-note">
              These are the models this website can reach right now. Your question goes from here to
              our server and from there to the one that answers.
            </p>
          </>
        ) : (
          <p className="tx-card-note">No free model can be reached right now.</p>
        )}
      </Group>

      <Group title="A model you pay for">
        <p className="tx-card-note tx-card-note-first">
          With a key from one of these, {SITE.guide} asks the model you name, on your own bill. The
          key is kept in this browser. With each question it goes to our server, which passes it on
          to the provider and keeps no copy, in no log.
        </p>
        <ul className="tx-links">
          {TLONIX_VENDORS.map((vendor) => (
            <li key={vendor.id}>
              <span>{vendor.label}</span>
              {vendor.keyUrl ? (
                <a href={vendor.keyUrl} target="_blank" rel="noreferrer noopener">
                  Get a key
                </a>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="tx-card-actions">
          <button type="button" className="tx-btn" onClick={() => setOpen(true)}>
            {prefs.byok ? "Change the key or the model" : "Enter a key"}
          </button>
        </div>
      </Group>

      <Group title="On a Tlonix computer">
        <p className="tx-card-note tx-card-note-first">
          This page is about the website. On the desktop you choose in {SITE.guide}&apos;s own
          window, under Models: a model on the computer, your own Claude, or your own key. The same
          can be written into the configuration. A model that runs on the computer itself, with no
          network:
        </p>
        <pre className="tx-lines">
          <code>tlonix.ai.local.enable = true;</code>
        </pre>
        {example ? (
          <>
            <p className="tx-card-note">
              Or a provider of your own, by its address and the name of the model. For{" "}
              {example.label}:
            </p>
            <pre className="tx-lines" data-testid="provider-lines">
              <code>{renderProviderSnippet(example.baseUrl, "the model's name")}</code>
            </pre>
          </>
        ) : null}
        <p className="tx-card-note">
          More choices for the computer are on <a href="/machine">Machine</a>.
        </p>
      </Group>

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
          title: `The model that answers for ${SITE.guide}`,
          lead: "A free one, or one you pay for with your own key.",
          safetyTitle: "Where your key goes",
          safetyBody:
            "It is kept in this browser. With each question it goes to our server, which passes it on to the provider and keeps no copy, in no log.",
        }}
      />
    </>
  );
}
