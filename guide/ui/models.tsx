// Models: everything that thinks and hears for Virgil, on one page. Each row
// says what it costs, where the words go and which one is in use; what is not
// known is not said. Nothing is fetched and no list is asked for before a tap.
import { useEffect, useMemo, useRef, useState } from "react";
import { plansOf } from "@bitbaum/ai-kit/market";
import { AiMarket, type AiMarketProps, type ModelFacts, ModelPicker } from "@bitbaum/chatkit/react";
import { api } from "./api";
import { size, Speech } from "./speech";
import { WhatWasUsed } from "./making";
import { Icon, Menu } from "./rail";
import type { EngineSettings, Models as Choice, Priced, SpeechView, ThinkModel, ThinkView } from "./types";

const CLAUDE: Record<string, { name: string; note: string }> = {
  "claude:haiku": { name: "Claude Haiku", note: "The quickest." },
  "claude:sonnet": { name: "Claude Sonnet", note: "A balance." },
  "claude:opus": { name: "Claude Opus", note: "Thinks hardest, and takes longest." },
};
/** "Your Claude Ultra (Max 20x) plan": the plan by the name it is sold under. */
const claudeName = (word: string) => {
  const [is, ...more] = plansOf("anthropic", word);
  return is && !more.length ? `Your ${is.name} plan` : "Your Claude plan";
};
const GIVEN: Record<string, string> = { ollama: "a model on this computer", "openai-compat": "the endpoint it names", "api-key": "your Anthropic key", "claude-cli": "your Claude Code" };

/** What a pick or a model that answered is called. */
export function modelName(id: string, thinking?: ThinkView | null) {
  if (CLAUDE[id]) return CLAUDE[id].name;
  // "chatgpt:gpt-6.2-sol", or as it answered, "gpt-6.2-sol-2026-11-03": GPT-6.2 Sol.
  const gpt = /^(?:chatgpt:)?gpt-([\w.]+)((?:-[a-z]+)*)(?:-\d{4}-\d\d-\d\d)?$/.exec(id);
  if (gpt) return `GPT-${gpt[1]}${gpt[2]!.replace(/-([a-z])/g, (_, c: string) => ` ${c.toUpperCase()}`)}`;
  const local = id.startsWith("local:") && thinking?.models.find((m) => m.id === id.slice(6));
  if (local) return local.name;
  // "claude-haiku-4-5-20251001" is Haiku 4.5; other companies' ids are said without the lab.
  const m = /(?:^|[/:])claude-([a-z]+)-(\d+)(?:[-.](\d{1,2}))?(?:-\d{6,})?$/.exec(id);
  if (m) return `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  // "key:openrouter:z-ai/glm-5.3:free" is GLM 5.3; that it is free is said beside it.
  const bare = id.replace(/^key:[a-z]+:/, "").replace(/:free$/, "").split("/").at(-1)!;
  if (!id.startsWith("key:") && !id.endsWith(":free")) return bare;
  return bare.split("-").filter((w) => !/^a\d+b$/.test(w)).map((w) => (/^\d+b$/.test(w) ? w.toUpperCase() : /^[a-z]{1,3}$/.test(w) && !["pro", "max", "it"].includes(w) ? w.toUpperCase() : w === "it" ? "" : `${w[0]?.toUpperCase() ?? ""}${w.slice(1)}`)).filter(Boolean).join(" ");
}

export const freeOnline = (id: string) => /^key:openrouter:.*(:free|openrouter\/free)$/.test(id);
/** Where a choice comes from, in the words of the menu and of the page. */
function source(id: string, models: Choice): string {
  if (freeOnline(id)) return "Free, online";
  if (id.startsWith("local:")) return "On this computer, free";
  if (id.startsWith("chatgpt:")) return "Your ChatGPT plan";
  if (id.startsWith("claude:")) return models.claudePlan ? "Your Claude plan" : "Your Claude Code";
  const vendor = /^key:([a-z]+):/.exec(id)?.[1];
  return `Your ${models.vendors.find((v) => v.id === vendor)?.label ?? vendor} key`;
}
const ORDER = ["Free, online", "On this computer, free", "Your ChatGPT plan", "Your Claude plan", "Your Claude Code"];
/** Every model there is to choose, by where it comes from: what costs nothing extra first, the keys that pay last. */
export function bySource(models: Choice): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const id of models.choices) groups.set(source(id, models), [...(groups.get(source(id, models)) ?? []), id]);
  return [...groups].sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 9) - (ORDER.indexOf(b) + 1 || 9));
}

/** At the top left, as in ChatGPT: who answers, and all the others one press away. */
export function ModelMenu({ models, thinking, none, onPick, onMore }: { models: Choice; thinking?: ThinkView | null; none: boolean; onPick: (id: string) => void; onMore: () => void }) {
  const now = models.pick;
  const name = models.served ? modelName(models.served, thinking) : models.label ? "Model not reported" : "";
  const groups = bySource(models);
  const row = (id: string, says: string, note?: string) => (
    <button key={id || "auto"} type="button" role="menuitemradio" aria-checked={now === id} onClick={() => (close.current?.(), now === id ? undefined : onPick(id))}>
      <span>
        {says}
        {note ? <small>{note}</small> : null}
      </span>
      {now === id ? <Icon d="M5 12.500l4.500 4.500L19 7.500" /> : null}
    </button>
  );
  const close = useRef<(() => void) | null>(null);
  return (
    <Menu className="g-model" label={name ? `Last answer by ${name}. Choose a model` : "Choose a model"} button={<b>{none ? "Choose a model" : <>Virgil {name ? <span>{name}</span> : null}</>}</b>}>
      {(shut) => {
        close.current = shut;
        return (
          <>
            {row("", "Automatic", "Follows the engine order in Models")}
            {groups.map(([from, ids]) => (
              <div key={from} role="group" aria-label={from}>
                <p>{from}</p>
                {ids.map((id) => row(id, modelName(id, thinking)))}
              </div>
            ))}
            {groups.length || models.given.length ? <hr /> : null}
            <button type="button" role="menuitem" onClick={() => (shut(), onMore())}>
              <span>{groups.length ? "All models and plans" : "Choose what Virgil thinks with"}</span>
            </button>
          </>
        );
      }}
    </Menu>
  );
}

const money = (n: number) => (n === 0 ? "$0" : n < 0.1 ? `$${Number(n.toFixed(3))}` : `$${n.toFixed(2).replace(/\.00$/, "")}`);
const cost = (m: Priced) => (m.input === 0 && m.output === 0 ? "Free, with limits" : `${money(m.input)} in, ${money(m.output)} out`);
// 1 048 576 and 200 000 as people say them.
const reads = (n: number) => (n >= 1e6 ? `${Number((n / 1e6).toFixed(1))}M` : `${Math.round(n / 1000)}K`);

function EngineOrder({ models, onView, onTrouble }: {
  models: Choice;
  onView: (view: Choice) => void;
  onTrouble: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let open = true;
    api<Choice>("/api/models/engines").then((view) => {
      if (open) onView(view);
    }).catch(() => {
      if (open) onTrouble("Virgil couldn’t check the engines.");
    });
    return () => { open = false; };
  }, [onView, onTrouble]);

  const settings = models.engineSettings;
  if (!settings || !models.engines?.length) return null;
  const save = async (change: Partial<EngineSettings>) => {
    setBusy(true);
    try {
      onView(await api<Choice>("/api/models/engines", { ...settings, ...change }));
    } catch {
      onTrouble("Virgil couldn’t save the engine settings. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const move = (at: number, step: number) => {
    const order = [...settings.order];
    [order[at], order[at + step]] = [order[at + step], order[at]];
    void save({ order });
  };

  return (
    <section aria-label="Engine order">
      <h3>Engine order</h3>
      <p className="g-quiet">Your chosen model or the computer’s preferred engine goes first. A local pick keeps the conversation on this computer.</p>
      <label className="g-engine-switch">
        <input type="checkbox" checked={settings.switching} disabled={busy} onChange={(e) => void save({ switching: e.target.checked })} />
        Switch engines automatically
      </label>
      <ul className="g-app-list">
        {models.engines.map((engine, at, all) => (
          <li className="g-app" key={engine.id}>
            <div >
              <b>{engine.name}</b>
              <span>{engine.state}{engine.id === "codex-cli" ? " · answers only" : ""}</span>
            </div>
            <div className="g-app-do g-engine-controls">
              <button type="button" className="g-ghost small" aria-label={`Move ${engine.name} up`} disabled={busy || at === 0} onClick={() => move(at, -1)}>↑</button>
              <button type="button" className="g-ghost small" aria-label={`Move ${engine.name} down`} disabled={busy || at === all.length - 1} onClick={() => move(at, 1)}>↓</button>
              <label>
                <input type="checkbox" aria-label={`Use ${engine.name} automatically`} checked={engine.enabled} disabled={busy} onChange={(e) => void save({ off: e.target.checked ? settings.off.filter((id) => id !== engine.id) : [...settings.off, engine.id] })} />
                {engine.enabled ? "On" : "Off"}
              </label>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type ModelsProps = {
  models: Choice;
  thinking: ThinkView;
  speech: SpeechView | null;
  onModels: (path: string, body: unknown) => void;
  onView: (m: Choice) => void;
  onThinking: (v: ThinkView) => void;
  onSpeech: (v: SpeechView) => void;
  onTrouble: (text: string) => void;
  /** Leaving for the browser closes the quick window: a key is entered in the one that stays. */
  onStay: () => void;
};

export function Models({ models, thinking, speech, onModels, onView, onThinking, onSpeech, onTrouble, onStay }: ModelsProps) {
  const [keying, setKeying] = useState(false);
  const [list, setList] = useState<Priced[] | null>(null);
  const [comparing, setComparing] = useState(false);
  const [market, setMarket] = useState(false);
  useEffect(() => {
    // Asked once, when the page opens: which plans there are now. Nobody pressed
    // for it, so when it fails, what the window is saying stays.
    api<Choice>("/api/models").then(onView, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const own = models.kept && models.vendors.find((v) => v.id === models.kept!.vendor);
  const now = models.pick;
  // Which one it is, said first; "automatic" says who answered last.
  const using = models.label ?? (models.served ? modelName(models.served, thinking) : "");
  const claude = models.choices.filter((c) => c.startsWith("claude:"));
  const free = models.choices.filter(freeOnline);
  const paid = (models.keys ?? []).map((k) => ({ ...k, models: k.models.filter((m) => !freeOnline(`key:${k.vendor}:${m}`)) })).filter((k) => k.models.length);
  const pick = (id: string) => onModels("/api/models/pick", { id });
  const priced = useMemo(() => new Map((list ?? []).map((m) => [m.id, m])), [list]);
  // Prices are OpenRouter's own, so only beside its models, and only once the list is here.
  const describe = (vendor: string, model: string): ModelFacts | undefined => {
    const p = vendor === "openrouter" ? priced.get(model) : undefined;
    if (p) return { name: p.name, facts: [cost(p), ...(p.reads ? [`reads ${reads(p.reads)}`] : [])] };
    return vendor === "anthropic" ? { name: `Claude ${modelName(model)}` } : undefined;
  };
  const key = () => {
    setKeying(true);
    onStay();
  };
  const use = (id: string, name: string) =>
    now === id ? (
      <em>In use</em>
    ) : (
      <button type="button" className="g-ghost small" aria-label={`Think with ${name}`} onClick={() => pick(id)}>
        Use
      </button>
    );

  return (
    <section className="g-models" aria-label="Models">
      <h2>Thinking</h2>
      <p className="g-quiet">
        {using ? <b>Last answer by {using}. </b> : null}
        For wishes in your own words. Settings by name, music and opening apps need no model.
      </p>
      <EngineOrder models={models} onView={onView} onTrouble={onTrouble} />
      <p className="g-models-more">
        <button type="button" className="g-say" aria-expanded={market} onClick={() => setMarket(!market)}>
          {market ? "Close what I have and what it costs" : "What I have, what it costs, and what else there is"}
        </button>
      </p>
      {market ? (
        <Market
          has={`${models.claudePlan} ${models.chatgpt?.signedIn} ${(models.keys ?? []).map((k) => k.vendor)}`}
          onSignIn={(company) => (onStay(), onModels(company === "openai" ? "/api/plan/in" : "/api/free/in", {}))}
          onAddKey={() => (key(), setTimeout(() => document.querySelector(".g-key")?.scrollIntoView({ block: "center" }), 50))}
          onTrouble={onTrouble}
        />
      ) : null}

      {models.given.length ? (
        <div className="g-app">
          <div>
            <b>What this computer was set up with</b>
            <span>Asks {models.given.map((g) => `${GIVEN[g.kind]}${g.model ? ` (${g.model})` : ""}`).join(", then ")}.</span>
          </div>
          <div className="g-app-do">{use("", "what this computer was set up with")}</div>
        </div>
      ) : null}

      <h3>On this computer</h3>
      <p className="g-quiet">
        Free. What you say never leaves it. {size(thinking.free)} are free here.
        {thinking.metered ? " You are on a phone or a limited connection: a download may cost you." : ""}
      </p>
      {thinking.models.map((m) => (
        <Local key={m.id} m={m} view={thinking} inUse={now === `local:${m.id}`} use={use(`local:${m.id}`, m.name)} send={(path, body) => api<ThinkView>(`/api/thinking/${path}`, body).then(onThinking, (e) => onTrouble(e.message))} />
      ))}

      <h3>Free, online</h3>
      <p className="g-quiet">
        Large models that cost nothing, through OpenRouter. They have a limit for each day, and may be overloaded: then the next one answers, and its name stands under the answer. The company that runs a free model may keep what you say and learn from it.
      </p>
      {free.length ? (
        <>
          {free.map((id) => (
            <div className="g-app" key={id}>
              <div>
                <b>{modelName(id)}</b>
              </div>
              <div className="g-app-do">{use(id, modelName(id))}</div>
            </div>
          ))}
        </>
      ) : (
        <div className="g-app">
          <div>
            <b>Your OpenRouter account</b>
            <span>One sign-in in your browser, with a free account there. There is no key to copy.</span>
          </div>
          <div className="g-app-do">
            <button type="button" className="g-ghost small" onClick={() => (onStay(), onModels("/api/free/in", {}))}>
              Continue with OpenRouter
            </button>
          </div>
        </div>
      )}

      <h3>With a plan you already pay for</h3>
      <p className="g-quiet">Nothing extra to pay for an answer: it counts towards the plan. If you have one, this is the cheapest way to a large model.</p>
      {models.chatgpt ? <ChatGptPlan view={models.chatgpt} use={use} send={(path) => onModels(`/api/plan/${path}`, {})} onStay={onStay} /> : null}
      {claude.length ? (
        <>
          <p className="g-quiet">
            <b>{models.claudePlan ? claudeName(models.claudePlan) : "Through your Claude Code"}.</b> {models.claudePlan ? "" : "It is not signed in with a plan, so a key may pay for each answer. "}What you say is sent to Anthropic.
          </p>
          {claude.map((id) => (
            <div className="g-app" key={id}>
              <div>
                <b>{CLAUDE[id]?.name ?? id}</b>
                <span>{CLAUDE[id]?.note}</span>
              </div>
              <div className="g-app-do">{use(id, CLAUDE[id]?.name ?? id)}</div>
            </div>
          ))}
        </>
      ) : null}

      <h3>Online, with your own keys</h3>
      <p className="g-quiet">You pay each company for what you use of it, and what you say is sent to it. As many keys as you like: all their models stand in the menu at the top left.</p>
      {models.instead ? (
        <p className="g-models-more">
          <span className="g-quiet">Your {models.instead.startsWith("claude:") ? "Claude" : "ChatGPT"} plan can do this with nothing extra to pay.</span>{" "}
          <button type="button" className="g-ghost small" onClick={() => pick(models.instead!)}>
            Use the plan
          </button>
        </p>
      ) : null}
      {paid.map((k) => {
        const label = models.vendors.find((v) => v.id === k.vendor)?.label ?? k.vendor;
        return (
          <div key={k.vendor} role="group" aria-label={label}>
            {k.models.map((m, i) => (
              <div className="g-app" key={m}>
                <div>
                  <b>{modelName(`key:${k.vendor}:${m}`)}</b>
                  <span>{`Through ${label}. The key is in this computer's keyring.`}</span>
                </div>
                <div className="g-app-do">
                  {i === 0 ? (
                    <button type="button" className="g-link" aria-label={`Remove the ${label} key`} onClick={() => onModels("/api/models/forget", { vendor: k.vendor })}>
                      Remove key
                    </button>
                  ) : null}
                  {use(`key:${k.vendor}:${m}`, modelName(`key:${k.vendor}:${m}`))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      <div className="g-app">
        <div>
          <b>{paid.length ? "Another key, or another model" : "No key yet"}</b>
          <span>OpenAI, Anthropic, Google, Groq, Mistral, DeepSeek, xAI and others.</span>
        </div>
        <div className="g-app-do">
          <button type="button" className="g-ghost small" aria-expanded={keying} onClick={() => (keying ? setKeying(false) : key())}>
            {keying ? "Close" : "Add a key"}
          </button>
        </div>
      </div>
      {keying ? (
        <div className="g-key">
          <ModelPicker
            vendors={models.vendors}
            current={models.kept ? { ...models.kept, key: "" } : null}
            keyKept
            check={(vendor, k) => api("/api/models/check", { vendor, key: k })}
            onSave={(o) => {
              setKeying(false);
              onModels("/api/models/own", o);
            }}
            onClear={() => onModels("/api/models/forget", {})}
            describe={describe}
            labels={LABELS}
          />
        </div>
      ) : null}
      {comparing ? (
        <Compare list={list} onList={setList} onTrouble={onTrouble} now={models.own?.vendor === "openrouter" ? models.own.model : null} onUse={models.kept?.vendor === "openrouter" ? (id) => onModels("/api/models/own", { vendor: "openrouter", key: "", model: id }) : null} onClose={() => setComparing(false)} />
      ) : (
        <p className="g-models-more">
          <button type="button" className="g-say" onClick={() => setComparing(true)}>
            Compare online models by price
          </button>
        </p>
      )}

      {speech ? (
        <>
          <h2>Hearing</h2>
          <Speech view={speech} onView={onSpeech} onTrouble={onTrouble} onStay={onStay} />
        </>
      ) : null}
      <WhatWasUsed />
    </section>
  );
}

export const USAGE = "https://chatgpt.com/settings/usage";
const TOLD = "virgil:chatgpt-plan-told";
/** The person's ChatGPT plan: signed in with in their browser, no key. */
function ChatGptPlan({ view, use, send, onStay }: { view: NonNullable<Choice["chatgpt"]>; use: (id: string, name: string) => React.ReactNode; send: (path: string) => void; onStay: () => void }) {
  const [told, setTold] = useState(() => Boolean(localStorage.getItem(TOLD)));
  const manage = (
    <a className="g-link" href={USAGE} target="_blank" rel="noreferrer">
      Manage usage
    </a>
  );
  if (!view.signedIn)
    return (
      <div className="g-app">
        <div>
          <b>Your ChatGPT plan</b>
          <span>{view.shut ? "The keyring of this computer is locked. Unlock it first." : view.asking ? "Waiting for your yes in the browser…" : "You say yes in your browser. Virgil gets no password and none of your chats. What you say to him is sent to OpenAI."}</span>
        </div>
        <div className="g-app-do">
          {view.asking ? (
            <button type="button" className="g-ghost small" onClick={() => send("out")}>
              Stop
            </button>
          ) : (
            <button type="button" className="g-ghost small" disabled={view.shut} onClick={() => (onStay(), send("in"))}>
              Continue with ChatGPT
            </button>
          )}
        </div>
      </div>
    );
  return (
    <>
      {told ? null : (
        <div className="g-app" role="status">
          <div>
            <b>You're using your ChatGPT plan</b>
            <span>What Virgil does with these models counts towards it. In ChatGPT's settings you decide how much of it he may take.</span>
          </div>
          <div className="g-app-do">
            {manage}
            <button type="button" className="g-ghost small" onClick={() => (localStorage.setItem(TOLD, "1"), setTold(true))}>
              Got it
            </button>
          </div>
        </div>
      )}
      <p className="g-quiet">
        <b>Your ChatGPT plan{view.name ? `, ${view.name}` : ""}.</b> What you say is sent to OpenAI. {manage}{" "}
        <button type="button" className="g-link" onClick={() => send("out")}>
          Sign out
        </button>
      </p>
      {view.models.map((m) => (
        <div className="g-app" key={m.id}>
          <div>
            <b>{m.name}</b>
          </div>
          <div className="g-app-do">{use(`chatgpt:${m.id}`, m.name)}</div>
        </div>
      ))}
    </>
  );
}

function Local({ m, view, inUse, use, send }: { m: ThinkModel; view: ThinkView; inUse: boolean; use: React.ReactNode; send: (path: string, body: unknown) => void }) {
  const job = view.job?.id === m.id ? view.job : null;
  return (
    <div className="g-app">
      <div>
        <b>
          {m.name}
          {view.best === m.id && !m.here ? <i className="g-tag">Best for this computer</i> : null}
        </b>
        {job ? (
          <>
            <span role="status">{job.stage === "download" ? `Downloading: ${size(job.done)} of ${size(job.total)}` : "Fetching what runs it…"}</span>
            <progress max={job.total} value={job.stage === "download" ? job.done : undefined} aria-label={m.name} />
          </>
        ) : view.trouble?.id === m.id ? (
          <span>{view.trouble.message}</span>
        ) : (
          <span>
            {m.note} {m.here ? "Works without the network." : (m.why ?? `Downloads ${size(m.download)}, takes ${size(m.disk)} on the disk.`)}
          </span>
        )}
        <small className="g-app-who">
          {m.maker} · {m.right} of our {m.of} test wishes right, about {m.seconds} s each on a laptop, the first {m.first} s · {size(m.memory)} of memory {inUse ? "while loaded" : "when in use"}
        </small>
      </div>
      <div className="g-app-do">
        {job ? (
          <button type="button" className="g-ghost small" onClick={() => send("stop", {})}>
            Stop
          </button>
        ) : m.here ? (
          <>
            <button type="button" className="g-link" aria-label={`Remove ${m.name}`} onClick={() => send("remove", { id: m.id })}>
              Remove
            </button>
            {use}
          </>
        ) : (
          <button type="button" className="g-ghost small" disabled={Boolean(m.why || view.job)} aria-label={`Get ${m.name}`} onClick={() => send("get", { id: m.id })}>
            Get
          </button>
        )}
      </div>
    </div>
  );
}

/** The market for AI, as every program of ours shows it (chatkit). Asked again when a plan or a key came or went. */
function Market({ has, onSignIn, onAddKey, onTrouble }: { has: string; onSignIn: (company: string) => void; onAddKey: () => void; onTrouble: (t: string) => void }) {
  const [is, setIs] = useState<Pick<AiMarketProps, "accounts" | "offers"> | null>(null);
  useEffect(() => {
    api<Pick<AiMarketProps, "accounts" | "offers">>("/api/models/market").then(setIs, (e) => onTrouble(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [has]);
  return <div className="g-market">{is ? <AiMarket {...is} onSignIn={onSignIn} onAddKey={onAddKey} /> : <p role="status">Asking your AI companies…</p>}</div>;
}

const SORTS = { price: "Cheapest first", reads: "Reads the most", new: "Newest" } as const;
const MANY = 12;

function Compare({ list, onList, onTrouble, now, onUse, onClose }: { list: Priced[] | null; onList: (l: Priced[]) => void; onTrouble: (t: string) => void; now: string | null; onUse: ((id: string) => void) | null; onClose: () => void }) {
  const [sort, setSort] = useState<keyof typeof SORTS>("new");
  const [words, setWords] = useState("");
  const [shown, setShown] = useState(MANY);
  useEffect(() => {
    if (list) return;
    api<{ models: Priced[] }>("/api/models/compare")
      .then((r) => onList(r.models))
      .catch((e) => {
        onTrouble(e.message);
        onClose();
      });
    // Asked once, when the comparison opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rows = useMemo(() => {
    const q = words.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (list ?? []).filter((m) => q.every((w) => `${m.name} ${m.maker} ${m.id}`.toLowerCase().includes(w)));
    const by = { price: (a: Priced, b: Priced) => a.input + a.output - (b.input + b.output), reads: (a: Priced, b: Priced) => (b.reads ?? 0) - (a.reads ?? 0), new: (a: Priced, b: Priced) => (b.since ?? 0) - (a.since ?? 0) }[sort];
    return hit.sort((a, b) => by(a, b) || a.name.localeCompare(b.name));
  }, [list, words, sort]);

  return (
    <div className="g-compare">
      <div className="g-compare-head">
        <input type="search" value={words} placeholder="A name or a maker" aria-label="Find a model" onChange={(e) => (setWords(e.target.value), setShown(MANY))} />
        <div role="group" aria-label="Order">
          {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((s) => (
            <button key={s} type="button" className="g-say" aria-pressed={sort === s} onClick={() => setSort(s)}>
              {SORTS[s]}
            </button>
          ))}
        </div>
        <button type="button" className="g-link" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="g-quiet">
        OpenRouter's public list, asked for just now. It is sent nothing about you; like any website it sees this computer's address. Prices are for a million tokens, about 750,000 words of English: in is what the model reads, out is what it writes.{" "}
        {onUse ? "" : "One OpenRouter key reaches all of these. Most makers also sell a key of their own, at their own price."}
      </p>
      {list ? null : <p role="status">Getting the list…</p>}
      {list && !rows.length ? <p>None by that name.</p> : null}
      <ul>
        {rows.slice(0, shown).map((m) => (
          <li key={m.id}>
            <span>
              <b>{m.name}</b>
              <small>{m.maker}</small>
            </span>
            <span>
              {cost(m)}
              <small>
                {m.reads ? `Reads ${reads(m.reads)} tokens at once` : ""}
                {m.reads && m.pictures ? " · " : ""}
                {m.pictures ? "sees pictures" : ""}
              </small>
            </span>
            {onUse ? (
              now === m.id ? (
                <em>In use</em>
              ) : (
                <button type="button" className="g-ghost small" aria-label={`Think with ${m.name}`} onClick={() => onUse(m.id)}>
                  Use
                </button>
              )
            ) : null}
          </li>
        ))}
      </ul>
      {rows.length > shown ? (
        <button type="button" className="g-say" onClick={() => setShown((n) => n + 4 * MANY)}>
          {rows.length - shown} more
        </button>
      ) : null}
    </div>
  );
}

const LABELS = {
  vendor: "Which company",
  safetyTitle: "Where the key goes",
  safetyBody: "Into the keyring of this computer. It is sent only to the company you choose, together with what you say to Virgil.",
  use: "Think with this model",
};
