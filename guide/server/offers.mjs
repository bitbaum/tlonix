// What Virgil notices and offers to look into (DESIGN.md, phase 3): read from
// the same status a model would read, by rules, with no model involved. At
// most a few, each one line and the words Virgil would act on if asked.
// Unit names come from the machine: they are shown, and passed on as data.

const unitName = (line) => (/^[●*×\s]*([\w@.:\\-]+\.(?:service|mount|timer|socket|path|target))\b/.exec(line) || [])[1];

/** Offers from a system_status result. Pure: the same status gives the same offers. */
export function offersFrom(status) {
  const out = [];
  const failed = [...(status.failedUnits || []), ...(status.failedUserUnits || [])].map(unitName).filter(Boolean);
  if (failed.length) {
    const [first, ...rest] = failed;
    const name = first.replace(/\.service$/, "");
    out.push({
      id: `failed:${first}`,
      text: rest.length ? `${name} and ${rest.length} more ${rest.length === 1 ? "service" : "services"} failed to start.` : `${name} failed to start.`,
      ask: `The unit ${first} failed. Find out why and propose a fix.`,
    });
  }
  for (const line of status.disk || []) {
    const m = /^(\/\S*)\s+\S+\s+\S+\s+(\S+)\s+(\d+)%$/.exec(String(line).trim());
    if (!m || Number(m[3]) < 90) continue;
    out.push({
      id: `disk:${m[1]}`,
      text: `The disk is ${m[3]}% full (${m[2]} left).`,
      ask: "The disk is almost full. Find what is using the space and propose what can safely go, starting with old system generations.",
    });
    break;
  }
  for (const b of status.battery || []) {
    if (b.percent !== null && b.percent <= 12 && b.status === "Discharging") {
      out.push({ id: "battery:low", text: `The battery is at ${b.percent}%.`, ask: "The battery is low. Switch to the most saving power profile and dim the screen." });
      break;
    }
  }
  return out.slice(0, 3);
}

/** The offers now, read at most once every ten minutes. */
export function offerSource(readStatus, { every = 10 * 60 * 1000, now = Date.now } = {}) {
  let at = 0;
  let last = [];
  let reading = null;
  return async () => {
    if (now() - at < every && at) return last;
    reading ??= readStatus()
      .then((s) => {
        last = offersFrom(s);
        at = now();
      })
      .catch(() => {})
      .finally(() => (reading = null));
    await reading;
    return last;
  };
}

// What a person coming from another computer looks for first. Offered until
// one of them is here, or until they say not now; `open` names the part of
// the window that the offer leads to.
const FIRST_APPS = ["zapzap", "telegram-desktop", "spotify", "discord", "slack", "zoom-us"];
export function appOffer(installed = []) {
  if (installed.some((a) => FIRST_APPS.includes(a))) return [];
  return [{ id: "apps:everyday", text: "WhatsApp, Telegram, Spotify and more are one tap away.", ask: "", open: "apps" }];
}
