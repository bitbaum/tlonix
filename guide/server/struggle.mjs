// After a freeze: what Virgil says once, in one sentence, when the computer is
// back. The notes are tlonix-steady's; what is told is remembered, so no one
// hears of the same evening twice.

const DAY = 24 * 60 * 60;
const WHY = {
  processor: "Too many programs wanted the processor at once",
  memory: "Memory ran short",
  disk: "The disk could not keep up",
};
// "org.telegram.desktop" is Telegram's; the last word says nothing.
const NOTHING = /^(desktop|client|browser|daemon|notifier|app|service|autostart)$/i;

/** What a person calls the program behind a unit; nameOf knows the menu's names by file ("org.kde.kate"). */
export function programName(unit, nameOf = () => null) {
  const id = String(unit)
    .replace(/\.(service|scope|slice)$/, "")
    .replace(/@.*$/, "")
    .replace(/^app-(flatpak-)?/, "")
    .replace(/(\\x[0-9a-f]{2})+/gi, (bytes) => Buffer.from(bytes.replaceAll("\\x", ""), "hex").toString("utf8"))
    .replace(/^dbus-:[\d.]+-/, "")
    .replace(/-[0-9a-f]{12,}$/, "")
    .replace(/(-\d+)+$/, "");
  // systemd-run's own numbers are nobody's name.
  if (/^run-[pru]?\d/.test(id)) return "";
  const named = nameOf(id);
  if (named) return named;
  if (!/^[a-z]+(\.[a-z0-9_-]+){2,}$/i.test(id)) return id;
  const words = id.split(".");
  return NOTHING.test(words.at(-1)) ? words.at(-2) : words.at(-1);
}

/**
 * What to say, or null: nothing new, too long ago, or already told. A stop is
 * told when the computer is back, however long it was off; a program that was
 * closed for memory, each time; a slow spell once a day at most.
 */
export function struggleSays(reports, toldAt = 0, now = Date.now() / 1000, nameOf) {
  // A clock that was ahead must not keep later evenings quiet.
  const told = toldAt > now + 300 ? 0 : toldAt;
  const fresh = (reports || []).filter((r) => Number.isFinite(r?.at) && r.at < now + 300 && r.at > told && now - (r.back ?? r.at) < 2 * DAY);
  const r = fresh.find((x) => x.kind === "stopped") ?? fresh.find((x) => x.kind === "closed") ?? fresh.find((x) => x.at - told > DAY);
  if (!r) return null;
  if (r.kind === "closed") {
    const name = programName(r.busiest?.[0] ?? "", nameOf) || "A program";
    return { at: r.at, title: `${name} was closed`, body: "Memory ran out, and it held the computer up. Everything else goes on.", stays: true };
  }
  const who = [...new Set((r.busiest || []).slice(0, 2).map((u) => programName(u, nameOf)).filter(Boolean))].join(" and ");
  const why = WHY[r.cause];
  const stopped = r.kind === "stopped";
  const title = stopped ? "This computer stopped without shutting down" : "This computer was slow to answer";
  const body = why ? `${why}${who ? `; ${who} had the most to do` : ""}.` : "The notes show no overload before it, so it may have been the power or the hardware.";
  return { at: r.at, title, body, stays: stopped };
}
