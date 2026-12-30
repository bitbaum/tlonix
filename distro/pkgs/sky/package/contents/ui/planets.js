.pragma library
// Made by scripts/wallpaper-data.mjs from the website's js/astro.js. Do not edit by hand.
// Low-precision astronomy, shared by the time-of-day theme and the sky. What each part is good to is measured by
// scripts/check-astro.mjs against PyEphem (scripts/astro-reference.json) and stated in docs/sky-spec.md.
const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
const norm360 = (a) => ((a % 360) + 360) % 360;
const jd = (date) => date.getTime() / 86400000 + 2440587.5;
const gmst = (J) => norm360(280.46061837 + 360.98564736629 * (J - 2451545));
function sunRaDec(J) {
  const n = J - 2451545, L = norm360(280.46 + 0.9856474 * n), g = norm360(357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, eps = (23.439 - 4e-7 * n) * D2R;
  return { ra: Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * R2D, dec: Math.asin(Math.sin(eps) * Math.sin(lam)) * R2D };
}
// The Moon and the planets: Paul Schlyter's method ("How to compute planetary positions", stjarnhimlen.se/comp/ppcomp.html):
// osculating elements that drift linearly with the day, Kepler's equation, and for the Moon and the two giants the largest
// periodic perturbations. Elements and results are for the equinox of date. Distances: the Moon in Earth radii, the rest in AU.
const sind = (x) => Math.sin(x * D2R), cosd = (x) => Math.cos(x * D2R);
const dayOf = (J) => J - 2451543.5; // Schlyter counts days from 2000 January 0.0 UT
const obliquity = (d) => 23.4393 - 3.563e-7 * d;
function kepler(M, e) { // eccentric anomaly in degrees
  let E = M + e * R2D * sind(M) * (1 + e * cosd(M));
  for (let k = 0; k < 8; k++) { const dE = (E - e * R2D * sind(E) - M) / (1 - e * cosd(E)); E -= dE; if (Math.abs(dE) < 1e-6) break; }
  return E;
}
function orbit(el) { // heliocentric (or geocentric, for the Moon) ecliptic rectangular, of date
  const E = kepler(norm360(el.M), el.e), xv = el.a * (cosd(E) - el.e), yv = el.a * Math.sqrt(1 - el.e * el.e) * sind(E);
  const v = Math.atan2(yv, xv) * R2D, r = Math.hypot(xv, yv), u = v + el.w;
  return { x: r * (cosd(el.N) * cosd(u) - sind(el.N) * sind(u) * cosd(el.i)), y: r * (sind(el.N) * cosd(u) + cosd(el.N) * sind(u) * cosd(el.i)), z: r * sind(u) * sind(el.i), r };
}
const sunEl = (d) => ({ N: 0, i: 0, w: 282.9404 + 4.70935e-5 * d, a: 1, e: 0.016709 - 1.151e-9 * d, M: 356.047 + 0.9856002585 * d });
function eclToEq(x, y, z, d) { const e = obliquity(d); return [x, y * cosd(e) - z * sind(e), y * sind(e) + z * cosd(e)]; }
const vecToRaDec = (v) => ({ ra: norm360(Math.atan2(v[1], v[0]) * R2D), dec: Math.asin(v[2] / Math.hypot(v[0], v[1], v[2])) * R2D, dist: Math.hypot(v[0], v[1], v[2]) });
function moonRaDec(J) { // geocentric, of date; dist in Earth radii
  const d = dayOf(J), sun = sunEl(d);
  const el = { N: 125.1228 - 0.0529538083 * d, i: 5.1454, w: 318.0634 + 0.1643573223 * d, a: 60.2666, e: 0.0549, M: 115.3654 + 13.0649929509 * d };
  const o = orbit(el);
  let lon = Math.atan2(o.y, o.x) * R2D, lat = Math.atan2(o.z, Math.hypot(o.x, o.y)) * R2D, r = o.r;
  const Ms = norm360(sun.M), Mm = norm360(el.M), Ls = Ms + sun.w, Lm = Mm + el.w + el.N, D = Lm - Ls, F = Lm - el.N;
  lon += -1.274 * sind(Mm - 2 * D) + 0.658 * sind(2 * D) - 0.186 * sind(Ms) - 0.059 * sind(2 * Mm - 2 * D) - 0.057 * sind(Mm - 2 * D + Ms)
    + 0.053 * sind(Mm + 2 * D) + 0.046 * sind(2 * D - Ms) + 0.041 * sind(Mm - Ms) - 0.035 * sind(D) - 0.031 * sind(Mm + Ms)
    - 0.015 * sind(2 * F - 2 * D) + 0.011 * sind(Mm - 4 * D);
  lat += -0.173 * sind(F - 2 * D) - 0.055 * sind(Mm - F - 2 * D) - 0.046 * sind(Mm + F - 2 * D) + 0.033 * sind(F + 2 * D) + 0.017 * sind(2 * Mm + F);
  r += -0.58 * cosd(Mm - 2 * D) - 0.46 * cosd(2 * D);
  return vecToRaDec(eclToEq(r * cosd(lat) * cosd(lon), r * cosd(lat) * sind(lon), r * sind(lat), d));
}
// As seen from the place, not from the Earth's centre: the Moon is near enough for that to move it by up to a degree.
function moonTopo(J, latDeg, lstDeg) {
  const m = moonRaDec(J), g = eqVec(m.ra, m.dec).map((c) => c * m.dist);
  const o = [cosd(latDeg) * cosd(lstDeg), cosd(latDeg) * sind(lstDeg), sind(latDeg)]; // the observer, one Earth radius out
  return Object.assign(vecToRaDec([g[0] - o[0], g[1] - o[1], g[2] - o[2]]), { geo: m }); // (no object spread here: Qt runs this too)
}
const PLANETS = {
  Mercury: (d) => ({ N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d }),
  Venus: (d) => ({ N: 76.6799 + 2.4659e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.891 + 1.38374e-5 * d, a: 0.72333, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d }),
  Mars: (d) => ({ N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d }),
  Jupiter: (d) => ({ N: 100.4542 + 2.76854e-5 * d, i: 1.303 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.895 + 0.0830853001 * d }),
  Saturn: (d) => ({ N: 113.6634 + 2.3898e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.967 + 0.0334442282 * d }),
};
// the five planets seen by eye: geocentric RA/Dec of date, distance (AU) and visual magnitude
function planets(J) {
  const d = dayOf(J), se = sunEl(d), so = orbit(se), Mj = norm360(PLANETS.Jupiter(d).M), Msa = norm360(PLANETS.Saturn(d).M);
  const xs = so.r * cosd(Math.atan2(so.y, so.x) * R2D), ys = so.r * sind(Math.atan2(so.y, so.x) * R2D); // the Sun, from the Earth
  return Object.entries(PLANETS).map(([name, f]) => {
    const h = orbit(f(d));
    let lon = Math.atan2(h.y, h.x) * R2D, lat = Math.atan2(h.z, Math.hypot(h.x, h.y)) * R2D;
    if (name === "Jupiter") lon += -0.332 * sind(2 * Mj - 5 * Msa - 67.6) - 0.056 * sind(2 * Mj - 2 * Msa + 21) + 0.042 * sind(3 * Mj - 5 * Msa + 21) - 0.036 * sind(Mj - 2 * Msa) + 0.022 * cosd(Mj - Msa) + 0.023 * sind(2 * Mj - 3 * Msa + 52) - 0.016 * sind(Mj - 5 * Msa - 69);
    if (name === "Saturn") {
      lon += 0.812 * sind(2 * Mj - 5 * Msa - 67.6) - 0.229 * cosd(2 * Mj - 4 * Msa - 2) + 0.119 * sind(Mj - 2 * Msa - 3) + 0.046 * sind(2 * Mj - 6 * Msa - 69) + 0.014 * sind(Mj - 3 * Msa + 32);
      lat += -0.02 * cosd(2 * Mj - 4 * Msa - 2) + 0.018 * sind(2 * Mj - 6 * Msa - 49);
    }
    const r = h.r, xh = r * cosd(lat) * cosd(lon), yh = r * cosd(lat) * sind(lon), zh = r * sind(lat);
    const xg = xh + xs, yg = yh + ys, zg = zh, R = Math.hypot(xg, yg, zg);
    const FV = Math.acos(Math.max(-1, Math.min(1, (r * r + R * R - so.r * so.r) / (2 * r * R)))) * R2D; // phase angle
    const base = { Mercury: [-0.36, 0.027], Venus: [-4.34, 0.013], Mars: [-1.51, 0.016], Jupiter: [-9.25, 0.014], Saturn: [-9.0, 0.044] }[name];
    let mag = base[0] + 5 * Math.log10(r * R) + base[1] * FV;
    if (name === "Mercury") mag += 2.2e-13 * FV ** 6;
    if (name === "Venus") mag += 4.2e-7 * FV ** 3;
    if (name === "Saturn") { // the rings, by how open they are to us
      const ir = 28.06, Nr = 169.51 + 3.82e-5 * d, glon = Math.atan2(yg, xg) * R2D, glat = Math.asin(zg / R) * R2D;
      const B = Math.asin(sind(glat) * cosd(ir) - cosd(glat) * sind(ir) * sind(glon - Nr));
      mag += -2.6 * Math.sin(Math.abs(B)) + 1.2 * Math.sin(B) ** 2;
    }
    return Object.assign({ name, mag }, vecToRaDec(eclToEq(xg, yg, zg, d)));
  });
}
// Precession: the stars' places are for the equinox of J2000; sidereal time, the Sun, the Moon and the planets are for the
// date. This matrix (Lieske et al. 1977) turns a J2000 vector into one of date; its transpose turns it back.
function precession(J) {
  const T = (J - 2451545) / 36525, as = D2R / 3600;
  const z0 = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * as, z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * as, th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * as;
  const cA = Math.cos(z0), sA = Math.sin(z0), cZ = Math.cos(z), sZ = Math.sin(z), cT = Math.cos(th), sT = Math.sin(th);
  return [[cA * cZ * cT - sA * sZ, -sA * cZ * cT - cA * sZ, -cZ * sT], [cA * sZ * cT + sA * cZ, -sA * sZ * cT + cA * cZ, -sZ * sT], [cA * sT, -sA * sT, cT]];
}
const matVec = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
const matTVec = (M, v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]];
const eqVec = (ra, dec) => [Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R)];
function altitude(ra, dec, lat, lst) {
  const H = (lst - ra) * D2R;
  return Math.asin(Math.sin(lat * D2R) * Math.sin(dec * D2R) + Math.cos(lat * D2R) * Math.cos(dec * D2R) * Math.cos(H)) * R2D;
}
