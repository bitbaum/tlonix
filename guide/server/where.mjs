// Asked from a page: what the person is looking at, in words for the model, so
// that "is this too bright?" needs no explaining. Only what the page shows, and
// never a name that is the person's own: a network's, a device's, a picture's.

/** What the window sent, held against the catalogue: an area, a setting in it, or nothing. */
export function cleanWhere(catalogue, on) {
  if (!on || typeof on !== "object") return null;
  const area = catalogue.areas.find((a) => a.id === on.area) ?? null;
  const setting = catalogue.byId.get(on.setting) ?? null;
  return area || setting ? { area, setting } : null;
}

export const OWN_NAMES = ["sinks", "pictures", "wifi"];
const tellable = (ids, catalogue) =>
  ids.filter((id) => {
    const s = catalogue.byId.get(id);
    return !["info", "package"].includes(s.type) && s.group !== "connect" && !OWN_NAMES.includes(s.optionsFrom);
  });

export function whereIds(catalogue, { area, setting }) {
  if (setting) return tellable([setting.id], catalogue);
  const ids = area.places.flatMap((id) => catalogue.places.find((p) => p.id === id).settings);
  return tellable(ids, catalogue).slice(0, 16);
}

export function whereWords(catalogue, where, values, facts = "") {
  const now = whereIds(catalogue, where)
    .filter((id) => values[id] && !values[id].error)
    .map((id) => `${catalogue.byId.get(id).name} (${id}): ${values[id].said}`);
  if (facts) now.push(facts);
  const at = where.setting ? `the setting "${where.setting.name}"` : `the settings page "${where.area.name}"`;
  return `\n(Asked from ${at}, which is on the screen: "this" and "here" mean that.${now.length ? ` Now: ${now.join("; ")}.` : ""} A question is answered; a wish is done.)`;
}

/** The same with the values read now. What takes longer than `wait` does not hold up the question. */
export async function besideWords(catalogue, where, { read, health, wait = 1000 }) {
  const values = {};
  let facts = "";
  const all = whereIds(catalogue, where).map(async (id) => void Object.assign(values, await read([id])));
  if (where.area?.id === "computer") all.push(health().then((h) => void (facts = h)));
  await Promise.race([Promise.allSettled(all), new Promise((r) => setTimeout(r, wait))]);
  return whereWords(catalogue, where, { ...values }, facts);
}
