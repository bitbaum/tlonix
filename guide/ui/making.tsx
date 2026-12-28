// Making a World, as the person sees it: three sketches to choose from, the
// drafts in a row, and what it used of their money or their plan.
import { useEffect, useState } from "react";
import { api } from "./api";
import { modelName } from "./models";
import type { Card, Draft, Models, Sketches, SpentView, Use } from "./types";

const dollars = (n: number) => (n < 0.01 ? "less than a cent" : `about $${n.toFixed(2)}`);
const tokens = (u: Use) => {
  const n = u.in + u.out;
  return `${n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : (Math.round(n / 1000) * 1000 || n).toLocaleString("en")} tokens`;
};
/** What something used, in one breath. On a plan nothing is billed for it, and that is said. */
export function used(u: Use) {
  if (u.usd === null && u.plan) return `${tokens(u)}, within your plan`;
  if (u.usd === null) return `${tokens(u)}, price not known here`;
  if (u.usd === 0) return "free";
  return u.plan ? `worth ${dollars(u.usd)}, within your plan` : dollars(u.usd);
}

/** Three ideas, as each is drawn. One press takes one; words can mix them. */
export function SketchCards({ s, busy, onChoose }: { s: NonNullable<Sketches>; busy: boolean; onChoose: (words: string) => void }) {
  const ready = s.items.filter((i) => i.png);
  return (
    <div className="g-sketches" role="group" aria-label="Sketches">
      <div>
        {s.items.map((i) => (
          <button key={i.n} type="button" disabled={busy || !i.png} onClick={() => onChoose(`Make the ${["first", "second", "third"][i.n - 1]} one: ${i.name}.`)}>
            {i.png ? <img src={`data:image/png;base64,${i.png}`} width={640} height={400} alt="" /> : <i className={i.failed ? "" : "busy"}>{i.failed ? "This one did not work" : "Drawing…"}</i>}
            <b>{`${i.n}. ${i.name}`}</b>
            <span>{i.idea}</span>
          </button>
        ))}
      </div>
      {ready.length > 1 && !busy ? (
        <p>
          <span className="g-quiet">Take one, or say how to mix them: “the first, with the light of the third”.</span>
          <button type="button" className="g-ghost small" onClick={() => onChoose("You choose the best one, and make it.")}>
            You choose
          </button>
        </p>
      ) : null}
    </div>
  );
}

/** The World he is making: the draft that counts, and all of them in a row. */
export function DraftPicture({ d, busy, onShow, onCard, onTrouble }: { d: NonNullable<Draft>; busy: boolean; onShow: () => void; onCard: (c: Card) => void; onTrouble: (m: string) => void }) {
  const seen = d.day ? "its hour, at four moments" : "dusk, noon, night, snow";
  const pick = (version: number) => void api<{ card?: Card }>("/api/world/draft", { id: d.id, version }).then((r) => r.card && onCard(r.card)).catch((e) => onTrouble(e.message));
  return (
    <figure className="g-desk">
      <img src={`data:image/png;base64,${d.png}`} width={960} height={600} alt={`${d.name}: ${seen}`} />
      {d.drafts && d.drafts.length > 1 ? (
        <div className="g-drafts" role="group" aria-label="Drafts">
          {d.drafts.map((v) => (
            <button key={v} type="button" aria-pressed={v === d.version} aria-label={`Draft ${v}`} disabled={busy} onClick={() => pick(v)}>
              <img src={`worlds/${d.id}.${v}.jpg`} alt="" />
              <span>{v}</span>
            </button>
          ))}
        </div>
      ) : null}
      <figcaption>
        <span className={d.looking ? "g-looking" : ""}>{d.looking ? `${d.name}, draft ${d.version}: looking at it with fresh eyes…` : `${d.name}${d.version ? `, draft ${d.version}` : ""}: ${seen}.`}</span>
        <button type="button" className="g-ghost small" onClick={onShow}>
          Show it on the desktop
        </button>
      </figcaption>
    </figure>
  );
}

export function useSpent() {
  const [spent, setSpent] = useState<SpentView | null>(null);
  useEffect(() => {
    api<SpentView>("/api/spent").then(setSpent).catch(() => {});
  }, []);
  return spent;
}

/** Before one begins: who makes it, and what the last one used. */
export function WhatItTakes({ models, onModels, onPick }: { models: Models | null; onModels: () => void; onPick: (id: string) => void }) {
  const spent = useSpent();
  if (!models || !spent) return null;
  const by = models.own?.model ?? (models.pick || models.served || "");
  const who = by ? modelName(by) : "The model you chose";
  return (
    <p className="g-quiet">
      {who} makes it, in several minutes.{" "}
      {spent.world ? `The last one: ${used(spent.world)}.` : "It is far more work than an answer; what it used is shown when it is done."}{" "}
      <button type="button" className="g-link" onClick={onModels}>
        Models
      </button>
      {models.instead ? (
        <>
          <br />
          Your key pays for it. Your {models.instead.startsWith("claude:") ? "Claude" : "ChatGPT"} plan can make it with nothing extra to pay.{" "}
          <button type="button" className="g-link" onClick={() => onPick(models.instead!)}>
            Use the plan
          </button>
        </>
      ) : null}
    </p>
  );
}

const MONTH = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("en", { month: "long", year: "numeric" });
/** On the Models page: what was used, by month and model. */
export function WhatWasUsed() {
  const spent = useSpent();
  if (!spent?.months.length) return null;
  return (
    <>
      <h2>What it has used</h2>
      <p className="g-quiet">Counted on this computer from what each company reports. Prices are the published ones; the company's own bill is what counts.</p>
      {spent.months.map((m) => (
        <div key={m.month}>
          <h3>{MONTH(m.month)}</h3>
          {m.models.map((u) => (
            <div className="g-app" key={u.model}>
              <div>
                <b>{modelName(u.model)}</b>
                <span>{`${u.answers} ${u.answers === 1 ? "answer" : "answers"}, ${tokens(u)}${u.usd === null ? "" : `: ${used(u)}`}`}</span>
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
