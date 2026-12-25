import { describe, expect, it, vi } from "vitest";
import { compactWeather, createWeather, handleWeather, parseCoordinate } from "./weather";

const upstream = (current: Record<string, unknown>) => ({
  ok: true,
  status: 200,
  json: async () => ({ current }),
});
const CLEAR = {
  cloud_cover: 12,
  precipitation: 0,
  rain: 0,
  snowfall: 0,
  weather_code: 1,
  visibility: 24_000,
  is_day: 1,
};

const request = (query: string) => new Request(`http://localhost/api/weather${query}`);

describe("parseCoordinate", () => {
  it("rounds to a tenth of a degree, so a place becomes a cell", () => {
    expect(parseCoordinate("47.3769", 90)).toBe(47.4);
    expect(parseCoordinate("8.5417", 180)).toBe(8.5);
    expect(parseCoordinate("-33.86", 90)).toBe(-33.9);
  });
  it("has one zero", () => {
    expect(Object.is(parseCoordinate("-0.01", 90), 0)).toBe(true);
  });
  it("refuses what is not a coordinate", () => {
    for (const raw of [
      "",
      "abc",
      "1e2",
      "47.3.1",
      "91",
      "-90.1",
      " 47",
      "47 ",
      "+47",
      "0x10",
      null,
      undefined,
    ]) {
      expect(parseCoordinate(raw, 90)).toBeNull();
    }
    expect(parseCoordinate("180.1", 180)).toBeNull();
    expect(parseCoordinate("180", 180)).toBe(180);
  });
});

describe("compactWeather", () => {
  it("keeps the six things the sky needs", () => {
    expect(compactWeather(CLEAR)).toEqual({
      cloud: 12,
      rain: 0,
      snow: 0,
      fog: false,
      code: 1,
      isDay: true,
    });
  });
  it("reads fog from the code or from the visibility", () => {
    expect(compactWeather({ ...CLEAR, weather_code: 45 }).fog).toBe(true);
    expect(compactWeather({ ...CLEAR, weather_code: 48 }).fog).toBe(true);
    expect(compactWeather({ ...CLEAR, visibility: 400 }).fog).toBe(true);
  });
  it("falls back to precipitation when rain is missing, and to null when both are", () => {
    expect(compactWeather({ precipitation: 1.2 }).rain).toBe(1.2);
    expect(compactWeather({}).rain).toBeNull();
    expect(compactWeather(null)).toEqual({
      cloud: null,
      rain: null,
      snow: null,
      fog: false,
      code: null,
      isDay: false,
    });
  });
});

describe("createWeather", () => {
  it("asks upstream for the rounded cell only, with nothing of the visitor's", async () => {
    const fetchImpl = vi.fn(async () => upstream(CLEAR));
    const weatherAt = createWeather({ fetchImpl });
    await weatherAt(47.4, 8.5);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toContain("latitude=47.4&longitude=8.5");
    expect(url.startsWith("https://api.open-meteo.com/v1/forecast?")).toBe(true);
    expect(init.headers).toEqual({ accept: "application/json", "user-agent": "tlonix-site" });
  });

  it("answers a cell from memory for ten minutes, then asks again", async () => {
    let clock = 1_000_000;
    const fetchImpl = vi.fn(async () => upstream(CLEAR));
    const weatherAt = createWeather({ fetchImpl, now: () => clock });
    await weatherAt(47.4, 8.5);
    clock += 9 * 60_000;
    await weatherAt(47.4, 8.5);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    clock += 2 * 60_000;
    await weatherAt(47.4, 8.5);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("makes one upstream call for a burst on the same cell", async () => {
    const fetchImpl = vi.fn(async () => upstream(CLEAR));
    const weatherAt = createWeather({ fetchImpl });
    await Promise.all([weatherAt(1, 1), weatherAt(1, 1), weatherAt(1, 1)]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("stops asking upstream when a minute's budget is spent, and starts again the next minute", async () => {
    let clock = 60_000 * 1000;
    const fetchImpl = vi.fn(async () => upstream(CLEAR));
    const weatherAt = createWeather({ fetchImpl, now: () => clock, upstreamPerMinute: 2 });
    await weatherAt(1, 1);
    await weatherAt(2, 2);
    await expect(weatherAt(3, 3)).rejects.toThrow("budget");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    clock += 60_000;
    await weatherAt(3, 3);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("shows a sky up to two hours old while upstream does not answer, and none older", async () => {
    let clock = 1_000_000;
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(upstream(CLEAR))
      .mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });
    const weatherAt = createWeather({ fetchImpl, now: () => clock });
    await weatherAt(1, 1);
    clock += 60 * 60_000;
    await expect(weatherAt(1, 1)).resolves.toMatchObject({ cloud: 12 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    clock += 61 * 60_000;
    await expect(weatherAt(1, 1)).rejects.toThrow("502");
  });

  it("does not remember a failure", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) })
      .mockResolvedValueOnce(upstream(CLEAR));
    const weatherAt = createWeather({ fetchImpl });
    await expect(weatherAt(1, 1)).rejects.toThrow("502");
    await expect(weatherAt(1, 1)).resolves.toMatchObject({ cloud: 12 });
  });

  it("refuses an upstream answer with no weather in it", async () => {
    const weatherAt = createWeather({
      fetchImpl: async () => ({ ok: true, json: async () => ({}) }),
    });
    await expect(weatherAt(1, 1)).rejects.toThrow("no current weather");
  });
});

describe("GET /api/weather", () => {
  it("answers the rounded cell and lets a browser keep it ten minutes", async () => {
    const weatherAt = vi.fn(async () => compactWeather(CLEAR));
    const res = await handleWeather(request("?lat=47.3769&lon=8.5417"), weatherAt);
    expect(res.status).toBe(200);
    expect(weatherAt).toHaveBeenCalledWith(47.4, 8.5);
    expect(res.headers.get("cache-control")).toBe("public, max-age=600");
    expect(await res.json()).toEqual({
      cloud: 12,
      rain: 0,
      snow: 0,
      fog: false,
      code: 1,
      isDay: true,
    });
  });

  it("refuses missing or impossible coordinates without asking upstream", async () => {
    const weatherAt = vi.fn();
    for (const query of [
      "",
      "?lat=47.4",
      "?lat=abc&lon=8.5",
      "?lat=91&lon=8.5",
      "?lat=47.4&lon=181",
    ]) {
      const res = await handleWeather(request(query), weatherAt);
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        error: "lat (-90..90) and lon (-180..180) are required numbers",
      });
    }
    expect(weatherAt).not.toHaveBeenCalled();
  });

  it("says the weather is unavailable, and logs the reason but never the place", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleWeather(request("?lat=47.4&lon=8.5"), async () => {
      throw new Error("upstream answered 500");
    });
    // Not an error in the visitor's browser: nothing is known, so the page draws its own sky.
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({
      cloud: null,
      code: null,
      error: "weather unavailable",
    });
    expect(logged).toHaveBeenCalledWith("weather unavailable:", "upstream answered 500");
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/47\.4|8\.5/);
    logged.mockRestore();
  });
});
