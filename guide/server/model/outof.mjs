// Engine diagnostics are private. The classifier returns only a category and
// an optional reset, so callers can turn a refusal into their own words.
const LIMIT = /\b(?:subscription_sharing_usage_limit_exceeded|usage_limit_(?:exceeded|reached)|(?:you['’]ve |you have |you )?hit your (?:(?:weekly|daily|session|usage|plan)(?: usage)?|[\d.]+[- ]hour) limit)\b/i;
const CREDIT = /\b(?:insufficient_quota|billing_not_active|credits_exhausted|quota_exceeded|insufficient[_ ]credits|enforced_spend_limit_reached|out of credits|credit balance is too low|exceeded your current quota|spend cap|has reached its spend limit|reached your (?:specified (?:workspace )?)?API usage limits)\b/i;
const RATE = /\b(?:429|529|rate_limit_(?:error|exceeded)|slow_down|rate[ -]limit(?:ed| reached)|overloaded|overloaded_error|too many requests|resource_exhausted)\b/i;
const line = /^\s*(?:error:\s*)?(?:you['’]ve|you have|you) hit your (?:(?:weekly|daily|session|usage|plan)(?: usage)?|[\d.]+[- ]hour) limit\b[^\r\n]*\s*$/i;

// Only beginnings that could grow into a standalone diagnostic are held.
const errorStarts = ["you've hit your ", "you have hit your ", "you hit your ", "api error:", "error:"];
export function couldBeDiagnostic(text) {
  const beginning = text.trimStart().toLowerCase().replaceAll("’", "'");
  return errorStarts.some((prefix) => prefix.startsWith(beginning) || beginning.startsWith(prefix));
}

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const units = { d: 86400, h: 3600, m: 60, s: 1, ms: 0.001 };

function duration(text) {
  const values = [...String(text).matchAll(/(\d+(?:\.\d+)?)\s*(ms|[dhms])/gi)];
  return values.reduce((sum, [, n, u]) => sum + Number(n) * units[u.toLowerCase()] * 1000, 0);
}

function clockParts(at, zone) {
  const format = new Intl.DateTimeFormat("en", {
    timeZone: zone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23",
  });
  const p = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return [p.year, p.month - 1, p.day, p.hour, p.minute, p.second];
}

function inZone(parts, zone) {
  const target = Date.UTC(...parts);
  let at = target;
  for (let i = 0; i < 3; i++) {
    const difference = target - Date.UTC(...clockParts(at, zone));
    if (!difference) return at;
    at += difference;
  }
  return null; // a nonexistent wall time during a daylight-saving change
}

export function resetTime(message, headers, now = Date.now()) {
  const header = (name) => headers?.get?.(name) ?? Object.entries(headers || {}).find(([k]) => k.toLowerCase() === name)?.[1];
  const retry = header("retry-after");
  const resets = ["x-ratelimit-reset", "x-ratelimit-reset-requests", "x-ratelimit-reset-tokens",
    "anthropic-ratelimit-requests-reset", "anthropic-ratelimit-tokens-reset"];
  const epoch = (n) => n >= 1e12 ? n : n >= 1e9 ? n * 1000 : null;
  const parse = (s, relative = false) => s && (/^\d+(?:\.\d+)?$/.test(s) ? epoch(Number(s)) ?? (relative ? now + Number(s) * 1000 : null) : Date.parse(s));
  const retryAt = parse(retry, true);
  if (retryAt > now) return retryAt;
  const headerReset = Math.max(0, ...resets.map(header).filter(Boolean).map((value) =>
    /^(?:\d+(?:\.\d+)?(?:ms|[dhms]))+$/i.test(value) ? now + duration(value) : parse(value) || 0));
  if (headerReset > now) return headerReset;

  const s = String(message ?? "");
  const delay = /(?:try again|retry) in\s+((?:\d+\s*(?:days?|hours?|minutes?|seconds?|[dhms])\b[\s,]*)+)/i.exec(s)?.[1];
  if (delay) return now + duration(delay);
  const marker = /\b(?:resets?(?:_at)?(?:\s+(?:at|on))?|try again at|regain access on|regain access at)\b[\s:=\"']*(.*)/i.exec(s)?.[1];
  if (!marker) return null;
  const numeric = /^(\d{10}|\d{13})\b/.exec(marker)?.[1];
  if (numeric) return epoch(Number(numeric)) > now ? epoch(Number(numeric)) : null;
  const iso = /^\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:\d\d))?/i.exec(marker)?.[0];
  if (iso?.includes("T")) return Date.parse(iso) > now ? Date.parse(iso) : null;

  const date = /^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i.exec(marker);
  const month = date ? months.indexOf(date[1].slice(0, 3).toLowerCase()) : -1;
  const remainder = date ? marker.slice(date[0].length) : iso ? marker.slice(iso.length) : marker;
  const separator = / at |[,\s]/iy;
  let clockStart = 0;
  while (separator.test(remainder)) clockStart = separator.lastIndex;
  const atClock = /^(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|(\d{1,2}):(\d{2})\b)/i.exec(remainder.slice(clockStart));
  if (!iso && month < 0 && !atClock) return null;
  const zone = /\(([A-Za-z_]+(?:\/[A-Za-z_0-9+-]+)+|UTC)\)/.exec(marker)?.[1] ?? (/\bUTC\b/.test(remainder) ? "UTC" : undefined);
  try {
    const [y, m, d] = clockParts(now, zone);
    const [, h, min, meridian, hh, mm] = atClock ?? [];
    if ((h && (+h < 1 || +h > 12)) || +hh > 23 || +(min ?? mm) > 59) return null;
    const hour = h ? (+h % 12) + (meridian.toLowerCase() === "pm" ? 12 : 0) : +(hh ?? 0);
    const minute = +(min ?? mm ?? 0);
    const day = iso ? iso.split("-").map(Number) : [Number(date?.[3] ?? y), month < 0 ? m + 1 : month + 1, Number(date?.[2] ?? d)];
    if (new Date(Date.UTC(day[0], day[1] - 1, day[2])).getUTCDate() !== day[2]) return null;
    const at = inZone([day[0], day[1] - 1, day[2], hour, minute, 0], zone);
    if (at > now) return at;
    if (at === null || date?.[3] || iso) return null;
    if (month >= 0) return inZone([y + 1, month, day[2], hour, minute, 0], zone);
    const tomorrow = new Date(Date.UTC(y, m, d + 1));
    return inZone([tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate(), hour, minute, 0], zone);
  } catch {
    return null; // an unrecognized zone
  }
}

export function classify({ ok, text, error, detail, code, status, headers }, now = Date.now()) {
  const message = ok ? (line.test(text ?? "") || /^\s*(?:api )?error:\s*[^\r\n]+\s*$/i.test(text ?? "") ? text : "") : [code, detail, error?.message ?? error].filter(Boolean).join(" ");
  const kind = LIMIT.test(message) ? "limit"
    : status === 402 || CREDIT.test(message) ? "credit"
    : [429, 529].includes(status) || RATE.test(message) ? "rate" : "other";
  return { kind, until: kind === "other" ? null : resetTime(message, headers, now) };
}

export function when(until, now = Date.now()) {
  if (!until) return "";
  const time = until - now <= 7 * 86400_000;
  return new Intl.DateTimeFormat("en-GB", time
    ? { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    : { day: "numeric", month: "short", ...(new Date(now).getFullYear() !== new Date(until).getFullYear() ? { year: "numeric" } : {}) })
    .format(until).replace(",", "");
}
