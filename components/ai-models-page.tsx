"use client";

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
import { Group, Setting } from "@/components/portal/shell";
import type { Choice } from "@/lib/ask/protocol";
import { SITE } from "@/lib/site";

/**
 * The AI screen, in the order of the questions people have: who answers now,
 * what could be connected, what a Tlonix computer adds, and every model for
 * whoever wants to look. Each state says only what is true in it: somebody
 * with nothing connected reads that it is free, somebody connected chooses.
 * Nothing is named here that the server does not list at this moment.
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
  // A key for one company, where OpenRouter (`all`) reaches every company.
  const keyOf =
    connection?.connected && !all
      ? (TLONIX_VENDORS.find((vendor) => vendor.id === connection.vendor)?.label ?? "Your company")
      : null;
  const others = TLONIX_VENDORS.filter((vendor) => vendor.id !== "openrouter");
  const disconnect = () => {
    forgetOwn();
    setConnection({ connected: false, canConnect: true });
  };
  // Only said to somebody who can choose: without a connection a free model answers, and that is all.
  const choices: { id: Choice; name: string; what: string }[] = [
    {
      id: "auto",
      name: "Automatic",
      what: value
        ? `Good and cheap: ${value.name}, ${dollars(value.per100)} for 100 questions. If it is silent, a free one answers.`
        : "Good and cheap. If it is silent, a free one answers.",
    },
    {
      id: "strongest",
      name: "Strongest",
      what: strongest
        ? `The best there is: ${strongest.name}, ${dollars(strongest.per100)} for 100 questions.`
        : "The best there is. The list of models cannot be reached right now.",
    },
    { id: "free", name: "Free", what: "Only free models. Nothing on your bill." },
  ];

  return (
    <>
      <Group title="Who answers now">
        {!connection ? (
          <p className="tx-card-note" role="status">
            One moment…
          </p>
        ) : all ? (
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
                  onChange={() => prefs.setChoice(one.id)}
                />
                <span className="tx-option-name">{one.name}</span>
                <span className="tx-option-what">{one.what}</span>
              </label>
            ))}
            {named ? (
              <label className="tx-option">
                <input type="radio" name="tx-choice" checked readOnly />
                <span className="tx-option-name">{shortModel(named)}</span>
                <span className="tx-option-what">The one you picked from the list below.</span>
              </label>
            ) : null}
          </div>
        ) : (
          <div data-testid="model-choices">
            <Setting
              name={own ? shortModel(own.model) : named ? shortModel(named) : "Free AI"}
              what={
                own
                  ? `With your key, on your own bill at ${keyOf ?? "its company"}.`
                  : named
                    ? "The free model you picked. It costs nothing."
                    : "It costs nothing and needs no account. If one free model is busy, the next one answers."
              }
            >
              {named ? (
                <button type="button" className="tx-btn" onClick={() => prefs.setChoice("auto")}>
                  Use any free one
                </button>
              ) : null}
            </Setting>
          </div>
        )}
        <div className="tx-card-actions">
          <a className="tx-btn primary" href="/ask/embed">
            Ask {SITE.guide}
          </a>
          {prefs.lastServed ? (
            <span className="tx-option-what" data-testid="model-now">
              The last answer came from {shortModel(prefs.lastServed)}.
            </span>
          ) : null}
        </div>
      </Group>

      <Group title="Connections">
        {refused ? (
          <p className="tx-card-note" role="alert">
            OpenRouter did not connect. Nothing was changed; you can try again.
          </p>
        ) : null}
        <Setting
          name="OpenRouter"
          what={
            all
              ? "Connected. You pay OpenRouter for what you ask, up to the limit you set there."
              : `The strong models of every company, with one sign-in. You set a limit and pay only for what you ask${value ? `: ${dollars(value.per100)} for 100 questions with a good, cheap one` : ""}.`
          }
        >
          {all ? (
            <>
              {connection?.manage ? (
                <a
                  className="tx-btn"
                  href={connection.manage}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Limit
                </a>
              ) : null}
              <button type="button" className="tx-btn" onClick={disconnect}>
                Disconnect
              </button>
            </>
          ) : connection?.canConnect ? (
            <button type="button" className="tx-btn primary" onClick={() => connectOpenRouter()}>
              Connect
            </button>
          ) : null}
        </Setting>
        <Setting
          name="A key of your own"
          what={
            keyOf
              ? own
                ? `Connected: ${keyOf}.`
                : `Connected: ${keyOf}. It is not used now, because you chose a free model.`
              : `If you already have one from ${others
                  .slice(0, 3)
                  .map((vendor) => vendor.label)
                  .join(", ")} or ${others.length - 3} more.`
          }
        >
          {keyOf ? (
            <button type="button" className="tx-btn" onClick={disconnect}>
              Disconnect
            </button>
          ) : null}
          {connection?.canConnect ? (
            <button type="button" className="tx-btn" onClick={() => setOpen(true)}>
              {keyOf ? "Change" : "Add a key"}
            </button>
          ) : null}
        </Setting>
        <p className="tx-card-note">
          A connection is kept in this browser, encrypted. On another device you connect again.
        </p>
      </Group>

      <Group title="On a Tlonix computer">
        <Setting
          name="Your ChatGPT plan"
          what="You sign in with ChatGPT and use the plan you already pay for."
        />
        <Setting
          name="Your Claude plan"
          what="Through Claude Code, where you have it on the computer."
        />
        <Setting
          name="A model on the computer itself"
          what="Free, private, and without internet. It needs a strong computer."
        />
        <p className="tx-card-note">
          You choose these on the computer, in {SITE.guide}&apos;s window under Models. A website
          like this one may not use a ChatGPT or Claude plan.
        </p>
      </Group>

      <Group title="All models">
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
        onClear={disconnect}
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
