// After a freeze: what Virgil says once, in one sentence, when the computer is
// back. The notes are tlonix-steady's; what is told is remembered, so no one
// hears of the same evening twice.

const DAY = 24 * 60 * 60;
const WHY = {
  processor: "Too many programs wanted the processor at once",
  memory: "Memory ran short",
  disk: "The disk could not keep up",
};

/** "app-org.kde.kate@1a2b.service" is Kate's; people know the last word of it. */
export function programName(unit) {
  const name = String(unit)
    .replace(/\.(service|scope|slice)$/, "")
    .replace(/@.*$/, "")
    .replace(/^app-(flatpak-)?/, "")
    .replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/-\d+$/, "");
  return /^[a-z]+(\.[a-z0-9_-]+){2,}$/i.test(name) ? name.split(".").pop() : name;
}

/** What to say about the newest note, or null: nothing new, too long ago, or already told. */
export function struggleSays(reports, toldAt = 0, now = Date.now() / 1000) {
  const r = (reports || []).find((x) => Number.isFinite(x?.at));
  if (!r || r.at <= toldAt || now - r.at > 2 * DAY) return null;
  const who = (r.busiest || []).slice(0, 2).map(programName).filter(Boolean).join(" and ");
  const why = WHY[r.cause];
  const title = r.kind === "stopped" ? "This computer stopped without shutting down" : "This computer was slow to answer";
  const body = why ? `${why}${who ? `; ${who} had the most to do` : ""}.` : "The notes show no overload before it, so it may have been the power or the hardware.";
  return { at: r.at, title, body };
}
