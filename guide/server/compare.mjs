// What online models cost and how much they can read at once: OpenRouter's
// public list, which needs no key and no account. It is asked for when a person
// opens the comparison or uses free models (choice.mjs), the same for everyone (nothing about the person
// or this computer is in the question), and kept in memory for an hour.
// The prices are what OpenRouter charges; another company may charge otherwise.

const LIST = "https://openrouter.ai/api/v1/models";
const HOUR = 60 * 60_000;

/** Dollars for a million tokens, or null when the list names no price. */
const perMillion = (p) => {
  const n = p === undefined || p === null || p === "" ? NaN : Number(p) * 1e6;
  return n >= 0 ? Number(n.toFixed(4)) : null; // -1 is their "it depends"
};

/** The models Virgil can work with: they write text and can use his tools. */
export function comparable(data) {
  return (Array.isArray(data) ? data : [])
    .filter((m) => typeof m?.id === "string" && m.id.includes("/") && !/^[~]|:(?!free$)/.test(m.id))
    .filter((m) => m.architecture?.output_modalities?.includes("text") && m.supported_parameters?.includes("tools"))
    .map((m) => {
      const [maker, ...rest] = String(m.name || m.id).split(": ");
      return {
        id: m.id,
        name: rest.length ? rest.join(": ") : maker,
        maker: rest.length ? maker : m.id.split("/")[0],
        reads: Number(m.context_length) || null,
        input: perMillion(m.pricing?.prompt),
        output: perMillion(m.pricing?.completion),
        pictures: Boolean(m.architecture?.input_modalities?.includes("image")),
        since: Number(m.created) || null,
      };
    })
    .filter((m) => m.input !== null && m.output !== null);
}

export class Compare {
  constructor({ get = fetch, now = Date.now } = {}) {
    Object.assign(this, { get, now });
    this.kept = null; // { at, models }
  }
  async list() {
    if (!this.kept || this.now() - this.kept.at > HOUR) {
      const res = await this.get(LIST, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
      const models = res?.ok ? comparable((await res.json().catch(() => null))?.data) : [];
      if (!models.length) throw Object.assign(new Error("The list did not come. Is this computer online?"), { status: 502 });
      this.kept = { at: this.now(), models };
    }
    return this.kept;
  }
}
