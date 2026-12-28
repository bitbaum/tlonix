// Calendars by their private link: repeats, one moved, one cancelled, other
// time zones, and a link that nobody gets to see.
import { test } from "node:test";
import assert from "node:assert/strict";
process.env.TZ = "Europe/Zurich";
const { Calendars, linkOf } = await import("../server/calendar.mjs");
const { Reading } = await import("../server/web.mjs");

const event = (uid, lines) => ["BEGIN:VEVENT", `UID:${uid}`, "DTSTAMP:20260101T000000Z", ...lines, "END:VEVENT"];
const ICS = [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//t//t//EN", "X-WR-CALNAME:Anna",
  "BEGIN:VTIMEZONE", "TZID:America/New_York",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0400", "TZNAME:EDT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:-0400", "TZOFFSETTO:-0500", "TZNAME:EST", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
  "END:VTIMEZONE",
  ...event("a", ["SUMMARY:Call with New York", "DTSTART;TZID=America/New_York:20261229T090000", "DTEND;TZID=America/New_York:20261229T093000"]),
  // Every day since 2015, but not on the 30th; that of the 31st is moved to the afternoon.
  ...event("b", ["SUMMARY:Walk", "DTSTART:20150101T070000Z", "DTEND:20150101T073000Z", "RRULE:FREQ=DAILY", "EXDATE:20261230T070000Z"]),
  ...event("b", ["SUMMARY:Walk\\, later", "RECURRENCE-ID:20261231T070000Z", "DTSTART:20261231T140000Z", "DTEND:20261231T143000Z"]),
  ...event("c", ["SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261231", "DTEND;VALUE=DATE:20270102", "LOCATION:Zürich"]),
  ...event("d", ["SUMMARY:Off", "STATUS:CANCELLED", "DTSTART:20261229T100000Z", "DTEND:20261229T110000Z"]),
  ...event("e", ["SUMMARY:Broken", "DTSTART:tomorrow"]),
  "END:VCALENDAR", "",
].join("\r\n");
const LINK = "https://calendar.google.com/calendar/ical/anna/private-0/basic.ics";

function make(pages = { [LINK]: ICS }) {
  const s = { opened: [], asked: [], kept: null, now: +new Date("2026-12-29T08:00:00+01:00") };
  s.cal = new Calendars({
    keep: { read: async () => s.kept, store: async (x) => void (s.kept = x), clear: async () => void (s.kept = null) },
    open: async (u) => void s.opened.push(u),
    now: () => s.now,
    fetch: async (u) => {
      s.asked.push(String(u));
      const p = pages[u];
      if (p?.to) return new Response(null, { status: 302, headers: { location: p.to } });
      return p === undefined ? new Response("no", { status: 404 }) : new Response(p);
    },
  });
  return s;
}

test("a calendar is read once before it is kept, and its link is told to nobody", async () => {
  const s = make({ [LINK]: ICS, "https://example.org/page": "<html>hello</html>", "https://example.org/a": { to: "http://example.org/b" } });
  assert.match((await s.cal.use({ do: "look" })).note, /Settings/);
  for (const bad of ["", "hello", "http://calendar.google.com/x.ics", "https://localhost/x"]) await assert.rejects(s.cal.connect(bad), /whole link/);
  await assert.rejects(s.cal.connect("https://example.org/page"), /no calendar/);
  await assert.rejects(s.cal.connect("https://example.org/a"), /did not answer/);
  await assert.rejects(s.cal.connect("https://example.org/secret-1"), (e) => /copy it again/.test(e.message) && !e.message.includes("secret-1"));
  assert.equal(s.kept, null);
  assert.equal(linkOf("webcal://example.org/x.ics"), "https://example.org/x.ics");
  const v = await s.cal.connect(` ${LINK} `);
  assert.deepEqual(v.calendars.map((c) => [c.name, c.place]), [["Anna", "Google"]]);
  assert.doesNotMatch(JSON.stringify([v, await s.cal.use({ do: "look" })]), /private-0/);
  await assert.rejects(s.cal.connect(LINK), /already/);
  assert.deepEqual(await s.cal.disconnect(v.calendars[0].id), { calendars: [] });
  assert.equal(s.kept, null);
});

test("repeats, a moved one, a cancelled one, whole days and other time zones", async () => {
  const s = make();
  await s.cal.connect(LINK);
  const reading = new Reading({});
  const r = await s.cal.use({ do: "look", days: 4 }, reading);
  assert.equal(r.now, "Tuesday, 2026-12-29, 08:00");
  assert.equal(r.looked, "2026-12-29 to 2027-01-01");
  assert.deepEqual(
    r.appointments.map((a) => [a.title, a.day, a.from ?? "all day", a.until ?? a.to]),
    [
      ["Walk", "Tuesday, 2026-12-29", "08:00", "08:30"],
      ["Call with New York", "Tuesday, 2026-12-29", "15:00", "15:30"],
      ["Holiday", "Thursday, 2026-12-31", "all day", "Friday, 2027-01-01"],
      ["Walk, later", "Thursday, 2026-12-31", "15:00", "15:30"],
      ["Walk", "Friday, 2027-01-01", "08:00", "08:30"],
    ],
  );
  assert.equal(reading.strange, true);
  assert.deepEqual((await s.cal.use({ do: "look", days: 30, words: "zürich" })).appointments.map((a) => a.title), ["Holiday"]);
  assert.deepEqual((await s.cal.use({ do: "look", from: "2026-12-30", days: 1 })).appointments, []);
  assert.equal(s.asked.length, 1, "read once, then remembered for two minutes");
  s.now += 200_000;
  await s.cal.use({ do: "look" });
  assert.equal(s.asked.length, 2);
  reading.foreign = true;
  await assert.rejects(s.cal.use({ do: "look" }, reading), /not in the same answer as the web/);
});

test("a new appointment is filled in on the calendar's own page, and nobody is invited", async () => {
  const s = make();
  await s.cal.connect(LINK);
  const r = await s.cal.use({ do: "add", title: "Dentist &add=x@example.org", start: "2027-01-05T14:30", place: "Main street 1" });
  assert.match(r.note, /press Save/);
  const u = new URL(s.opened[0]);
  assert.equal(u.host, "calendar.google.com");
  assert.deepEqual([...u.searchParams], [["action", "TEMPLATE"], ["text", "Dentist &add=x@example.org"], ["dates", "20270105T143000/20270105T153000"], ["ctz", "Europe/Zurich"], ["location", "Main street 1"]]);
  await s.cal.use({ do: "add", title: "Trip", start: "2027-01-05", end: "2027-01-06" });
  assert.equal(new URL(s.opened[1]).searchParams.get("dates"), "20270105/20270107");
  await assert.rejects(s.cal.use({ do: "add", title: "x", start: "2027-01-05T14:00", end: "2027-01-05T13:00" }), /before it begins/);
  const other = make({ "https://example.org/x.ics": ICS });
  await other.cal.connect("https://example.org/x.ics");
  assert.equal((await other.cal.use({ do: "add", title: "x", start: "2027-01-05" })).opened, false);
});
