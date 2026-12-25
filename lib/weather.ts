/**
 * GET /api/weather?lat=47.4&lon=8.5 -> {cloud, rain, snow, fog, code, isDay},
 * the current sky over a 0.1-degree cell (about 11 km) from Open-Meteo,
 * fetched here so the visitor's browser talks to no one else. Coordinates are
 * rounded on the server whatever the page sends, and the rounded cell is the
 * only thing that goes upstream: no IP, no headers of the visitor's, nothing
 * logged about who asked or where.
 */
const WEATHER_TTL_MS = 10 * 60 * 1000;
// While Open-Meteo does not answer, a sky up to two hours old is still a fair one.
const WEATHER_STALE_MS = 2 * 60 * 60 * 1000;
const WEATHER_MAX_CELLS = 500;
const WEATHER_TIMEOUT_MS = 5000;
// Every cache miss is one call to Open-Meteo's free, rate-limited API. A
// script walking the grid would otherwise spend it for every visitor; past
// this many misses a minute, new cells have no weather until the minute turns.
const WEATHER_UPSTREAM_PER_MINUTE = 60;
const WEATHER_FIELDS = "cloud_cover,precipitation,rain,snowfall,weather_code,visibility,is_day";

export interface Weather {
  cloud: number | null;
  rain: number | null;
  snow: number | null;
  fog: boolean;
  code: number | null;
  isDay: boolean;
}

export type WeatherAt = (lat: number, lon: number) => Promise<Weather>;

/** One decimal, inside the range, or null. "-0" becomes 0 so it shares a cell. */
export function parseCoordinate(raw: unknown, limit: number): number | null {
  if (typeof raw !== "string" || !/^-?\d{1,3}(\.\d{1,12})?$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) > limit) return null;
  return Math.round(n * 10) / 10 || 0;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function compactWeather(current: Record<string, unknown> | null | undefined): Weather {
  const code = num(current?.weather_code);
  const visibility = num(current?.visibility);
  return {
    cloud: num(current?.cloud_cover),
    rain: num(current?.rain) ?? num(current?.precipitation),
    snow: num(current?.snowfall),
    // WMO 45 and 48 are fog; under a kilometre of visibility reads as fog too.
    fog: code === 45 || code === 48 || (visibility !== null && visibility < 1000),
    code,
    isDay: current?.is_day === 1,
  };
}

type FetchLike = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;

export function createWeather({
  fetchImpl = globalThis.fetch as unknown as FetchLike,
  now = Date.now,
  upstreamPerMinute = WEATHER_UPSTREAM_PER_MINUTE,
}: { fetchImpl?: FetchLike; now?: () => number; upstreamPerMinute?: number } = {}): WeatherAt {
  const cache = new Map<string, { at: number; value: Weather }>(); // oldest first
  const inflight = new Map<string, Promise<Weather>>(); // so a burst makes one call
  let minute = 0;
  let missesThisMinute = 0;

  async function fetchCell(lat: number, lon: number): Promise<Weather> {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=${WEATHER_FIELDS}`;
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
      headers: { accept: "application/json", "user-agent": "tlonix-site" },
    });
    if (!res.ok) throw new Error(`upstream answered ${res.status}`);
    const body = (await res.json()) as { current?: unknown } | null;
    if (!body || typeof body.current !== "object" || body.current === null) {
      throw new Error("upstream sent no current weather");
    }
    return compactWeather(body.current as Record<string, unknown>);
  }

  return async function weatherAt(lat, lon) {
    const hit = cache.get(`${lat},${lon}`);
    if (hit && now() - hit.at < WEATHER_TTL_MS) return hit.value;
    try {
      return await fresh(lat, lon);
    } catch (error) {
      if (hit && now() - hit.at < WEATHER_STALE_MS) return hit.value;
      throw error;
    }
  };

  async function fresh(lat: number, lon: number): Promise<Weather> {
    const key = `${lat},${lon}`;
    const running = inflight.get(key);
    if (running) return running;

    const m = Math.floor(now() / 60000);
    if (m !== minute) {
      minute = m;
      missesThisMinute = 0;
    }
    if (++missesThisMinute > upstreamPerMinute) {
      throw new Error("upstream budget spent for this minute");
    }

    const pending = fetchCell(lat, lon)
      .then((value) => {
        cache.delete(key);
        cache.set(key, { at: now(), value });
        while (cache.size > WEATHER_MAX_CELLS) {
          const oldest = cache.keys().next().value;
          if (oldest === undefined) break;
          cache.delete(oldest);
        }
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
    return pending;
  }
}

/** The route, with the lookup passed in so a test can stand in for Open-Meteo. */
export async function handleWeather(request: Request, weatherAt: WeatherAt): Promise<Response> {
  const url = new URL(request.url);
  const lat = parseCoordinate(url.searchParams.get("lat"), 90);
  const lon = parseCoordinate(url.searchParams.get("lon"), 180);
  if (lat === null || lon === null) {
    return Response.json(
      { error: "lat (-90..90) and lon (-180..180) are required numbers" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    return Response.json(await weatherAt(lat, lon), {
      headers: { "Cache-Control": "public, max-age=600" },
    });
  } catch (error) {
    // The reason only: never the cell, never the visitor.
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "upstream timed out"
        : error instanceof Error
          ? error.message
          : "unknown";
    console.error("weather unavailable:", reason);
    // An answer, not an error: the page then shows a sky of its own. A 503 is
    // an error line in every visitor's browser, and on 2026-12-25 one took a
    // good version off the site again (the check after a deploy counts them).
    return Response.json(
      { ...compactWeather(null), error: "weather unavailable" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
