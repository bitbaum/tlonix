"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import { ModelSheet } from "@bitbaum/chatkit/react";
import { useEffect, useState } from "react";
import {
  TLONIX_VENDORS,
  asChoice,
  checkByokKey,
  chooseOwn,
  connectOpenRouter,
  connected,
  dollars,
  forgetOwn,
  shortModel,
  useAskModel,
  useMarket,
} from "@/components/ask-model";
import { Group } from "@/components/portal/shell";
import type { Choice } from "@/lib/ask/protocol";
import { renderProviderSnippet } from "@/lib/profile";
import { SITE } from "@/lib/site";

/**
 * The Models screen. Three choices first, because nobody should have to study
 * the market to get a good answer; every model with its price is one tap
 * further. Everything on it is read from what is running: the free
 * models are the ones this server has a working link to at this moment, and
 * the providers are the list the server accepts a key for. Nothing is named
 * here that is not in one of those two lists.
 */
export function AiModelsClient({ initialFreeModels }: { initialFreeModels: string[] }) {
  const prefs = useAskModel();
  const [open, setOpen] = useState(false);
  const { connection, setConnection, strong, all, strongest, value } = useMarket();
  const [refused, setRefused] = useState(false);
  const { own, setOwn } = prefs;

  // Back from OpenRouter (lib/routes/own.ts sends the answer along).
  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get("connected");
    if (!back) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (back === "yes") connected();
    // After this drawing, not within it: the address is only known in the browser.
    else queueMicrotask(() => setRefused(true));
  }, []);

  const freeModels = prefs.freeModels.length > 0 ? prefs.freeModels : initialFreeModels;
  const named = own?.model ?? prefs.freePick;
  const choices: { id: Choice; name: string; what: string }[] = [
    {
      id: "auto",
      name: "Automatic",
      what:
        all && value
          ? `Good enough for most questions, at the lowest price. Now ${value.name}, ${dollars(value.per100)} for 100 questions. When it is silent, a free one answers.`
          : value
            ? `Free: the first free model that answers. Once OpenRouter is connected, a better one, ${dollars(value.per100)} for 100 questions.`
            : "Free: the first free model that answers.",
    },
    {
      id: "strongest",
      name: "Strongest",
      what: strongest
        ? `The best there is. Now ${strongest.name}, ${dollars(strongest.per100)} for 100 questions.${all ? "" : " Needs OpenRouter, connected once."}`
        : "The best there is. The list of models cannot be reached right now.",
    },
    { id: "free", name: "Free", what: "Only free models, never on your bill." },
  ];
  const choose = (choice: Choice) => {
    if (choice === "strongest" && !all) connectOpenRouter("strongest");
    else prefs.setChoice(choice);
  };
  const example = BYOK_VENDORS[0];

  return (
    <>
      <Group title={`Who answers for ${SITE.guide}`}>
        <div
          className="tx-options"
          role="radiogroup"
          aria-label={`Who answers for ${SITE.guide}`}
          data-testid="model-choices"
        >
          {choices.map((one) => (
            <label key={one.id} className="tx-option">
              <input
                type="radio"
                name="tx-choice"
                checked={!named && prefs.choice === one.id}
                disabled={one.id === "strongest" && !all && connection?.canConnect === false}
                onChange={() => choose(one.id)}
              />
              <span className="tx-option-name">{one.name}</span>
              <span className="tx-option-what">{one.what}</span>
            </label>
          ))}
          {named ? (
            <label className="tx-option">
              <input type="radio" name="tx-choice" checked readOnly />
              <span className="tx-option-name">{shortModel(named)}</span>
              <span className="tx-option-what">
                {own ? "The one you named, on your own bill." : "The free one you named."}
              </span>
            </label>
          ) : null}
        </div>
        <div className="tx-card-actions">
          <a className="tx-btn primary" href="/ask/embed">
            Ask {SITE.guide}
          </a>
        </div>
        {prefs.lastServed ? (
          <p className="tx-card-note" data-testid="model-now">
            The last answer came from {shortModel(prefs.lastServed)}.
          </p>
        ) : null}
      </Group>

      <Group title="Stronger models, one sign-in">
        <p className="tx-card-note tx-card-note-first">
          {all
            ? "OpenRouter is connected. You pay there, only for what you ask, up to the limit you set."
            : "OpenRouter serves the models of every company. You say yes there once, set a limit, and pay them only for what you ask."}
        </p>
        {refused ? (
          <p className="tx-card-note" role="alert">
            OpenRouter did not connect. Nothing was changed; you can try again.
          </p>
        ) : null}
        {connection && !all && connection.canConnect ? (
          <div className="tx-card-actions">
            <button type="button" className="tx-btn primary" onClick={() => connectOpenRouter()}>
              Continue with OpenRouter
            </button>
          </div>
        ) : null}
        {all ? (
          <div className="tx-card-actions">
            {connection?.manage ? (
              <a
                className="tx-btn"
                href={connection.manage}
                target="_blank"
                rel="noreferrer noopener"
              >
                Your limit at OpenRouter
              </a>
            ) : null}
            <button
              type="button"
              className="tx-btn"
              onClick={() => {
                forgetOwn();
                setConnection({ connected: false, canConnect: true });
              }}
            >
              Disconnect
            </button>
          </div>
        ) : null}
      </Group>

      <Group title="Every model">
        <details className="tx-fold">
          <summary>The best of each company, with its price</summary>
          {strong && strong.length > 0 ? (
            <div
              className="tx-options"
              data-testid="strong-models"
              {...(all ? { role: "radiogroup", "aria-label": "Strong models" } : {})}
            >
              {strong.map((m) => {
                const words = (
                  <>
                    <span className="tx-option-name">{m.name}</span>
                    <span className="tx-option-what">
                      {m.company}, {dollars(m.per100)} for 100 questions. Strength {m.score}
                      {m.open ? ", open" : ""}
                      {m.exam ? `. Our own test: ${m.exam.right} of ${m.exam.of}` : ""}
                      {m.value ? ". Automatic uses this one" : ""}
                    </span>
                  </>
                );
                return all ? (
                  <label key={m.id} className="tx-option">
                    <input
                      type="radio"
                      name="tx-strong"
                      checked={own?.vendor === "openrouter" && own.model === m.id}
                      onChange={() => setOwn({ vendor: "openrouter", model: m.id })}
                    />
                    {words}
                  </label>
                ) : (
                  <div key={m.id} className="tx-option">
                    {words}
                  </div>
                );
              })}
            </div>
          ) : strong ? (
            <p className="tx-card-note">The list of models cannot be reached right now.</p>
          ) : null}
          <p className="tx-card-note">
            Strength is the Artificial Analysis index, as OpenRouter publishes it: higher is better.
            Open means that others than its maker may run it. A question about a whole research
            paper costs several times as much. Your questions go only to hosts that say they do not
            train on them, whoever made the model.
          </p>
        </details>
        <details className="tx-fold">
          <summary>The free ones</summary>
          {freeModels.length > 0 ? (
            <div className="tx-options" role="radiogroup" aria-label="Free models">
              {freeModels.map((id) => (
                <label key={id} className="tx-option">
                  <input
                    type="radio"
                    name="tx-free"
                    checked={!own && prefs.freePick === id}
                    onChange={() => prefs.setFreePick(id)}
                  />
                  <span className="tx-option-name">{shortModel(id)}</span>
                  {id !== shortModel(id) ? (
                    <span className="tx-option-what tx-mono">{id}</span>
                  ) : null}
                </label>
              ))}
            </div>
          ) : (
            <p className="tx-card-note">No free model can be reached right now.</p>
          )}
        </details>
      </Group>

      <Group title="A key of your own">
        <p className="tx-card-note tx-card-note-first">
          If you already have a key from one of these, {SITE.guide} asks the model you name, on your
          own bill. A subscription such as ChatGPT Plus or Claude Pro is not a key: companies bill
          the two apart.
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
            {own ? "Change the key or the model" : "Enter a key"}
          </button>
        </div>
      </Group>

      <Group title="On a Tlonix computer">
        <p className="tx-card-note tx-card-note-first">
          This page is about the website. On the desktop you choose in {SITE.guide}&apos;s own
          window, under Models: a model on the computer, your ChatGPT plan, your own Claude, or your
          own key. The same can be written into the configuration. A model that runs on the computer
          itself, with no network:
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
        current={asChoice(own)}
        check={checkByokKey}
        onSave={(choice) =>
          void chooseOwn(choice).then((ok) => {
            if (!ok) return;
            setOpen(false);
            setConnection({ connected: true, canConnect: true, vendor: choice.vendor });
          })
        }
        onClear={() => {
          forgetOwn();
          setConnection({ connected: false, canConnect: true });
        }}
        format={shortModel}
        labels={{
          title: "A key of your own",
          lead: "Paste it, and choose which of its models answers.",
          strongest: "suggested",
          remove: "Disconnect",
          safetyTitle: "Where your key goes",
          safetyBody:
            "Into a cookie of this browser, encrypted, which no script can read. Our server opens it to ask your question and keeps no copy, in no log.",
        }}
      />
    </>
  );
}
