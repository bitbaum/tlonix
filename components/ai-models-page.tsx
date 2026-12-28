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
  forgetOwn,
  shortModel,
  useAskModel,
} from "@/components/ask-model";
import { Group } from "@/components/portal/shell";
import type { StrongModel } from "@/lib/ask/strong";
import { renderProviderSnippet } from "@/lib/profile";
import { SITE } from "@/lib/site";

interface Connection {
  connected: boolean;
  canConnect: boolean;
  vendor?: string;
  manage?: string;
}

/** "about 2 cents", "about $3.40": what a hundred questions cost. */
export function priceOf(per100: number): string {
  if (per100 < 0.01) return "less than a cent";
  if (per100 < 0.995) {
    const cents = Math.round(per100 * 100);
    return `about ${cents} ${cents === 1 ? "cent" : "cents"}`;
  }
  return `about $${per100.toFixed(2)}`;
}

/**
 * The Models screen. Everything on it is read from what is running: the free
 * models are the ones this server has a working link to at this moment, and
 * the providers are the list the server accepts a key for. Nothing is named
 * here that is not in one of those two lists.
 */
export function AiModelsClient({ initialFreeModels }: { initialFreeModels: string[] }) {
  const prefs = useAskModel();
  const [open, setOpen] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [strong, setStrong] = useState<StrongModel[] | null>(null);
  const [refused, setRefused] = useState(false);
  const { own, setOwn } = prefs;

  useEffect(() => {
    let gone = false;
    const get = <T,>(path: string): Promise<T | null> =>
      fetch(path)
        .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
        .catch(() => null);
    void Promise.all([
      get<Connection>("/api/ask/own"),
      get<{ models: StrongModel[] }>("/api/ask/strong"),
    ]).then(([held, list]) => {
      if (gone) return;
      const models = list?.models ?? [];
      setConnection(held);
      setStrong(models);
      // Back from OpenRouter (lib/routes/own.ts sends the answer along).
      const back = new URLSearchParams(window.location.search).get("connected");
      if (!back) return;
      window.history.replaceState(null, "", window.location.pathname);
      setRefused(back !== "yes");
      const first = models.find((m) => m.value) ?? models[0];
      if (back === "yes" && held?.connected && first)
        setOwn({ vendor: "openrouter", model: first.id });
    });
    return () => {
      gone = true;
    };
  }, [setOwn]);

  const signedIn = connection?.connected === true && connection.vendor === "openrouter";
  const freeModels = prefs.freeModels.length > 0 ? prefs.freeModels : initialFreeModels;
  const automatic = !prefs.own && !prefs.freePick;
  const now = prefs.own
    ? `${shortModel(prefs.own.model)}, on your own bill`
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
          {prefs.own ? (
            <button type="button" className="tx-btn" onClick={() => prefs.setOwn(null)}>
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
                    checked={!prefs.own && prefs.freePick === id}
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

      <Group title="Strong models, one sign-in">
        <p className="tx-card-note tx-card-note-first">
          The best model of each company, through one account at OpenRouter. You set a limit there
          and pay only for what you ask, on your own bill. The price is for a hundred questions; one
          about a whole research paper costs several times as much.
        </p>
        {refused ? (
          <p className="tx-card-note" role="alert">
            OpenRouter did not connect. Nothing was changed; you can try again.
          </p>
        ) : null}
        {connection && !signedIn && connection.canConnect ? (
          <div className="tx-card-actions">
            <button type="button" className="tx-btn primary" onClick={connectOpenRouter}>
              Continue with OpenRouter
            </button>
          </div>
        ) : null}
        {strong && strong.length > 0 ? (
          <div
            className="tx-options"
            data-testid="strong-models"
            {...(signedIn ? { role: "radiogroup", "aria-label": "Strong models" } : {})}
          >
            {strong.map((m) => {
              const words = (
                <>
                  <span className="tx-option-name">{m.name}</span>
                  <span className="tx-option-what">
                    {m.company}, {priceOf(m.per100)}. Strength {m.score}
                    {m.open ? ", open" : ""}
                    {m.value ? ". Our suggestion: strong, and the cheapest" : ""}
                  </span>
                </>
              );
              return signedIn ? (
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
          Open means that others than its maker may run it. Your questions go only to hosts that say
          they do not train on them, whoever made the model.
        </p>
        {signedIn ? (
          <div className="tx-card-actions">
            {connection.manage ? (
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
            {prefs.own ? "Change the key or the model" : "Enter a key"}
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
        current={asChoice(prefs.own)}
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
        freeModels={freeModels}
        freePick={prefs.freePick}
        onFreePick={(picked) => {
          prefs.setFreePick(picked);
          setOpen(false);
        }}
        format={shortModel}
        labels={{
          title: `The model that answers for ${SITE.guide}`,
          lead: "A free one, or one on your own bill.",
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
