import { test } from "node:test";
import assert from "node:assert/strict";
import { compactWeather, createSiteServer, createWeather, parseCoordinate } from "../server.mjs";

const CURRENT = {
  cloud_cover: 87,
  precipitation: 0.4,
  rain: 0.3,
  snowfall: 0,
  weather_code: 61,
  visibility: 12000,
  is_day: 0,
};

function fakeUpstream(respond = () => ({ ok: true, json: async () => ({ current: CURRENT }) })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { calls, fetchImpl };
}

async function withServer(weatherAt, fn) {
  const server = createSiteServer({ weatherAt });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test("coordinates: one decimal, in range, nothing else", () => {
  assert.equal(parseCoordinate("47.3769", 90), 47.4);
  assert.equal(parseCoordinate("-0.04", 90), 0);
  assert.equal(parseCoordinate("8", 180), 8);
  assert.equal(parseCoordinate("90.1", 90), null);
  assert.equal(parseCoordinate("-180.5", 180), null);
  for (const bad of [null, "", "abc", "1e3", "NaN", "Infinity", " 47", "47.", "0x10"]) {
    assert.equal(parseCoordinate(bad, 90), null, String(bad));
  }
});

test("the compact shape", () => {
  assert.deepEqual(compactWeather(CURRENT), { cloud: 87, rain: 0.3, snow: 0, fog: false, code: 61, isDay: false });
  assert.equal(compactWeather({ weather_code: 45 }).fog, true);
  assert.equal(compactWeather({ weather_code: 3, visibility: 400 }).fog, true);
  assert.deepEqual(compactWeather({}), { cloud: null, rain: null, snow: null, fog: false, code: null, isDay: false });
});

test("only the rounded cell goes upstream, and nothing of the visitor's", async () => {
  const up = fakeUpstream();
  await withServer(createWeather({ fetchImpl: up.fetchImpl }), async (base) => {
    const res = await fetch(`${base}/api/weather?lat=47.37691&lon=8.54169`, {
      headers: { "x-forwarded-for": "203.0.113.7", cookie: "a=b" },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { cloud: 87, rain: 0.3, snow: 0, fog: false, code: 61, isDay: false });
  });
  assert.equal(up.calls.length, 1);
  const url = new URL(up.calls[0].url);
  assert.equal(url.origin, "https://api.open-meteo.com");
  assert.equal(url.searchParams.get("latitude"), "47.4");
  assert.equal(url.searchParams.get("longitude"), "8.5");
  assert.match(url.searchParams.get("current"), /cloud_cover/);
  const sent = JSON.stringify(up.calls[0].init.headers);
  assert.doesNotMatch(sent, /203\.0\.113\.7|cookie/i);
  assert.ok(up.calls[0].init.signal, "a timeout signal");
});

test("a cell is cached for ten minutes", async () => {
  let t = 1_000_000;
  const up = fakeUpstream();
  const weatherAt = createWeather({ fetchImpl: up.fetchImpl, now: () => t });
  await weatherAt(47.4, 8.5);
  await weatherAt(47.4, 8.5);
  assert.equal(up.calls.length, 1);
  t += 10 * 60 * 1000 + 1;
  await weatherAt(47.4, 8.5);
  assert.equal(up.calls.length, 2);
});

test("a burst for one cell makes one call", async () => {
  const up = fakeUpstream();
  const weatherAt = createWeather({ fetchImpl: up.fetchImpl });
  await Promise.all([weatherAt(1, 1), weatherAt(1, 1), weatherAt(1, 1)]);
  assert.equal(up.calls.length, 1);
});

test("the cache holds at most 500 cells, dropping the oldest", async () => {
  const up = fakeUpstream();
  const weatherAt = createWeather({ fetchImpl: up.fetchImpl, now: () => 0, upstreamPerMinute: Infinity });
  for (let i = 0; i < 501; i++) await weatherAt(i / 10, 0);
  assert.equal(up.calls.length, 501);
  await weatherAt(50, 0); // the newest is still cached
  await weatherAt(0.1, 0); // so is the second oldest
  assert.equal(up.calls.length, 501);
  await weatherAt(0, 0); // the oldest was dropped
  assert.equal(up.calls.length, 502);
});

test("past the upstream budget a new cell is refused, a cached one is not", async () => {
  const up = fakeUpstream();
  const weatherAt = createWeather({ fetchImpl: up.fetchImpl, now: () => 0 });
  for (let i = 0; i < 60; i++) await weatherAt(i / 10, 1);
  await assert.rejects(weatherAt(10, 1));
  await weatherAt(0, 1);
  assert.equal(up.calls.length, 60);
});

test("bad coordinates answer 400; upstream failure answers 503 with an error", async () => {
  const up = fakeUpstream(() => ({ ok: false, status: 502, json: async () => ({}) }));
  await withServer(createWeather({ fetchImpl: up.fetchImpl }), async (base) => {
    for (const q of ["", "?lat=47", "?lat=91&lon=8", "?lat=x&lon=8"]) {
      const res = await fetch(`${base}/api/weather${q}`);
      assert.equal(res.status, 400, q);
      assert.ok((await res.json()).error);
    }
    assert.equal(up.calls.length, 0);
    const res = await fetch(`${base}/api/weather?lat=47.4&lon=8.5`);
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { error: "weather unavailable" });
  });
});

test("a timed-out upstream answers 503", async () => {
  const up = fakeUpstream((url, init) => {
    const err = new Error("The operation was aborted due to timeout");
    err.name = "TimeoutError";
    if (!init.signal) throw new Error("no signal");
    throw err;
  });
  await withServer(createWeather({ fetchImpl: up.fetchImpl }), async (base) => {
    const res = await fetch(`${base}/api/weather?lat=47.4&lon=8.5`);
    assert.equal(res.status, 503);
  });
});
