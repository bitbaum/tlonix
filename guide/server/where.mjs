// Asked from a page: what the person is looking at, in words for the model, so
// that "is this too bright?" needs no explaining. Only what the page shows, and
// never the names of networks and devices.

/** What the window sent, held against the catalogue: an area, a setting in it, or nothing. */
export function cleanWhere(catalogue, on) {
  if (!on || typeof on !== "object") return null;
  const area = catalogue.areas.find((a) => a.id === on.area) ?? null;
  const setting = catalogue.byId.get(on.setting) ?? null;
  return area || setting ? { area, setting } : null;
}

export function whereIds(catalogue, { area, setting }) {
  if (setting) return tellable([setting.id], catalogue);
  const ids = area.places.flatMap((id) => catalogue.places.find((p) => p.id === id).settings);
  return tellable(ids, catalogue).slice(0, 16);
}
const tellable = (ids, catalogue) => ids.filter((id) => !["info", "package"].includes(catalogue.byId.get(id).type) && catalogue.byId.get(id).group !== "connect");

export function whereWords(catalogue, where, values) {
  const now = whereIds(catalogue, where)
    .filter((id) => values[id] && !values[id].error)
    .map((id) => `${catalogue.byId.get(id).name} (${id}): ${values[id].said}`);
  const at = where.setting ? `the setting "${where.setting.name}"` : `the settings page "${where.area.name}"`;
  return `\n(Asked from ${at}, which is on the screen: "this" and "here" mean that.${now.length ? ` Now: ${now.join("; ")}.` : ""} A question is answered; a wish is done.)`;
}
