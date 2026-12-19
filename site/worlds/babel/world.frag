// The Library of Babel. A hexagonal well without a floor, arcades of books around it floor under
// floor, a lamp hanging in every arch, a stair tower at every corner, and no roof: above the rim,
// the real sky.
// Nothing is marched. A ray leaves our balustrade, crosses the air shaft and meets one of the well's
// six walls (a plane) or one of its six towers (a cylinder); on a wall the floor and the bay are
// found by division, and the gallery behind the arch is entered analytically (the arch's reveal,
// floor, ceiling, the wall of shelves, the lamp). The sun and the Moon reach into the well as far as
// the rim lets them, which is one more ray against the same six planes. The depths are taken by mist.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float A = 32.0;            // the well: metres from its axis to a wall
const float H = 3.9;             // floor to floor
const float SL = 0.5;            // thickness of a floor
const float NB = 9.0;            // arches to a wall
const float G = 3.4;             // depth of a gallery, railing to shelves
const float PW = 0.95, PD = 0.7; // a pier: width, depth
const float UP = 0.0;            // floors above the one we stand on
const float EYE = 1.68;
const float LY = 2.5, LN = 1.6, LR = 0.17;   // a lamp: height above its floor, depth behind the railing, radius
const float RAIL = 1.0;          // height of the railings
const float TR = 2.3;            // radius of a corner tower

float gS, gB, gRim, gLamp, gR, gYs;
vec2 gC;
vec3 gKey;
float gCy, gSy;
float gDay, gMd, gMf, gFogTop;
vec3 gTint;

vec3 toWorld(vec3 v) { return vec3(v.x * gCy + v.z * gSy, v.y, -v.x * gSy + v.z * gCy); }
vec3 toView(vec3 w) { return vec3(w.x * gCy - w.z * gSy, w.y, w.x * gSy + w.z * gCy); }

// the well's six walls: the nearest one a ray inside it will meet. k: which.
float hexHit(vec2 o, vec2 d, out float k) {
    float tb = 1e9; k = 0.0;
    for (int i = 0; i < 6; i++) {
        float a = float(i) * 1.0471976;
        vec2 n = vec2(sin(a), -cos(a));
        float dn = dot(d, n);
        if (dn > 1e-5) { float t = (A - dot(o - gC, n)) / dn; if (t < tb) { tb = t; k = float(i); } }
    }
    return tb;
}
// does light from direction S (a unit vector toward the light) reach p inside the well? The rim decides.
float litShaft(vec3 p, vec3 S) {
    if (S.y < 0.004) return 0.0;
    float k; float th = hexHit(p.xz, S.xz, k);
    float w = 0.12 + 0.012 * min(th, 400.0);
    return smoothstep(-w, w, p.y + S.y * th - gRim);
}
// how much of the sky a point in the well sees: less with every floor down
float skyVis(float y) { float dd = max(gRim - y, 0.0) / (A * 0.7); return 1.0 / (1.0 + dd * dd); }

// The light a wall in shade lives on: the sky from above, bluer by day, and what the sunlit walls
// opposite throw back. The sun reaches down the walls that face it as far as the far rim lets it
// (litD); a wall that looks at that lit band takes its warmth, most near the top (the form factor
// of a strip seen across the well).
vec3 shadeLight(vec3 N, float y) {
    vec3 sky = mix(skyLight(N), uSkyZenith * 0.45 + uAmbient * 0.2, 0.55 * gDay) * skyVis(y) * 0.8;
    float h2 = max(dot(gKey.xz, gKey.xz), 0.003);
    float litD = min(2.0 * A * gKey.y * inversesqrt(h2), 90.0);
    float zr = gRim - y, W2 = 4.0 * A * A;
    float F = 0.5 * (zr * inversesqrt(zr * zr + W2) - (zr - litD) * inversesqrt((zr - litD) * (zr - litD) + W2));
    float facing = 0.3 + 0.7 * max(-dot(N.xz, gKey.xz) * inversesqrt(h2), 0.0);
    return sky + uKeyColor * vec3(0.72, 0.6, 0.47) * F * facing * mix(0.4, 1.0, gDay);
}
// fog that fills the well to a level: whole below yTop, thinning above it. Its integral along a
// segment of length t that runs from height y0 to y1.
float slab(float y0, float y1, float t, float yTop, float f) {
    float a = min(y0, y1), b = max(y0, y1);
    float g0 = exp(-f * max(a - yTop, 0.0));
    if (b - a < 1e-3) return t * g0;
    return t / (b - a) * (clamp(yTop - a, 0.0, b - a) + (g0 - exp(-f * max(b - yTop, 0.0))) / f);
}
// the air between ro and ro + rd t: how much of what lies behind it the mist and the fog take
float air(vec3 ro, vec3 rd, float t) {
    float m = lowMist(ro, rd, t, gMd, gMf);
    float tf = uFog > 0.001 ? 0.035 * uFog * slab(ro.y, ro.y + rd.y * t, t, gFogTop, 0.45) : 0.0;
    return 1.0 - (1.0 - m) * exp(-tf);
}
// distance takes a little too; weather more (not lib haze(): fog here is a layer, not a veil)
float farAir(float t) { return 1.0 - exp(-t * 0.001 * (1.0 + 3.0 * uFog + 2.5 * uRain + 3.5 * uSnow + uCloud)); }
// the length of a ray, between t0 and t1, that lies in the light of the key: the rim's shadow is
// bounded by planes, so the lit part is one interval, found exactly
float litLength(vec3 ro, vec3 rd, float t0, float t1) {
    if (gKey.y < 0.004) return 0.0;
    for (int i = 0; i < 6; i++) {
        float a = float(i) * 1.0471976;
        vec2 n = vec2(sin(a), -cos(a));
        float dn = dot(gKey.xz, n);
        if (dn < 1e-4) continue;
        float c = ro.y - gRim + gKey.y * (A - dot(ro.xz - gC, n)) / dn;
        float e = rd.y - gKey.y * dot(rd.xz, n) / dn;
        if (abs(e) < 1e-6) { if (c < 0.0) return 0.0; continue; }
        float tc = -c / e;
        if (e > 0.0) t0 = max(t0, tc); else t1 = min(t1, tc);
    }
    return max(t1 - t0, 0.0);
}

// a train of pulses of period 1 and the given duty, averaged over a footprint w: exact, so a
// balustrade or a shelf of books becomes tone when it is smaller than a pixel
float pulse(float x, float duty, float w) {
    w = max(w, 1e-4);
    float a = x - 0.5 * w, b = x + 0.5 * w;
    return ((floor(b) * duty + min(fract(b), duty)) - (floor(a) * duty + min(fract(a), duty))) / w;
}
// a band lo..hi in x, averaged over a footprint w
float band(float x, float lo, float hi, float w) { w = max(w, 1e-4); return clamp((min(x + 0.5 * w, hi) - max(x - 0.5 * w, lo)) / w, 0.0, 1.0); }

// one lamp: most burn, some are out, whole reaches of the Library are dark; each breathes on its own clock,
// a whole number of breaths to the hour (uTime wraps at 3600 s), between 10 and 30 s each
float lampOf(vec3 id) {
    vec3 h3 = hash33(id + 3.1);
    float h = h3.x;
    float region = step(0.36, hash12(floor(vec2(id.x + id.z * 5.0, id.y) / vec2(3.0, 2.0) + vec2(0.5 * floor(id.y / 2.0), 0.0)) + floor(uSeed * 61.0) * 7.0));
    region = max(region, step(abs(id.z - 1.0), 0.5) * step(id.x, 4.5) * step(-2.5, id.y));     // the wall beside us is always inhabited
    float on = step(0.1, h) * mix(step(0.8, h), 1.0, region) * (0.7 + 0.45 * fract(h * 17.0));
    vec3 rdd = abs(id - vec3(6.0, -3.0, 2.0)); if (max(rdd.x, max(rdd.y, rdd.z)) < 0.5) on = 1.0;
    return on * (1.0 + 0.055 * sin(uTime * floor(120.0 + 240.0 * h3.y) * 0.0017453293 + h3.z * 6.2832));
}
// one lamp in the whole well is cold: somebody is reading
const vec3 READER = vec3(6.0, -3.0, 2.0);
vec3 lampTint(vec3 id) { vec3 dd = abs(id - READER); return max(dd.x, max(dd.y, dd.z)) < 0.5 ? mix(W_PHOSPHOR, vec3(0.5), 0.3) * 0.9 : W_GOLD; }

// stone: a dark tufa, warm where it is dry, with the stains of a very long time
vec3 stone(vec2 q, float px) {
    float st = vnoise(q * vec2(0.21, 0.13)) * 0.6 + vnoise(q * vec2(0.9, 0.35) + 7.0) * 0.4;
    float streak = vnoise(vec2(q.x * 2.3, q.y * 0.16));
    float grain = px < 0.06 ? (vnoise(q * 11.0) - 0.5) * smoothstep(0.06, 0.01, px) : 0.0;
    vec3 c = mix(vec3(0.13, 0.112, 0.092), vec3(0.105, 0.108, 0.11), smoothstep(0.35, 0.75, st));
    return c * (0.6 + 0.55 * st - 0.3 * streak * streak + 0.2 * grain);
}

// The spines on a shelf wall, u across and y up from the floor (metres), fu fy the footprint.
vec3 shelves(float u, float y, float fu, float fy, vec3 id, out float gloss) {
    float y0 = 0.3, pitch = 0.46, rows = 7.0;
    float sy = (y - y0) / pitch;
    float inCase = band(y, y0, y0 + rows * pitch, fy);
    float board = 1.0 - pulse(sy, 0.9, fy / pitch);
    float row = clamp(floor(sy), 0.0, rows - 1.0), yr = fract(sy) / 0.9;
    float slotW = 0.046, sx = u / slotW, slot = floor(sx);
    vec3 hb = hash32(vec2(slot + id.x * 131.0, row + id.y * 17.0 + id.z * 71.0));
    float tall = 0.7 + 0.27 * hb.x;
    vec3 leather = mix(mix(vec3(0.14, 0.045, 0.032), vec3(0.085, 0.075, 0.05), hb.y), mix(vec3(0.042, 0.066, 0.05), vec3(0.24, 0.2, 0.14), step(0.86, hb.z)), step(0.55, hb.x * hb.z + hb.y * 0.5));
    float gap = step(0.955, hb.y);
    float spine = (1.0 - gap) * step(yr, tall) * smoothstep(0.0, 0.12, min(fract(sx), 1.0 - fract(sx)) * 2.0 + 0.06);
    vec3 book = mix(vec3(0.012, 0.01, 0.008), leather * (0.75 + 0.5 * hb.z), spine);
    book += vec3(0.25, 0.17, 0.06) * spine * step(0.78, hb.z) * band(yr, 0.62 * tall, 0.68 * tall, fy / pitch * 1.1) * smoothstep(0.03, 0.008, fu);
    vec3 avg = vec3(0.07, 0.052, 0.038);
    book = mix(book, avg, smoothstep(0.012, 0.05, fu));
    float shade = mix(1.0, 0.55 + 0.45 * smoothstep(1.0, 0.55, yr), smoothstep(0.3, 0.05, fy / pitch));
    vec3 wood = vec3(0.075, 0.05, 0.032);
    vec3 c = mix(book * shade, wood, board);
    float upr = 1.0 - pulse(u / 1.1 + 0.5, 0.94, fu / 1.1);
    c = mix(c, wood * 0.8, upr);
    gloss = (1.0 - board) * 0.4;
    vec3 wall = stone(vec2(u, y) + id.xy * 3.7, fu);
    return mix(wall * 0.8, c, inCase);
}

// the arch of a bay, as a distance in the wall's face: x across from the bay's axis, y above the floor
float archD(vec2 e, out vec2 g) {
    if (e.y < gYs) { g = vec2(sign(e.x), 0.0); return abs(e.x) - gR; }
    vec2 v = vec2(e.x, e.y - gYs); float l = length(v);
    g = v / max(l, 1e-4);
    return l - gR;
}

// What a ray sees of one wall of the well. p: where it meets the wall's face; rd: its direction;
// k: the wall. Returns the colour; `em` receives the lamps' own light.
vec3 facade(float k, vec3 p, vec3 rd, float t, float cone, out vec3 em) {
    em = vec3(0.0);
    float a = k * 1.0471976;
    vec2 n = vec2(sin(a), -cos(a)), tau = vec2(cos(a), sin(a));
    float u = dot(p.xz - gC - A * n, tau) + 0.5 * gS;                    // 0..gS along the wall
    vec3 d = vec3(dot(rd.xz, tau), rd.y, dot(rd.xz, n));                 // along, up, into the wall
    float px = t * cone, hl = max(length(d.xz), 1e-3);
    float fu = px * hl / max(d.z, 0.04), fy = px / hl;
    vec3 Nf = vec3(-n.x, 0.0, -n.y);                                     // the face looks into the well
    vec3 Kl = vec3(dot(gKey.xz, tau), gKey.y, dot(gKey.xz, n));          // the key light in the wall's frame

    float top = (UP + 1.0) * H;
    float parapet = step(top, p.y);
    float fl = floor(min(p.y, top - 0.01) / H), yl = p.y - fl * H;
    float bay = floor(u / gB), ub = u - (bay + 0.5) * gB;
    vec3 id = vec3(bay, fl, k);

    // light on the face
    float vis = skyVis(p.y);
    float litS = litShaft(p + Nf * 0.05, gKey);
    float sunF = clamp((-Kl.z + 0.22) / 1.22, 0.0, 1.0) * smoothstep(-0.05, 0.05, -Kl.z) * litS;   // rough ashlar: a raking sun still finds its faces
    vec3 faceLight = uKeyColor * sunF + shadeLight(Nf, p.y) + uAmbient * 0.03 + W_GOLD * gLamp * 0.014;
    // what stands out of the wall (cornice, archivolt, railing, coping) catches a raking sun that the face only grazes
    vec3 catchL = uKeyColor * litS * smoothstep(0.0, 0.06, -Kl.z) * (0.2 + 0.5 * max(Kl.y, 0.0) + 0.3 * max(-Kl.z, 0.0));

    // the arch, and the railing across it
    vec2 ga; float dA = archD(vec2(ub, yl), ga);
    float fA = max(length(vec2(fu, fy) * ga), 1e-4);
    float slot = step(abs(bay - floor(NB * 0.5)), 0.5);                // the middle bay of every wall is a shaft, not an arch
    if (slot > 0.5) { dA = max(abs(ub) - gR, yl - (H - SL)); ga = abs(ub) - gR > yl - (H - SL) ? vec2(1.0, 0.0) : vec2(0.0, 1.0); fA = max(length(vec2(fu, fy) * ga), 1e-4); }
    float open = clamp(0.5 - dA / fA, 0.0, 1.0) * (1.0 - parapet);
    float railTop = band(yl, RAIL - 0.13, RAIL, fy), railBase = band(yl, -1.0, 0.13, fy);
    float yn = clamp((yl - 0.13) / (RAIL - 0.26), 0.0, 1.0);
    float rB = 0.04 + 0.055 * exp(-(yn - 0.3) * (yn - 0.3) / 0.045) + 0.02 * exp(-(yn - 0.93) * (yn - 0.93) / 0.004);
    float bp = 0.32;
    float thick = min(abs(d.x) / max(d.z, 0.05) * 2.0 * rB / bp, 1.0);     // seen aslant, balusters close ranks
    float duty = min(2.0 * rB / bp + thick, 1.0);
    float bal = band(yl, 0.13, RAIL - 0.13, fy) * pulse(ub / bp + 0.5 * duty, duty, fu / bp);
    float rail = clamp(max(max(railTop, railBase), bal), 0.0, 1.0);
    float front = 1.0 - open * (1.0 - rail);

    vec3 fc = vec3(0.0);
    if (front > 0.004) {
    vec3 sAlb = stone(vec2(u + k * 37.0, p.y), px) * gTint;
    fc = sAlb * faceLight;
    // the mouldings: an archivolt round every arch, an impost where it springs, a cornice at every floor
    float detail = smoothstep(0.25, 0.06, max(fu, fy));
    fc *= 1.0 + detail * (0.16 * band(dA, 0.0, 0.26, fA) - 0.3 * band(dA, 0.26, 0.31, fA));
    fc *= 1.0 + detail * 0.2 * band(yl, gYs - 0.16, gYs, fy) * step(0.0, dA) * step(yl, gYs + 0.01);
    if (slot < 0.5 && yl > gYs) {
        float ang = atan(ub, yl - gYs);                                    // voussoirs: the arch's stones
        fc *= 1.0 - 0.28 * band(dA, 0.0, 0.26, fA) * (1.0 - pulse(ang / 0.2244 + 0.5, 0.93, max(fu, fy) / (0.2244 * gR))) * smoothstep(0.07, 0.02, max(fu, fy));
    }
    // soot above every arch where a lamp has burned for ever; damp running from every cornice
    fc *= 1.0 - 0.4 * (1.0 - slot) * smoothstep(0.9, 0.0, dA) * smoothstep(gYs + gR * 0.4, gYs + gR, yl) * exp(-ub * ub / (gR * gR * 0.5)) * (1.0 - parapet);
    fc *= 1.0 - 0.3 * smoothstep(0.35, 0.8, vnoise(vec2(u * 1.7 + k * 9.0, fl * 3.1))) * smoothstep(-1.2, H - SL, yl) * (1.0 - parapet);
    float soff = band(yl, H - SL, H - SL + 0.12, fy) * (1.0 - parapet);
    float dent = pulse(u / 0.36, 0.5, fu / 0.36);
    fc *= 1.0 - 0.5 * soff * mix(dent, 0.5, smoothstep(0.1, 0.3, fu));
    fc *= 1.0 + 0.22 * band(yl, H - 0.12, H, fy) * (1.0 - parapet);
    // the parapet: a coping, and the shadow under it
    fc *= 1.0 + parapet * (0.25 * band(p.y, gRim - 0.14, gRim, fy) - 0.3 * band(p.y, gRim - 0.2, gRim - 0.14, fy));
    // ashlar: courses a pixel can hold
    fc *= 1.0 - 0.16 * (1.0 - pulse(p.y / 0.6, 0.94, fy / 0.6)) * smoothstep(0.12, 0.03, fy);
    float relief = detail * 0.5 * band(dA, 0.0, 0.26, fA) + (1.0 - parapet) * (0.9 * band(yl, H - 0.12, H, fy) + open * (railTop + 0.6 * bal))
        + parapet * band(p.y, gRim - 0.14, gRim, fy);
    fc += sAlb * catchL * min(relief, 1.0);
    // snow lies on every ledge it can reach, rain darkens the stone
    float drift = 0.05 + 0.09 * vnoise(vec2(u * 1.3 + k * 5.0, fl * 7.0)) * smoothstep(0.5, 0.05, fy);   // snow lies in drifts, deeper here than there
    float ledge = max(band(yl, RAIL - 0.02, RAIL + drift, fy) * open, band(yl, -0.02, drift * 0.6, fy) * 0.75);
    ledge = max(ledge, parapet * band(p.y, gRim - drift * 1.6, gRim + 0.2, fy));
    float reach = smoothstep(-6.0 * H, 0.0, p.y);                    // it falls a few floors into the well before the warm air takes it
    fc = mix(fc * (1.0 - 0.35 * uWet), vec3(0.5, 0.54, 0.6) * (uAmbient * 1.5 + uKeyColor * 0.2 + W_GOLD * gLamp * 0.03), uSnowCover * ledge * reach * smoothstep(0.0, 0.12, fy / max(fu, 1e-4) + 0.1) * 0.85);
    }
    if (front > 0.995) return fc;

    // behind the face: the gallery. Coordinates: x across the bay, y above the floor, z in from the face.
    float su = d.x / d.z, sv = d.y / d.z;
    float Gd = slot > 0.5 ? 14.0 : G;
    float zHit = Gd, kind = 0.0;                    // 0 the shelves, 1 the floor, 2 the ceiling, 3 the pier's side, 4 the arch's underside
    float cz = H - SL;
    if (sv < -1e-4) { float zf = yl / -sv; if (zf < zHit) { zHit = zf; kind = 1.0; } }
    if (sv > 1e-4) { float zc = (cz - yl) / sv; if (zc < zHit) { zHit = zc; kind = 2.0; } }
    vec3 Nq = vec3(0.0, 0.0, -1.0);
    if (abs(su) > 1e-4) {
        float zs = (sign(su) * gR - ub) / su;
        if (zs > 0.0 && zs < min(slot > 0.5 ? Gd : PD, zHit) && (slot > 0.5 || yl + sv * zs < gYs)) { zHit = zs; kind = 3.0; Nq = vec3(-sign(su), 0.0, 0.0); }
    }
    {
        vec2 e = vec2(ub, yl - gYs), s = vec2(su, sv);
        float qa = dot(s, s), qb = dot(e, s), qc = dot(e, e) - gR * gR, disc = qb * qb - qa * qc;
        if (disc > 0.0 && qa > 1e-6) {
            float zc = (-qb + sqrt(disc)) / qa;
            vec2 h = e + s * zc;
            if (slot < 0.5 && zc > 0.0 && zc < min(PD, zHit) && h.y >= 0.0) { zHit = zc; kind = 4.0; Nq = vec3(-h / gR, 0.0); }
        }
    }
    vec3 q = vec3(ub + su * zHit, yl + sv * zHit, zHit);                   // may lie in a neighbouring bay
    float jb = floor(q.x / gB + 0.5);
    vec3 ql = vec3(q.x - jb * gB, q.y, q.z);
    vec3 idq = vec3(bay + jb, fl, k);
    float fzu = fu, fzy = fy;

    vec3 alb; float gloss = 0.0;
    if (kind < 0.5) {
        alb = shelves(ql.x + 0.5 * gB, ql.y, fzu, fzy, idq, gloss);
        // one bay in each wall has no shelves but a doorway into the next hexagon, and its lamp far inside
        if (slot > 0.5) {
            alb = stone(ql.xy + 9.0, px) * 0.7; gloss = 0.0;
            float door = band(abs(ql.x), -1.0, 0.6, fzu) * band(ql.y, -1.0, 2.3, fzy);
            float frame = band(abs(ql.x), -1.0, 0.8, fzu) * band(ql.y, -1.0, 2.5, fzy);
            alb = mix(alb, stone(ql.xy * 2.0, px) * 1.1, frame);
            alb = mix(alb, vec3(0.004), door);
            float far = lampOf(idq + 40.0);
            vec2 dl = vec2(ql.x, ql.y - 1.9) / max(vec2(0.07), vec2(fzu, fzy) * 1.2);
            em += W_GOLD * gLamp * far * 0.6 * door * exp(-dot(dl, dl)) * min(1.0, 0.07 / max(fzu, 0.07));
        }
    } else if (kind < 1.5) {
        Nq = vec3(0.0, 1.0, 0.0);
        vec2 fq = vec2(q.x + bay * gB, q.z) / vec2(0.8, 0.55);
        float jo = max(1.0 - pulse(fq.x + 0.5 * floor(fq.y), 0.96, fzu / 0.8), 1.0 - pulse(fq.y, 0.95, fzu / 0.55));
        alb = stone(vec2(q.x + bay * gB, q.z * 3.0 + fl * 5.0), px) * (1.0 - 0.4 * jo) * 0.9;
        gloss = 0.25 + 0.6 * uWet * smoothstep(1.6, 0.2, q.z);
    } else if (kind < 2.5) {
        Nq = vec3(0.0, -1.0, 0.0);
        alb = stone(vec2(q.x + bay * gB, q.z * 2.0 + fl * 9.0), px) * 0.8;
        alb *= 1.0 - 0.35 * (1.0 - pulse(q.z / 1.1, 0.8, fzy / 1.1));
    } else {
        alb = stone(vec2(q.z * 2.0 + bay + q.x, q.y + fl * H), px);
    }

    // the lamps of this bay and its neighbours
    vec3 lampLight = vec3(0.0);
    float spec = 0.0;
    for (int j = -1; j <= 1; j++) {
        if (uTier < 0.5 && j != 0) continue;
        float fj = float(j);
        float I = lampOf(idq + vec3(fj, 0.0, 0.0)) * (slot > 0.5 && j == 0 ? 0.0 : 1.0);
        vec3 L = vec3(fj * gB, LY, LN) - ql;
        float d2 = dot(L, L), nl = max(dot(Nq, L) * inversesqrt(d2), 0.0);
        lampLight += lampTint(idq + vec3(fj, 0.0, 0.0)) * I * (nl + 0.08) / (d2 + 0.5) * (j == 0 ? 1.0 : 0.6);
        if (j == 0 && gloss > 0.0) {
            vec3 V = normalize(vec3(-d.x, -d.y, -d.z)), Hh = normalize(V + L * inversesqrt(d2));
            spec += I * pow(max(dot(Nq, Hh), 0.0), mix(24.0, 90.0, uWet)) / (d2 * 0.25 + 0.6);
        }
    }
    // daylight: what the sky sends in through the arch, less with depth; the sun, when it finds the way
    float into = exp(-q.z * 0.6);
    vec3 dayIn = shadeLight(Nf, p.y) * (0.03 + 0.2 * into * into) * (kind > 1.5 && kind < 2.5 ? 0.5 : 1.0);
    if (Kl.z < -0.03 && uTier > 0.5) {
        float lam = q.z / -Kl.z;
        float yf = q.y + Kl.y * lam, uf = ql.x + Kl.x * lam;
        uf -= gB * floor(uf / gB + 0.5);
        vec2 g2; float dS = archD(vec2(uf, yf), g2);
        float soft = 0.025 + 0.012 * lam;
        float dutyS = min(0.375 * (1.0 + abs(Kl.x) / max(-Kl.z, 0.05)), 1.0);
        float gaps = 1.0 - pulse(uf / 0.32 + 0.5 * dutyS, dutyS, soft / 0.32);
        float past = clamp(1.0 - PD * abs(Kl.x) / (-Kl.z * 2.0 * gR), 0.0, 1.0);
        float through = past * smoothstep(3.0 * soft, -3.0 * soft, dS) * (band(yf, RAIL, 9.0, 2.0 * soft) + band(yf, 0.13, RAIL - 0.13, 2.0 * soft) * gaps);
        if (through > 0.01) dayIn += uKeyColor * max(dot(Nq, Kl), 0.0) * through * litShaft(p + Nf * 0.05 + vec3(0.0, yf - yl, 0.0), gKey);
    }
    vec3 ic = alb * (lampLight * gLamp * 2.2 + dayIn + uAmbient * 0.02);
    ic += W_GOLD * gLamp * spec * gloss * 0.5;
    if (kind > 0.5 && kind < 1.5 && uWet > 0.01) {                       // rain blows in: the floor's edge holds the sky
        float F = 0.04 + 0.96 * pow(1.0 - abs(d.y), 5.0);
        ic = mix(ic, (uSkyZenith + uSkyHorizon) * 0.5 * vis, F * uWet * smoothstep(2.4, 0.2, q.z));
    }

    // the lamp itself, seen: a sphere of gold, and its halo in the air
    {
        float jl = floor((ub + su * LN) / gB + 0.5);
        vec3 c = vec3(jl * gB, LY, LN), o = vec3(ub, yl, 0.0) - c;
        vec3 dn = normalize(d);
        float b = dot(o, dn), c2 = dot(o, o) - b * b;                    // squared distance from the ray to the lamp
        float I = lampOf(vec3(bay + jl, fl, k)) * (1.0 - slot);
        vec3 tint = lampTint(vec3(bay + jl, fl, k));
        float seen = step(-b * dn.z, zHit + 0.2);                         // not behind what the ray already hit
        float r = max(LR, 0.8 * px);
        float disc = smoothstep(r * r, r * r * 0.35, c2) * (LR * LR) / (r * r);
        float halo = exp(-c2 / (0.12 + 0.9 * uFog + 0.3 * uRain + 4.0 * px * px)) * (0.1 + 0.25 * uFog) * LR * LR / (LR * LR + 1.5 * px * px);
        vec3 lampC = tint * I * gLamp * (5.0 * pow(disc, 0.85) + halo) + vec3(0.25, 0.24, 0.22) * (skyLight(Nf) * vis) * disc * (1.0 - uNight);
        ic = mix(ic, vec3(0.0), disc * seen * 0.85);
        em += lampC * seen;
    }
    em *= 1.0 - front;
    return mix(ic, fc, front);
}

// A corner tower: a drum of stone with a stair inside; its slit windows climb round it. th: the angle
// round the drum, y: the height.
vec3 tower(float kc, vec3 p, vec3 N, float t, float cone, out vec3 em) {
    float px = t * cone;
    float th = atan(N.z, N.x), arcx = th * TR;
    float vis = skyVis(p.y);
    float lit = litShaft(p + N * 0.05, gKey);
    vec3 light = uKeyColor * max(dot(N, gKey), 0.0) * lit + shadeLight(N, p.y) + uAmbient * 0.03 + W_GOLD * gLamp * 0.014;
    vec3 c = stone(vec2(arcx + kc * 11.0, p.y), px) * 1.05 * gTint * light;
    float yl = p.y - H * floor(p.y / H);
    float topT = step((UP + 1.0) * H, p.y);
    c *= 1.0 + (1.0 - topT) * (0.22 * band(yl, H - 0.12, H, px) - 0.4 * band(yl, H - SL, H - SL + 0.12, px));
    c *= 1.0 - 0.16 * (1.0 - pulse(p.y / 0.6, 0.94, px / 0.6)) * smoothstep(0.12, 0.03, px);
    c *= 1.0 + 0.25 * band(p.y, gRim + 1.5, gRim + 1.7, px) - 0.3 * band(p.y, gRim + 1.42, gRim + 1.5, px);
    // the stair: one window that winds round the drum, a floor to a turn; posts along it, steps behind
    float hy = p.y - 3.0 * H * th / 6.2832;
    float hl = hy - H * floor(hy / H);
    float rib = band(hl, 1.45, 2.35, px) * (1.0 - topT) * step(p.y, (UP + 1.0) * H - 0.3);
    float post = 1.0 - pulse(th / 0.1309, 0.72, px / (0.1309 * TR));
    float turn = floor(hy / H), seg = floor(th / 1.0471976 + 0.5);
    float I = lampOf(vec3(seg + 50.0, turn, kc + 20.0));
    float step2 = pulse(th / 0.0873, 0.5, px / (0.0873 * TR));                       // the treads, seen through
    vec3 inside = vec3(0.008) + W_GOLD * gLamp * I * (0.1 + 0.16 * step2 * smoothstep(2.2, 1.45, hl));
    c = mix(c, mix(inside, c * 0.6, post), rib);
    em = vec3(0.0);
    c = mix(c * (1.0 - 0.35 * uWet), vec3(0.62, 0.66, 0.72) * (uAmbient * 1.6 + uKeyColor * 0.25), uSnowCover * band(p.y, gRim + 1.56, gRim + 1.8, px) * 0.85);
    return c;
}

// The bridge: one span across the well, two floors below us, from the shaft in the wall beside us to
// the shaft in the far wall: a single shallow arch of stone without a railing, flat on top, thin at
// the crown and deep where it springs from the walls. In its own frame: x along, y up, z across.
const float BW = 1.15, BY = -2.0 * H, BD = 0.4, RISE = 1.7;
float gBL; vec2 gB0, gBd;
// the bridge's lamps: on thin posts, every 9 m, on alternate edges
vec3 bridgeLamp(float i) { return vec3(4.5 + 9.0 * i, BY + 1.7, (mod(i, 2.0) < 0.5 ? 1.0 : -1.0) * (BW - 0.1)); }
float bridgeLampOf(float i) { float h = hash11(i * 7.3 + 2.0); return (0.75 + 0.35 * h) * (1.0 + 0.055 * sin(uTime * floor(120.0 + 240.0 * h) * 0.0017453293 + i * 2.4)); }

vec4 world(vec2 uv) {
    float kA = smoothstep(0.6, 1.5, uAspect);
    float yaw = mix(0.46, 0.42, kA);
    gCy = cos(yaw); gSy = sin(yaw);
    gS = 2.0 * A / 1.7320508; gB = gS / NB; gRim = (UP + 1.0) * H + 0.9;
    gR = 0.5 * (gB - PW); gYs = H - SL - 0.22 - gR;
    gC = vec2(0.0, A);
    gB0 = gC + A * vec2(0.8660254, -0.5); gBd = vec2(0.0, 2.0 * A) - gB0; gBL = length(gBd); gBd /= gBL;
    gKey = toWorld(uKeyDir);
    gDay = smoothstep(-1.0, 7.0, uSunElev);
    gTint = mix(vec3(1.0), vec3(1.42, 1.32, 1.16), gDay);                 // by day the eye opens to the stone's own colour
    gFogTop = gRim - 5.5;
    gLamp = mix(0.3, 1.0, smoothstep(8.0, -3.0, uSunElev));   // the lamps are still burning when the Sun comes up
    vec3 ro = vec3(0.5 * gS - 6.0, EYE, -0.5);
    vec3 rd = toWorld(camRay(uv));
    float cone = 2.0 * uFov / uResolution.y;

    float k; float t = hexHit(ro.xz, rd.xz, k);
    vec3 p = ro + rd * t;
    float hl = max(length(rd.xz), 1e-3);
    float wallCov = clamp((gRim - p.y) / (t * cone / hl) + 0.5, 0.0, 1.0);

    // the towers
    float tT = 1e9, kT = 0.0, covT = 0.0; vec2 cT = vec2(0.0);
    for (int i = 0; i < 6; i++) {
        float a = (float(i) + 0.5) * 1.0471976;
        vec2 c = gC + gS * vec2(sin(a), -cos(a));
        vec2 o = ro.xz - c;
        float qa = dot(rd.xz, rd.xz), qb = dot(o, rd.xz), tm = -qb / qa;
        if (tm < 0.0) continue;
        float dist = sqrt(max(dot(o, o) - qb * qb / qa, 0.0));
        float pxc = tm * cone;
        float cv = clamp(0.5 - (dist - TR) / pxc, 0.0, 1.0);
        if (cv <= 0.0) continue;
        float tt = tm - sqrt(max(TR * TR - dist * dist, 0.0) / qa);
        float yT = ro.y + rd.y * tt;
        cv *= clamp((gRim + 1.7 - yT) / (tt * cone / hl) + 0.5, 0.0, 1.0);
        if (cv > 0.0 && tt < tT) { tT = tt; kT = float(i); covT = cv; cT = c; }
    }

    // the air of the well between us and what we see
    float tEnd = min(t, tT);
    float tIn = max(-ro.z / max(rd.z, 1e-4), 0.0);
    float deepEnd = ro.y + rd.y * min(tEnd, 170.0);
    float deep = smoothstep(-1.0, -26.0, deepEnd);
    // the mist of the depths: at night a dark gold from the lamps, by day the colour of the hour, and thicker
    gMd = mix(0.0005 + 0.0012 * uNight + 0.0016 * smoothstep(8.0, -2.0, uSunElev), 0.003, gDay) + 0.002 * uFog + 0.002 * uRain + 0.002 * uSnow;
    gMf = mix(0.075, 0.11, gDay);
    float mist = air(ro, rd, min(tEnd, 400.0));
    vec3 fogC = fogColor(toView(rd));
    vec3 mistN = mix(fogC * mix(0.4, 0.95, uFog), fogC * mix(0.04, 0.55, uFog) + uAmbient * 0.01, deep);
    vec3 mistD = mix((uSkyHorizon + uSkyZenith) * 0.11, fogC * 0.9, uFog) * (1.0 - 0.4 * deep);
    vec3 mistC = mix(mistN, mistD, gDay) + W_GOLD * gLamp * (0.004 + 0.035 * deep);
    // the shaft: the air of the well that stands in the key's light, seen against the air that does not
    float litL = litLength(ro, rd, tIn, min(tEnd, 300.0));
    float toward = max(dot(rd, gKey), 0.0);
    vec3 dust = uKeyColor * litL * (0.0005 * gDay * (1.0 - uCloud) * (1.0 - 0.6 * uFog) + 0.00045 * uNight + 0.0005 * uFog * (1.0 - gDay)) * (0.35 + 2.2 * pow(toward, 5.0));

    vec3 col = vec3(0.0); float alpha = 0.0;
    float hz = farAir(tEnd);
    if (wallCov > 0.0) {
        vec3 em;
        col = facade(k, p, rd, t, cone, em);
        col = mix(col, fogC, farAir(t));
        float mw = air(ro, rd, min(t, 400.0));
        col = mix(col, mistC, mw);
        col += em * (1.0 - 0.75 * mw);
        alpha = wallCov;
    }
    if (covT > 0.0 && tT < t + 2.0) {
        vec3 pT = ro + rd * tT, em;
        vec3 N = vec3((pT.xz - cT) / TR, 0.0).xzy;
        vec3 tc = tower(kT, pT, normalize(N), tT, cone, em);
        tc = mix(tc, fogC, hz);
        tc = mix(tc, mistC, mist);
        tc += em * (1.0 - 0.75 * mist);
        col = mix(col, tc, covT);
        alpha = mix(alpha, 1.0, covT);
    }
    // the bridge and its lamps
    {
        vec3 o = vec3(dot(ro.xz - gB0, gBd), ro.y, dot(ro.xz - gB0, vec2(-gBd.y, gBd.x)));
        vec3 d = vec3(dot(rd.xz, gBd), rd.y, dot(rd.xz, vec2(-gBd.y, gBd.x)));
        float tLim = tEnd;
        for (int part = 0; part < 2; part++) {                               // 0 the flank we see, 1 the deck
            float tB, cov; vec3 N;
            if (part == 0) {
                float sg = o.z > 0.0 ? 1.0 : -1.0;
                if (d.z * sg > -1e-4) continue;
                tB = (sg * BW - o.z) / d.z; N = vec3(0.0, 0.0, sg);
                vec3 q0 = o + d * tB; float pv = tB * cone / max(abs(d.z), 0.25);
                float xr = 2.0 * q0.x / gBL - 1.0, yI = BY - BD - RISE * xr * xr;
                cov = clamp((q0.y - yI) / pv + 0.5, 0.0, 1.0) * clamp((BY - q0.y) / pv + 0.5, 0.0, 1.0) * step(abs(xr), 1.0);
            } else {
                if (d.y > -1e-4) continue;
                tB = (BY - o.y) / d.y; N = vec3(0.0, 1.0, 0.0);
                vec3 q0 = o + d * tB; float pv = tB * cone / max(-d.y, 0.15);
                cov = clamp((BW - abs(q0.z)) / pv + 0.5, 0.0, 1.0) * step(0.0, q0.x) * step(q0.x, gBL);
            }
            if (cov <= 0.0 || tB < 0.0 || tB > tEnd) continue;
            if (cov > 0.5) tLim = min(tLim, tB);
            vec3 q = o + d * tB;
            float px = tB * cone;
            float li = clamp(floor(q.x / 9.0), 0.0, floor(gBL / 9.0) - 1.0);
            vec3 Ll = bridgeLamp(li) - q; float d2 = dot(Ll, Ll);
            vec3 Nw = vec3(gBd.x * N.x - gBd.y * N.z, N.y, gBd.y * N.x + gBd.x * N.z);
            vec3 pw = ro + rd * tB;
            vec3 light = uKeyColor * max(dot(Nw, gKey), 0.0) * litShaft(pw + Nw * 0.05, gKey) + shadeLight(Nw, pw.y) + uAmbient * 0.03
                + W_GOLD * gLamp * bridgeLampOf(li) * 2.6 * (max(dot(N, Ll) * inversesqrt(d2), 0.0) + 0.06) / (d2 + 0.6) * float(part);
            vec3 bc = stone(part == 1 ? q.xz * 1.5 : vec2(q.x, q.y) + 3.0, px) * gTint;
            bc = mix(vec3(luma(bc)), bc, 0.45);                                  // one stone, quarried once
            if (part == 1) {
                // from above: flagstones, worn pale along the middle where everyone has walked
                bc *= 1.05 + 0.25 * exp(-q.z * q.z * 3.0);
                bc *= 1.0 - 0.3 * (1.0 - pulse(q.x / 0.9, 0.95, px / 0.9)) * smoothstep(0.2, 0.05, px);
                bc = mix(bc * (1.0 - 0.3 * uWet), vec3(0.5, 0.54, 0.6) * 1.9, uSnowCover * (0.6 + 0.25 * vnoise(q.xz * 0.7)) * (1.0 - 0.35 * exp(-q.z * q.z * 6.0)));
            } else {
                // the flank: the ring of the arch's stones, courses above it, a string course under the deck
                float xr = 2.0 * q.x / gBL - 1.0, yI = BY - BD - RISE * xr * xr;
                float ring = band(q.y, yI, yI + 0.55, px);
                bc *= 1.0 + 0.14 * ring - 0.22 * band(q.y, yI + 0.55, yI + 0.62, px) * smoothstep(0.1, 0.03, px);
                bc *= 1.0 - 0.25 * ring * (1.0 - pulse(q.x / 0.62, 0.92, px / 0.62)) * smoothstep(0.12, 0.03, px);
                bc *= 1.0 - 0.14 * (1.0 - ring) * (1.0 - pulse(q.y / 0.6, 0.94, px / 0.6)) * smoothstep(0.12, 0.03, px);
                bc *= 1.0 + 0.3 * band(q.y, BY - 0.14, BY, px) - 0.2 * band(q.y, BY - 0.2, BY - 0.14, px);
                bc *= 1.0 - 0.3 * uWet;
            }
            vec3 tc = bc * light;
            if (part == 1 && uWet > 0.01) {
                // rain: the deck is a dark mirror; the sky lies in it, and each lamp as a long streak towards us
                vec3 rr = vec3(d.x, -d.y, d.z);
                vec2 hv = normalize(d.xz + 1e-5);
                float F = 0.04 + 0.96 * pow(1.0 - abs(d.y), 5.0);
                float g = 0.0;
                for (int j = 0; j < 2; j++) {
                    float lj = clamp(floor(q.x / 9.0 - 0.5) + float(j), 0.0, floor(gBL / 9.0) - 1.0);
                    vec3 qc = bridgeLamp(lj) - q;
                    vec3 e = qc - rr * max(dot(qc, rr), 0.0);
                    float side = e.x * -hv.y + e.z * hv.x;
                    g += bridgeLampOf(lj) * exp(-side * side / 0.02 - max(dot(e, e) - side * side, 0.0) / 1.2);
                }
                float ripple = 0.75 + 0.5 * vnoise(q.xz * 9.0);
                tc = mix(tc, (uSkyZenith + uSkyHorizon) * 0.5 * skyVis(pw.y), F * uWet * 0.9) + W_GOLD * gLamp * uWet * (0.25 + 3.0 * F) * g * ripple;
            }
            tc = mix(tc, fogC, farAir(tB));
            tc = mix(tc, mistC, air(ro, rd, tB));
            col = mix(col, tc, cov);
            alpha = mix(alpha, 1.0, cov);
        }
        // its lamps: the two nearest the ray
        float tyl = abs(d.y) > 1e-4 ? (BY + 1.7 - o.y) / d.y : 0.0;
        float sN = (o.x + d.x * tyl) / 9.0 - 0.5;
        for (int j = 0; j < 2; j++) {
            float li = clamp(floor(sN) + float(j), 0.0, floor(gBL / 9.0) - 1.0);
            vec3 c = bridgeLamp(li), oc = o - c;
            float b = dot(oc, d), c2 = dot(oc, oc) - b * b, tl = -b;
            if (tl < 0.0 || tl > tLim + 0.3) continue;
            float px = tl * cone, r = max(0.13, 0.8 * px);
            float I = bridgeLampOf(li) * gLamp;
            float disc = smoothstep(r * r, r * r * 0.35, c2) * (0.13 * 0.13) / (r * r);
            float halo = exp(-c2 / (0.1 + 0.9 * uFog + 0.3 * uRain + 4.0 * px * px)) * (0.1 + 0.25 * uFog) * 0.017 / (0.017 + 1.5 * px * px);
            float ml = air(ro, rd, tl);
            // the post it stands on: a thin dark line
            vec3 pp = o + d * tl;
            float post = band(pp.y, BY, c.y - 0.12, px) * smoothstep(0.035 + px, 0.035, sqrt(max(c2 - (pp.y - c.y) * (pp.y - c.y), 0.0))) * min(1.0, 0.07 / max(px, 0.035));
            col = mix(col, mistC * 0.4, post * (1.0 - ml)); alpha = mix(alpha, 1.0, post);
            vec3 g = W_GOLD * I * (5.0 * pow(disc, 0.85) + halo) * (1.0 - 0.75 * ml);
            col += g; alpha = clamp(alpha + luma(g) * 2.0, 0.0, 1.0);
        }
    }
    col += dust;
    float dA = clamp(luma(dust) * 2.5, 0.0, 0.6);
    alpha = alpha + (1.0 - alpha) * dA;

    // the well has no floor: at the foot of the frame the depths take the light back, lamps and all
    // (and whatever sits along the bottom of a screen has a quiet edge to sit on)
    float foot = smoothstep(0.0, 0.13, uv.y);
    col *= mix(mix(0.62, 0.05, uNight), 1.0, foot * sqrt(foot));

    return finish(col, alpha, uv);
}
