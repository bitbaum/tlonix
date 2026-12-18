// Low-precision astronomy, shared by the time-of-day theme and the sky.
// Errors are well under a degree: plenty for a picture and for "is it dusk yet".
const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
const norm360 = (a) => ((a % 360) + 360) % 360;
const jd = (date) => date.getTime() / 86400000 + 2440587.5;
const gmst = (J) => norm360(280.46061837 + 360.98564736629 * (J - 2451545));
function sunRaDec(J) {
  const n = J - 2451545, L = norm360(280.46 + 0.9856474 * n), g = norm360(357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, eps = (23.439 - 4e-7 * n) * D2R;
  return { ra: Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * R2D, dec: Math.asin(Math.sin(eps) * Math.sin(lam)) * R2D };
}
function moonRaDec(J) {
  const d = J - 2451545, L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * D2R, F = (93.272 + 13.22935 * d) * D2R;
  const lam = (L + 6.289 * Math.sin(M)) * D2R, bet = 5.128 * Math.sin(F) * D2R, eps = 23.439 * D2R;
  const x = Math.cos(bet) * Math.cos(lam), y = Math.cos(eps) * Math.cos(bet) * Math.sin(lam) - Math.sin(eps) * Math.sin(bet), z = Math.sin(eps) * Math.cos(bet) * Math.sin(lam) + Math.cos(eps) * Math.sin(bet);
  return { ra: Math.atan2(y, x) * R2D, dec: Math.asin(z) * R2D };
}
const eqVec = (ra, dec) => [Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R)];
function altitude(ra, dec, lat, lst) {
  const H = (lst - ra) * D2R;
  return Math.asin(Math.sin(lat * D2R) * Math.sin(dec * D2R) + Math.cos(lat * D2R) * Math.cos(dec * D2R) * Math.cos(H)) * R2D;
}

// A guess of the place from the time zone, as the desktop does when location is unknown.
// Never sent anywhere, never shown.
const TZ_PLACES = { "Europe/Zurich": [47.4, 8.5], "Europe/Berlin": [52.5, 13.4], "Europe/Paris": [48.9, 2.35], "Europe/London": [51.5, -0.1], "Europe/Madrid": [40.4, -3.7], "Europe/Rome": [41.9, 12.5], "Europe/Amsterdam": [52.4, 4.9], "Europe/Vienna": [48.2, 16.4], "Europe/Stockholm": [59.3, 18.1], "Europe/Warsaw": [52.2, 21], "Europe/Kyiv": [50.45, 30.5], "Europe/Moscow": [55.75, 37.6], "Europe/Istanbul": [41, 29], "America/New_York": [40.7, -74], "America/Chicago": [41.9, -87.6], "America/Denver": [39.7, -105], "America/Los_Angeles": [34, -118.2], "America/Toronto": [43.7, -79.4], "America/Mexico_City": [19.4, -99.1], "America/Sao_Paulo": [-23.5, -46.6], "America/Argentina/Buenos_Aires": [-34.6, -58.4], "America/Santiago": [-33.45, -70.7], "America/Bogota": [4.7, -74.1], "Asia/Tokyo": [35.7, 139.7], "Asia/Shanghai": [31.2, 121.5], "Asia/Hong_Kong": [22.3, 114.2], "Asia/Singapore": [1.35, 103.8], "Asia/Kolkata": [19, 72.8], "Asia/Dubai": [25.2, 55.3], "Asia/Seoul": [37.6, 127], "Asia/Bangkok": [13.75, 100.5], "Asia/Jakarta": [-6.2, 106.8], "Australia/Sydney": [-33.9, 151.2], "Australia/Melbourne": [-37.8, 145], "Australia/Perth": [-31.95, 115.9], "Pacific/Auckland": [-36.85, 174.8], "Africa/Johannesburg": [-26.2, 28], "Africa/Lagos": [6.5, 3.4], "Africa/Cairo": [30, 31.2], "Africa/Nairobi": [-1.3, 36.8] };
// A place the visitor chose (js/place.js) wins over the guess. It is kept in this browser only, already rounded.
const PLACE_KEY = "tlonix-place";
function chosenPlace() {
  try { const p = JSON.parse(localStorage.getItem(PLACE_KEY)); return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null; } catch { return null; }
}
function guessPlace() {
  const chosen = chosenPlace();
  if (chosen) return chosen;
  let tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* no Intl: use the offset */ }
  if (TZ_PLACES[tz]) return { lat: TZ_PLACES[tz][0], lon: TZ_PLACES[tz][1] };
  const y = new Date().getFullYear(), std = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
  const south = /^(Australia|Antarctica|Pacific\/(Auckland|Fiji|Chatham))|America\/(Argentina|Santiago|Sao_Paulo|Montevideo|Asuncion)|Africa\/(Johannesburg|Maputo|Harare|Windhoek)/.test(tz);
  return { lat: south ? -30 : 45, lon: -std / 4 };
}

// The sky the visitor chose in the dock, an hour and a weather, kept across pages for half a day.
const SKY_KEY = "tlonix-sky";
function skyChoice() {
  try { const c = JSON.parse(localStorage.getItem(SKY_KEY)); return c && Date.now() - c.ts < 432e5 ? c : {}; } catch { return {}; }
}
function saveSkyChoice(c) { try { localStorage.setItem(SKY_KEY, JSON.stringify({ ...skyChoice(), ...c, ts: Date.now() })); } catch { /* not kept */ } }
// the moment nearest to `base` whose clock reads `mod` minutes after midnight
// minutes after midnight on the clock of the chosen place (or of this browser)
function minutesOfDay(d) {
  const tz = chosenPlace()?.tz;
  if (tz) {
    try {
      const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
      return +p.find((x) => x.type === "hour").value * 60 + +p.find((x) => x.type === "minute").value;
    } catch { /* an unknown zone: the browser's clock */ }
  }
  return d.getHours() * 60 + d.getMinutes();
}
function atMinuteOfDay(base, mod) {
  let d = mod - minutesOfDay(base);
  if (d > 720) d -= 1440; else if (d <= -720) d += 1440;
  return new Date(+base + d * 6e4);
}

// The moment the site shows: now, the hour chosen in the dock, or ?at=<ISO time> for previews and tests.
function siteMoment() {
  const p = new URLSearchParams(location.search).get("at");
  const d = p ? new Date(p) : null;
  if (d && !isNaN(d)) return { date: d, fixed: true };
  const c = skyChoice();
  return { date: c.mod != null ? atMinuteOfDay(new Date(), c.mod) : new Date(), fixed: false };
}

// dawn / day / dusk / night, by the real sun over the guessed place: the same rule the desktop's colour schemes use.
function phaseAt(date, place) {
  const J = jd(date), s = sunRaDec(J), alt = altitude(s.ra, s.dec, place.lat, norm360(gmst(J) + place.lon));
  const morning = norm360(gmst(J) + place.lon - s.ra) > 180; // hour angle in the eastern half: before noon
  const phase = alt > 4 ? "day" : alt > -12 ? (morning ? "dawn" : "dusk") : "night";
  return { phase, sunAlt: alt };
}
