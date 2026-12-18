.pragma library
// Where the Sun and the Moon are, computed on this computer from the clock.
//
// Sun: the Astronomical Almanac's low-precision formula. Moon: the main
// periodic terms of Meeus, "Astronomical Algorithms", chapter 47, then moved
// from the Earth's centre to the place on its surface (parallax), because the
// Moon is close enough for that to shift it by up to a degree.
//
// How close this comes to an ephemeris is measured, not assumed: the build
// compares it with stored PyEphem values (distro/tests/astro-reference.json)
// and fails outside the bounds printed in distro/README.md.
//
// Not modelled: refraction (about half a degree at the horizon), nutation,
// and the height of the place above the sea.

var D2R = Math.PI / 180;
var R2D = 180 / Math.PI;

function norm360(a) { return ((a % 360) + 360) % 360; }
function norm180(a) { return norm360(a + 180) - 180; }
// Julian date of a JavaScript Date (UTC stands in for UT1; they differ by under a second).
function julian(date) { return date.getTime() / 86400000 + 2440587.5; }
// Greenwich mean sidereal time, degrees.
function gmst(J) { return norm360(280.46061837 + 360.98564736629 * (J - 2451545)); }
// Local sidereal time, degrees, at a longitude east of Greenwich.
function lst(J, lon) { return norm360(gmst(J) + lon); }
function obliquity(J) { return 23.439291 - 0.0130042 * (J - 2451545) / 36525; }

function equatorial(lam, bet, eps) {   // ecliptic degrees -> { ra, dec } degrees
    const l = lam * D2R, b = bet * D2R, e = eps * D2R;
    return {
        ra: norm360(Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)) * R2D),
        dec: Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)) * R2D
    };
}

// Altitude above the horizon (degrees) and hour angle (degrees, 0 on the
// meridian, negative before it) of a point at ra/dec, for a place and time.
function horizontal(ra, dec, lat, lstDeg) {
    const H = norm180(lstDeg - ra);
    const alt = Math.asin(Math.sin(lat * D2R) * Math.sin(dec * D2R)
                          + Math.cos(lat * D2R) * Math.cos(dec * D2R) * Math.cos(H * D2R)) * R2D;
    return { alt: alt, ha: H };
}

// ── the Sun ──────────────────────────────────────────────────────────────
function sunEcliptic(J) {
    const n = J - 2451545;
    const L = norm360(280.460 + 0.9856474 * n);
    const g = norm360(357.528 + 0.9856003 * n) * D2R;
    return norm360(L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
}
function sun(date, lat, lon) {
    const J = julian(date);
    const lam = sunEcliptic(J);
    const eq = equatorial(lam, 0, 23.439 - 0.0000004 * (J - 2451545));
    const h = horizontal(eq.ra, eq.dec, lat, lst(J, lon));
    return { ra: eq.ra, dec: eq.dec, lon: lam, elev: h.alt, ha: h.ha };
}

// ── the Moon ─────────────────────────────────────────────────────────────
// Each row: multiples of D, M, M', F; then the coefficient of the sine in
// longitude (1e-6 degree) and of the cosine in distance (metres).
var MOON_LR = [
    [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
    [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
    [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884]
];
// Multiples of D, M, M', F; coefficient of the sine in latitude (1e-6 degree).
var MOON_B = [
    [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
    [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
    [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475],
    [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335]
];

// Seen from the Earth's centre: ecliptic longitude and latitude (degrees) and distance (km).
function moonEcliptic(J) {
    const T = (J - 2451545) / 36525;
    const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
    const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T) * D2R;
    const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T) * D2R;
    const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T) * D2R;
    const F = norm360(93.2720950 + 483202.0175233 * T - 0.0036539 * T * T) * D2R;
    const E = 1 - 0.002516 * T - 0.0000074 * T * T;   // the Earth's orbit is slowly getting rounder
    const A1 = norm360(119.75 + 131.849 * T) * D2R;
    const A2 = norm360(53.09 + 479264.290 * T) * D2R;
    const A3 = norm360(313.45 + 481266.484 * T) * D2R;
    let sl = 0, sr = 0, sb = 0;
    for (let i = 0; i < MOON_LR.length; i++) {
        const t = MOON_LR[i];
        const a = t[0] * D + t[1] * M + t[2] * Mp + t[3] * F;
        const e = t[1] === 0 ? 1 : (Math.abs(t[1]) === 1 ? E : E * E);
        sl += t[4] * e * Math.sin(a);
        sr += t[5] * e * Math.cos(a);
    }
    for (let i = 0; i < MOON_B.length; i++) {
        const t = MOON_B[i];
        const a = t[0] * D + t[1] * M + t[2] * Mp + t[3] * F;
        const e = t[1] === 0 ? 1 : (Math.abs(t[1]) === 1 ? E : E * E);
        sb += t[4] * e * Math.sin(a);
    }
    sl += 3958 * Math.sin(A1) + 1962 * Math.sin(Lp * D2R - F) + 318 * Math.sin(A2);
    sb += -2235 * Math.sin(Lp * D2R) + 382 * Math.sin(A3) + 175 * Math.sin(A1 - F) + 175 * Math.sin(A1 + F)
        + 127 * Math.sin(Lp * D2R - Mp) - 115 * Math.sin(Lp * D2R + Mp);
    return { lon: norm360(Lp + sl / 1e6), lat: sb / 1e6, km: 385000.56 + sr / 1000 };
}

// Seen from a place on the surface: { ra, dec, elev, ha } in degrees, the
// phase as a fraction of the cycle (0 new, 0.25 first quarter, 0.5 full), and
// the lit part of the disc (0..1).
function moon(date, lat, lon) {
    const J = julian(date);
    const m = moonEcliptic(J);
    const geo = equatorial(m.lon, m.lat, obliquity(J));
    const lstDeg = lst(J, lon);

    // Parallax, on the flattened Earth, at sea level.
    const u = Math.atan(0.99664719 * Math.tan(lat * D2R));
    const rhoSin = 0.99664719 * Math.sin(u), rhoCos = Math.cos(u);
    const sinPi = 6378.14 / m.km;
    const H = (lstDeg - geo.ra) * D2R, d = geo.dec * D2R;
    const dRa = Math.atan2(-rhoCos * sinPi * Math.sin(H), Math.cos(d) - rhoCos * sinPi * Math.cos(H));
    const ra = norm360(geo.ra + dRa * R2D);
    const dec = Math.atan2((Math.sin(d) - rhoSin * sinPi) * Math.cos(dRa),
                           Math.cos(d) - rhoCos * sinPi * Math.cos(H)) * R2D;

    const h = horizontal(ra, dec, lat, lstDeg);
    const sunLon = sunEcliptic(J);
    // The angle between Sun and Moon in the sky decides how much of the disc is lit.
    const cosElong = Math.cos(m.lat * D2R) * Math.cos((m.lon - sunLon) * D2R);
    return {
        ra: ra, dec: dec, elev: h.alt, ha: h.ha,
        phase: norm360(m.lon - sunLon) / 360,
        lit: (1 - cosElong) / 2
    };
}
