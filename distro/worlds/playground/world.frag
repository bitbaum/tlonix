// The playground. A square in a town that was left in one afternoon: a swing, a climbing rocket made of
// pipes, birches that came up through the asphalt, and far behind them a Ferris wheel. Nobody lights a
// lamp here, and the wood has come in from every side. The frames are true lines in space, set down by perspective, and the same lines throw the
// shadows; everything else is a flat plane at its own distance.
#include <noise>
#include <sdf>
#include <light>
#include <post>
#include <land>

const float EYE = 1.55, AIR = 0.0021, ZW = 64.0;
const vec3 RUST = vec3(0.2, 0.082, 0.035), SNOW = vec3(0.8, 0.83, 0.88);

float cov(float d, float px) { return clamp(0.5 - d / px, 0.0, 1.0); }
float wide() { return smoothstep(0.75, 1.3, uAspect); }
// a tall frame stands the swing before the rocket and the wheel over both
vec3 swingAt() { return mix(vec3(-0.75, 0.0, 9.6), vec3(-3.5, 0.0, 10.2), wide()); }
vec3 rocketAt() { return mix(vec3(2.1, 0.0, 15.5), vec3(4.3, 0.0, 12.6), wide()); }
float wheelX() { return mix(-4.6, 0.9, wide()); }

// No lamp for thirty kilometres: what lights the night here is the sky itself, and the eye opens to it.
vec3 shade(vec3 alb, vec3 n, float sh, float ao) { return alb * (skyLight(n) * (1.1 + 3.4 * uNight) * ao + uKeyColor * max(dot(n, uKeyDir), 0.0) * sh); }

// ---- lines in space --------------------------------------------------------------------------------------
// onto 0: as the eye sees them, on the plane one metre away. onto 1: the shadow they lay on the ground.
vec3 lay(vec3 p, float onto) {
    if (onto < 0.5) return vec3(p.x / p.z, (p.y - EYE) / p.z, 1.0 / p.z);
    return vec3(p.xz - uKeyDir.xz / max(uKeyDir.y, 0.16) * p.y, 1.0);
}
// The best line so far: x coverage, y where across it (-1..1), z which paint, w a place along it for the rust.
void bar(vec2 q, vec3 a, vec3 b, float r, float paint, float onto, float px, inout vec4 best) {
    vec3 A = lay(a, onto), B = lay(b, onto); vec2 pa = q - A.xy, ba = B.xy - A.xy;
    float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0), R = r * mix(A.z, B.z, t);
    float d = length(pa - ba * t), k = cov(d - R, px) * min(1.0, 2.4 * R / px);
    if (k > best.x) best = vec4(k, clamp((pa.x * ba.y - pa.y * ba.x) / max(length(ba) * R, 1e-9), -1.0, 1.0), paint, t * length(b - a) + dot(a, vec3(3.1, 1.7, 5.3)));
}
// a level ring, seen as the ellipse it is
void ring(vec2 q, vec3 c, float R, float r, float paint, float onto, float px, inout vec4 best) {
    vec3 C = lay(c, onto); vec2 ab = onto < 0.5 ? vec2(R * C.z, max(abs(C.y) * R * C.z, 0.6 * r * C.z)) : vec2(R), e = (q - C.xy) / ab;
    float l = length(e), d = abs(l - 1.0) * l / max(length(e / ab), 1e-6), k = cov(d - r * C.z, px) * min(1.0, 2.4 * r * C.z / px);
    k *= step(abs(q.x - C.x), ab.x + r * C.z);
    if (k > best.x) best = vec4(k, clamp((q.y - C.y) / (r * C.z), -1.0, 1.0) * 0.5, paint, atan(e.y, e.x) * R + c.y * 7.0);
}
bool near(vec2 q, vec3 lo, vec3 hi, float onto) {
    if (onto > 0.5) { vec3 a = lay(lo, 1.0), b = lay(vec3(hi.x, 0.0, hi.z), 1.0), c = lay(vec3(lo.x, hi.y, lo.z), 1.0), d = lay(hi, 1.0);
        vec2 mn = min(min(a.xy, b.xy), min(c.xy, d.xy)), mx = max(max(a.xy, b.xy), max(c.xy, d.xy)); return all(greaterThan(q, mn - 0.3)) && all(lessThan(q, mx + 0.3)); }
    vec3 a = lay(lo, 0.0), b = lay(vec3(hi.xy, lo.z), 0.0); return all(greaterThan(q, a.xy - 0.02)) && all(lessThan(q, b.xy + 0.02));
}

// Two seats under one beam. One still hangs level and leans with the wind; of the other one chain is left.
// Every pipe has a number, so the graphics card learns to draw a pipe once, not eighty times.
void swingPipe(int i, vec3 o, out vec3 a, out vec3 b, out float r, out float paint) {
    vec3 L = o + vec3(-1.75, 2.45, 0.12), R = o + vec3(1.75, 2.45, -0.12); r = 0.036; paint = 1.0;
    if (i < 6) {
        float s = i < 3 ? -1.0 : 1.0; vec3 top = i < 3 ? L : R; int k = i < 3 ? i : i - 3;
        a = k < 2 ? top : top + vec3(s * 0.13, -1.45, 0.5); b = k < 2 ? vec3(top.x + s * 0.22, 0.0, top.z + (k == 0 ? 0.85 : -0.85)) : top + vec3(s * 0.13, -1.45, -0.5);
        if (k == 2) r = 0.024;
        return;
    }
    if (i == 6) { a = L - vec3(0.1, 0.0, 0.0); b = R + vec3(0.1, 0.0, 0.0); r = 0.042; return; }
    float lean = 0.05 * sin(uTime * 6.2831853 / 24.0) * (0.35 + length(uWind)) + 0.1 * uWind.x;
    vec3 hang = 1.9 * vec3(sin(lean) * 0.4, -cos(lean), sin(lean) + 0.03), broken = vec3(0.02, -1.85, 0.0);
    bool seat = i == 9 || i == 11; r = seat ? 0.03 : 0.014; paint = seat ? 4.0 : 3.0;
    a = mix(L, R, i == 7 || i == 9 ? 0.2 : i == 8 ? 0.36 : i == 12 ? 0.82 : 0.66);
    if (i < 9) b = a + hang;
    else if (i == 9) { b = mix(L, R, 0.36) + hang + vec3(0.05, 0.0, 0.0); a += hang - vec3(0.05, 0.0, 0.0); }
    else if (i == 10) b = a + broken;                                                                          // the seat hangs by this one
    else if (i == 11) { a += broken; b = a + vec3(0.15, -0.45, 0.05); }
    else b = a - vec3(0.0, 0.62, 0.0);
}
// The rocket: eight ribs bent to a point, rings to climb by, four fins to stand on.
// how high each ring stands (x) and how wide it is (y)
vec2 hull(int j) { return j < 1 ? vec2(0.55, 0.62) : j < 2 ? vec2(1.2, 0.82) : j < 3 ? vec2(2.2, 0.86) : j < 4 ? vec2(3.1, 0.72) : j < 5 ? vec2(3.9, 0.44) : vec2(4.75, 0.03); }
void rocketPipe(int i, vec3 o, out vec3 a, out vec3 b, out float r, out float paint) {
    r = 0.024; paint = 2.0;
    if (i == 52) { a = o + vec3(0.0, 4.7, 0.0); b = o + vec3(0.02, 5.25, 0.0); return; }
    bool rib = i < 40; int n = rib ? i / 5 : (i - 40) / 3 * 2, k = rib ? i - n * 5 : i - 40 - n / 2 * 3;
    float w = (float(n) + 0.3) * 0.7853982; vec2 h0, h1;
    if (rib) { h0 = hull(k); h1 = hull(k + 1); paint = k > 2 ? 2.0 : 5.0; }
    else { h0 = k == 0 ? vec2(1.75, 0.84) : vec2(0.35, 1.4); h1 = k == 0 ? vec2(0.35, 1.4) : k == 1 ? vec2(0.0, 1.4) : vec2(0.55, 0.62); }
    a = o + vec3(cos(w) * h0.y, h0.x, sin(w) * h0.y); b = o + vec3(cos(w) * h1.y, h1.x, sin(w) * h1.y);
}
vec4 frame(int which, vec2 q, float onto, float px) {
    vec4 best = vec4(0.0); vec3 o = which == 0 ? swingAt() : rocketAt(), box = which == 0 ? vec3(2.3, 2.7, 1.0) : vec3(1.6, 5.4, 1.1);
    if (!near(q, o - vec3(box.x, 0.0, box.z), o + box, onto)) return best;
    for (int i = 0; i < 53; i++) {
        if (which == 0 && i > 12) break;
        vec3 a, b; float r, paint;
        if (which == 0) swingPipe(i, o, a, b, r, paint); else rocketPipe(i, o, a, b, r, paint);
        bar(q, a, b, r, paint, onto, px, best);
    }
    if (which == 1) for (int j = 0; j < 6; j++) { vec2 h = j < 5 ? hull(j) : vec2(1.7, 0.85); ring(q, o + vec3(0.0, h.x, 0.0), h.y, 0.024, j > 2 && j < 5 ? 2.0 : 5.0, onto, px, best); }
    return best;
}
vec3 painted(vec4 b) {
    vec3 c = b.z < 1.5 ? vec3(0.13, 0.29, 0.33) : b.z < 2.5 ? vec3(0.5, 0.1, 0.055) : b.z < 3.5 ? vec3(0.1, 0.085, 0.075) : b.z < 4.5 ? vec3(0.27, 0.19, 0.115) : vec3(0.52, 0.52, 0.46);
    float gone = smoothstep(0.42, 0.62, fbm(vec2(b.w * 2.6, b.y * 0.8 + b.z * 9.0), 4) + 0.06);
    return mix(c, RUST * (0.7 + 0.8 * vnoise(vec2(b.w * 23.0, b.y * 2.0))), b.z > 2.5 && b.z < 4.5 ? 0.2 : gone);
}
vec4 metal(vec4 b, vec3 rd, float z) {
    if (b.x <= 0.0) return vec4(0.0);
    vec3 n = normalize(vec3(b.y * 0.8, 0.35 + 0.3 * abs(b.y), -sqrt(max(1.0 - b.y * b.y, 0.05))));
    vec3 alb = mix(painted(b), SNOW, uSnowCover * 0.55 * smoothstep(0.1, 0.8, b.y * sign(b.z - 0.5)));
    vec3 c = shade(alb, n, 1.0, 0.9) + uKeyColor * specular(n, -rd, uKeyDir, 0.5 - 0.1 * uWet) * 0.2;
    return vec4(aerial(c * (1.0 - 0.55 * uNight), rd, z, AIR), b.x);                                           // by night they stand against the light
}

// ---- the wheel ---------------------------------------------------------------------------------------------
// Twenty-six metres high; it was to open five days later. Two rims, their spokes, and the yellow cabins.
vec4 wheel(vec3 rd, float px1) {
    vec2 p = rd.xy / rd.z * ZW + vec2(-wheelX(), EYE); float px = px1 * ZW; const float R = 11.0; vec2 q = p - vec2(0.0, 14.6);
    if (abs(q.x) > 13.6 || p.y > 28.0 || p.y < 0.0) return vec4(0.0);
    float r = length(q), a = atan(q.y, q.x), n = 20.0, step1 = 6.2831853 / n, id = floor(a / step1), f = (fract(a / step1) - 0.5) * step1;
    float steel = cov(abs(r - R) - 0.12, px); steel = max(steel, cov(abs(r - R + 1.5) - 0.08, px));
    steel = max(steel, cov(r - 0.9, px));
    // a spoke to each cabin, a second one for the far side of the wheel, and the braces between the rims
    float s1 = abs(r * sin(f)), s2 = abs(r * sin(f) - 0.32);
    steel = max(steel, cov(s1 - 0.07, px) * step(r, R) * min(1.0, 0.25 * px1 * 0.0 + 0.95));
    steel = max(steel, cov(s2 - 0.04, px) * step(r, R) * 0.65);
    float z1 = abs(fract(a / step1 * 2.0) - 0.5) * 2.0;
    steel = max(steel, cov(abs(r - mix(R - 1.5, R, z1)) - 0.06, px) * 0.8);
    // the legs
    for (int i = 0; i < 2; i++) {
        float s = i == 0 ? -1.0 : 1.0;
        steel = max(steel, cov(sdSegment(p, vec2(0.0, 14.6), vec2(s * 6.2, 0.0)) - 0.22, px));
        steel = max(steel, cov(sdSegment(p, vec2(0.0, 14.6), vec2(s * 4.4, 0.0)) - 0.12, px) * 0.8);
    }
    steel = max(steel, cov(max(abs(p.y - 4.2) - 0.12, abs(p.x) - 4.4), px));
    vec3 alb = mix(vec3(0.33, 0.33, 0.31), RUST * 1.5, smoothstep(0.42, 0.68, fbm(p * 0.7, 3)));
    vec3 n1 = normalize(vec3(0.15, 0.4, -1.0)); vec4 o = vec4(shade(alb, n1, 1.0, 0.9), steel);
    // each cabin hangs from the rim: a round tub under a small roof
    for (int k = -1; k <= 1; k++) {
        float i = id + float(k), at = (i + 0.5) * step1; vec2 c = q - R * vec2(cos(at), sin(at)); c.y += 0.15;
        if (hash11(i + 61.0) < 0.06) continue;                                                     // one is gone
        float tub = max(length(vec2(c.x, (c.y + 1.45) * 1.25)) - 0.98, c.y + 1.3), roof = max(abs(c.x) - 1.05 - c.y * 0.9 - 0.2, abs(c.y + 0.12) - 0.2);
        float posts = max(abs(abs(c.x) - 0.72) - 0.05, abs(c.y + 0.75) - 0.6), rail = sdBox(c + vec2(0.0, 1.32), vec2(1.0, 0.07));
        float ka = max(max(cov(tub, px), cov(roof, px)), max(cov(posts, px), cov(rail, px)));
        if (ka <= 0.0) continue;
        vec3 y = mix(vec3(0.8, 0.5, 0.035), vec3(0.62, 0.4, 0.07), hash11(i + 9.0));
        y = mix(y, RUST, 0.7 * smoothstep(0.5, 0.72, fbm(c * 1.6 + i * 5.0, 3)));
        y = mix(y, SNOW, uSnowCover * 0.9 * cov(-roof - 0.14, px) * step(-0.12, c.y));
        vec3 cn = normalize(vec3(c.x * 0.8, 0.2 - 0.3 * step(c.y, -1.3), -0.8));
        o = wOver(vec4(shade(y, cn, 1.0, 0.85), ka), o);
    }
    if (o.a <= 0.0) return vec4(0.0);
    return vec4(aerial(o.rgb * (1.0 - 0.75 * uNight), rd, ZW * (1.0 - 0.6 * uNight), AIR), o.a);
}

// ---- the flats ---------------------------------------------------------------------------------------------
// Nine storeys of concrete panels, and nobody behind any window. x0..x1 metres, z away.
vec4 flats(vec3 rd, float z, float x0, float x1, float high, float seed, float px1) {
    vec2 p = rd.xy / rd.z * z + vec2(0.0, EYE); float px = px1 * z, d = max(max(x0 - p.x, p.x - x1), p.y - high), a = cov(d, px);
    if (a <= 0.0 || p.y < 0.0) return vec4(0.0);
    vec2 g = vec2((p.x - x0) / 3.2, p.y / 2.9), id = floor(g), f = fract(g) - 0.5; f *= vec2(3.2, 2.9);
    float h = hash12(id + seed), bay = mod(id.x, 4.0);
    vec3 alb = vec3(0.33, 0.33, 0.3) * (0.86 + 0.2 * hash12(id * 1.7 + seed)) * (0.8 + 0.35 * fbm(p * vec2(0.4, 0.09) + seed, 4));
    alb *= 1.0 - 0.6 * smoothstep(0.42, 0.75, fbm(vec2(p.x * 1.4, p.y * 0.12) + seed, 4));                      // where the rain has run
    alb *= 1.0 - 0.3 * max(cov(1.45 - abs(f.y) - 0.05, px), cov(1.6 - abs(f.x) - 0.05, px));
    float win = cov(sdBox(f - vec2(0.0, 0.1), vec2(bay > 2.5 ? 1.2 : 0.85, 0.75)), px);
    vec3 pane = vec3(0.009) + skyColor(normalize(vec3(rd.x, abs(rd.y) + 0.12, -rd.z))) * (h > 0.8 ? 0.13 : 0.008) * (1.0 - 0.85 * uNight);
    float frame = max(cov(abs(f.x - 0.2) - 0.05, px), cov(abs(abs(f.y - 0.1) - 0.72) - 0.05, px)) * step(0.55, h);
    vec3 c = shade(alb, vec3(0.0, 0.0, -1.0), 1.0, 0.9);
    c = mix(c, mix(pane, shade(vec3(0.4 - 0.32 * uNight), vec3(0.0, 0.0, -1.0), 1.0, 0.6), frame), win);
    if (bay > 2.5) {                                                                                            // a balcony, with its shadow above it
        float rail = cov(sdBox(f + vec2(0.0, 0.85), vec2(1.45, 0.5)), px);
        c = mix(c, shade(vec3(0.33, 0.36, 0.36) * (0.7 + 0.5 * h), vec3(0.0, 0.0, -1.0), 1.0, 0.95), rail);
        c *= 1.0 - 0.35 * cov(sdBox(f - vec2(0.0, 1.2), vec2(1.45, 0.25)), px);
    }
    c = mix(c, shade(vec3(0.2), vec3(0.0, 0.0, -1.0), 1.0, 1.0), cov(abs(p.y - high + 0.25) - 0.25, px));
    return vec4(aerial(c, rd, z, AIR), a);
}

// ---- birches -----------------------------------------------------------------------------------------------
// Leaves: single dabs in two sizes, each in its own cell, as thick as the bough lets them hang.
vec2 leaves(vec2 q, float dens, float size, float px) {
    vec2 o = vec2(0.0);
    for (int k = 0; k < 2; k++) {
        vec2 g = (k == 0 ? vec2(0.83 * q.x - 0.56 * q.y, 0.56 * q.x + 0.83 * q.y) : vec2(0.45 * q.x + 0.89 * q.y, 0.45 * q.y - 0.89 * q.x)) / size + float(k) * 17.3, id = floor(g), h = hash22(id + float(k) * 31.0), r = (fract(g) - 0.24 - 0.52 * h) * size;
        float e = length(r * vec2(1.45, 0.85)) - size * (0.2 + 0.2 * h.x), a = cov(e, max(px, size * 0.05)) * step(hash12(id * 1.3 + 7.0), dens) * step(0.03, dens);
        if (a > o.x) o = vec2(a, h.y);
    }
    return mix(o, vec2(dens * 0.62, 0.5), smoothstep(0.35, 1.1, px / size));                                     // far off they are only a veil
}
vec4 birch(vec3 rd, float x, float z, float H, float seed, int boughs, float px1) {
    vec2 q = rd.xy / rd.z * z + vec2(-x, EYE); float px = px1 * z;
    if (abs(q.x) > H * 0.36 || q.y < 0.0 || q.y > H * 1.06) return vec4(0.0);
    float sway = 0.012 * H * (uWind.x * 1.4 + 0.25 * sin(uTime * 6.2831853 / 40.0 + seed)) * (q.y / H) * (q.y / H); q.x -= sway;
    float bend = 0.035 * H * sin(q.y / H * 2.6 + seed * 3.0), tw = max(0.0115 * H * (1.0 - 0.9 * q.y / H), 0.004), u = (q.x - bend + 0.035 * H * sin(seed * 3.0)) / tw;
    float trunk = cov((abs(u) - 1.0) * tw, px) * step(q.y, H), twig = 0.0, dens = 0.0;
    // a bough climbs close to the trunk, bends over, and lets its twigs hang
    for (int i = 0; i < 12; i++) {
        if (i >= boughs) break;
        vec3 h = hash31(seed * 7.0 + float(i) * 3.7); float t = clamp((float(i) + h.x) / float(boughs), 0.0, 1.0), y0 = H * (0.24 + 0.7 * t);
        float sd = (i % 2 == 0 ? 1.0 : -1.0) * (h.y < 0.22 ? -1.0 : 1.0), len = H * (0.3 - 0.22 * t) * (0.45 + 0.75 * h.z), up = 0.7 + 0.75 * h.x;
        vec2 a = vec2(0.035 * H * (sin(y0 / H * 2.6 + seed * 3.0) - sin(seed * 3.0)), y0), m = a + len * vec2(sd * 0.36, 0.5 * up), e = m + len * vec2(sd * 0.36, 0.2 * up - 0.12), f = e + len * vec2(sd * 0.16, -0.38);
        float r = 0.0026 * H * (1.0 - 0.7 * t);
        twig = max(twig, max(cov(sdTaper(q, a, m, r, r * 0.6), px), max(cov(sdTaper(q, m, e, r * 0.6, r * 0.35), px), cov(sdTaper(q, e, f, r * 0.35, r * 0.15), px) * 0.8)));
        vec2 v1 = sdSegmentT(q, m, e), v2 = sdSegmentT(q, e, f); float hang = 0.5 * step(q.y, m.y) + 1.0;       // more leaf below the bough than above it
        dens = max(dens, max(exp(-v1.x * v1.x / (0.035 * hang * len * len)) * (0.45 + 0.55 * v1.y), exp(-v2.x * v2.x / (0.05 * hang * len * len))));
    }
    float tip = clamp((1.03 - q.y / H) / 0.33, 0.0, 1.0), off = (q.x - bend + 0.035 * H * sin(seed * 3.0)) / (H * (0.004 + 0.06 * tip));       // the crown runs out to a point
    dens = max(dens, exp(-off * off) * smoothstep(1.0, 0.75, tip) * smoothstep(0.0, 0.25, tip));
    dens *= 0.35 + 1.0 * vnoise(vec2(q.x * 34.0 / H + seed * 5.0, q.y * 5.0 / H));                              // they hang in strands
    vec2 lf = leaves(q, clamp(dens * 1.2 - 0.16, 0.0, 0.85), clamp(0.0085 * H, 0.05, 0.13), px);
    lf.x *= 1.0 - 0.8 * uSnowCover;                                                                             // in snow the twigs are bare
    float a = max(trunk, max(twig, lf.x));
    if (a <= 0.0) return vec4(0.0);
    // white bark, dark where a branch was, black and split at the foot
    float mark = smoothstep(0.6, 0.72, vnoise(vec2(u * 0.7 + seed, q.y * 7.0))) * smoothstep(0.35, 0.65, vnoise(vec2(seed + 4.0, q.y * 1.7)));
    vec3 bark = mix(vec3(0.6, 0.58, 0.53), vec3(0.055, 0.05, 0.045), max(mark, smoothstep(0.13 * H, 0.0, q.y + 0.05 * H * vnoise(vec2(u, q.y * 4.0)))));
    vec3 tn = normalize(vec3(clamp(u, -1.0, 1.0) * 0.9, 0.1, -0.6)), c = shade(mix(vec3(0.07, 0.055, 0.045), bark, trunk), tn, 1.0, 0.85);
    vec3 green = mix(vec3(0.085, 0.115, 0.03), vec3(0.27, 0.2, 0.045), smoothstep(0.35, 1.0, lf.y + 0.35 * (hash11(seed) - 0.5)));
    vec3 ln = normalize(vec3(lf.y - 0.5, 0.75, -0.6));
    vec3 lc = green * (skyLight(ln) * (0.75 + 0.45 * q.y / H) + uKeyColor * (0.28 + 0.5 * wrapDiffuse(ln, uKeyDir, 0.4)) * (0.55 + 0.45 * lf.y));
    c = mix(c, lc, clamp(lf.x / max(a, 1e-3), 0.0, 1.0) * (1.0 - 0.6 * trunk * step(0.5, fract(q.y * 1.3 + seed))));
    return vec4(aerial(c, rd, z, AIR), a);
}
// ---- the wood -----------------------------------------------------------------------------------------------
// Forty years of it: crowns grown into one another, pale stems below, darkness between them.
vec4 thicket(vec3 rd, float z, float tall, float seed, float px1) {
    vec2 q = rd.xy / rd.z * z + vec2(0.0, EYE); float px = px1 * z, w = tall * 0.6;
    if (z < ZW) tall *= mix(0.16, 1.0, smoothstep(0.14, 0.42, abs(q.x / z - wheelX() / ZW)));                      // the wheel is seen between them
    if (q.y > tall * 1.3 || q.y < -0.5) return vec4(0.0);
    vec4 acc = vec4(0.0); float rough = 0.55 * (fbm(q * 3.1 / w + seed, 4) - 0.5) + 0.4 * (vnoise(q * 11.0 / w + seed) - 0.5) + 0.3 * (vnoise(q * 27.0 / w) - 0.5) * smoothstep(0.12, 0.03, px / w);
    float lump = fbm(q * 5.0 / w + seed * 3.0, 4);
    for (int k = 1; k >= -1; k--) {
        float id = floor(q.x / w) + float(k); vec2 h = hash21(id * 1.93 + seed); float H = tall * (0.55 + 0.7 * h.x), cx = (id + 0.25 + 0.5 * h.y) * w;
        vec2 e = (q - vec2(cx, H * 0.56)) / vec2(w * (0.62 + 0.3 * h.y), H * 0.46); float d = (length(e) - 1.0 + rough) * w * 0.5, a = cov(d, max(px, 0.05 * w));
        if (a <= 0.0) continue;
        vec3 n = normalize(vec3(e.x, e.y + 0.35, -0.7)), alb = mix(vec3(0.05, 0.075, 0.02), vec3(0.2, 0.15, 0.035), smoothstep(0.55, 1.0, h.y + 0.5 * (lump - 0.5)));
        alb = mix(alb, SNOW * 0.8, uSnowCover * 0.6 * smoothstep(0.45, 0.7, lump));
        vec3 c = shade(alb, n, 0.8, 0.25 + 0.75 * smoothstep(-0.9, 0.7, e.y)) * (0.35 + 1.3 * lump);
        acc = wOver(vec4(c, a), acc);
    }
    // under the crowns it is dark, and the stems stand in it
    float low = cov(q.y - tall * (0.34 + 0.25 * fbm(vec2(q.x * 1.7 / w + seed, 2.0), 3)), px * 2.0);
    float s = q.x * 2.6 / w * 1.6, sid = floor(s), sx = fract(s) - 0.25 - 0.5 * hash11(sid + seed), stem = cov(abs(sx) * w / 4.16 - 0.011 * tall * (0.5 + hash11(sid * 3.1)), px) * step(0.35, hash11(sid * 1.7 + seed));
    vec3 deep = shade(vec3(0.028, 0.03, 0.016), vec3(0.0, 0.3, -1.0), 0.0, 0.6), pale = shade(vec3(0.4, 0.39, 0.35) * (0.45 + 0.6 * vnoise(vec2(sid, q.y * 5.0))), vec3(0.0, 0.0, -1.0), 0.35, 0.55);
    acc = wOver(acc, vec4(mix(deep, pale, stem), low));
    if (acc.a <= 0.0) return vec4(0.0);
    return vec4(aerial(acc.rgb, rd, z, AIR * 1.3), acc.a);
}
// ---- grass --------------------------------------------------------------------------------------------------
// how thick it stands at a place on the square: along the edges, and wherever the asphalt has split
float overgrown(vec2 p) {
    float open = length((p - vec2(0.3, 9.5)) * vec2(0.13, 0.17));
    return clamp(smoothstep(0.55, 1.5, open + 0.9 * (fbm(p * 0.55 + 3.0, 4) - 0.5)) + smoothstep(0.62, 0.72, fbm(p * vec2(0.5, 0.75) + 20.0, 4)), 0.0, 1.0);
}
vec4 blades(vec3 rd, float z, float tall, float px1) {
    vec2 q = rd.xy / rd.z * z + vec2(0.0, EYE); float px = px1 * z;
    float loose = 1.8 * EYE / z;                                                                                // a rank is a strip of ground, not a line
    if (q.y > tall * 1.3 + loose || q.y < -loose) return vec4(0.0);
    vec4 acc = vec4(0.0); float w = 0.045 + 0.0009 * z;
    for (int k = -3; k <= 3; k++) {
        float id = floor(q.x / w) + float(k), h = hash11(id * 1.31 + z * 7.0), h2 = hash11(id * 2.17 + z), x0 = (id + h2) * w;
        float g = overgrown(vec2(x0, z)), H = tall * (0.3 + 0.9 * h) * g;
        float y = q.y - (hash11(id * 3.9 + z) - 0.5) * loose;
        if (H < 0.03 || y > H || y < 0.0) continue;
        float t = y / H, lean = (h2 - 0.5) * 0.5 + uWind.x * 0.35 + 0.02 * sin(uTime * 6.2831853 / 20.0 + x0), x = q.x - x0 - lean * H * t * t;
        float a = cov(abs(x) - (0.007 + 0.0005 * z) * (1.0 - t), px);
        if (a <= 0.0) continue;
        vec3 alb = mix(vec3(0.075, 0.09, 0.028), vec3(0.3, 0.235, 0.1), smoothstep(0.3, 0.9, h2 * 0.6 + 0.5 * t));
        alb = mix(alb, SNOW, uSnowCover * 0.6 * t);
        vec3 n = normalize(vec3(h - 0.5, 0.9, -0.5));
        acc = wOver(acc, vec4(aerial(shade(alb, n, 1.0, 0.45 + 0.6 * t) + alb * uKeyColor * 0.12 * t, rd, z, AIR), a));
    }
    return acc;
}

// ---- the square ---------------------------------------------------------------------------------------------
vec3 ground(vec3 rd, float t, float px1) {
    vec3 p = vec3(0.0, EYE, 0.0) + rd * t; float px = px1 * t / max(-rd.y, 0.03), g = overgrown(p.xz), sharp = smoothstep(0.12, 0.015, px);
    float patches = fbm(p.xz * 0.45 + 7.0, 4), grit = vnoise(p.xz * 22.0) * sharp;
    vec3 alb = vec3(0.145, 0.14, 0.13) * (0.65 + 0.65 * patches + 0.18 * grit);
    float moss = smoothstep(0.47, 0.66, fbm(p.xz * 0.9 + 60.0, 5) + 0.1 * grit); alb = mix(alb, vec3(0.06, 0.082, 0.02) * (0.7 + 0.7 * grit), moss * 0.8);
    vec3 c1 = cells(p.xz * 0.62 + 0.35 * vec2(fbm(p.xz * 1.3, 3), fbm(p.xz * 1.3 + 9.0, 3)));                      // the cracks run where the plates meet
    float crack = smoothstep(0.075, 0.02, c1.y - c1.x) * (0.4 + 0.6 * vnoise(p.xz * 2.0));
    alb = mix(alb, vec3(0.05, 0.055, 0.025), crack * 0.85);
    vec3 turf = mix(vec3(0.075, 0.085, 0.032), vec3(0.17, 0.135, 0.06), fbm(p.xz * 1.7, 4)) * (0.75 + 0.5 * vnoise(p.xz * 9.0) * sharp);
    alb = mix(alb, turf, smoothstep(0.12, 0.55, g));
    // leaves of other years, thicker under the trees
    vec2 lf = leaves(p.xz * vec2(1.0, 1.0), 0.1 + 0.28 * smoothstep(0.35, 0.65, fbm(p.xz * 0.8 + 40.0, 3)), 0.11, px);
    alb = mix(alb, mix(vec3(0.24, 0.13, 0.045), vec3(0.36, 0.25, 0.08), lf.y), lf.x * 0.85);
    float lie = uSnowCover * smoothstep(0.15, 0.5, patches + uSnowCover * 0.55);
    float pool = smoothstep(0.5, 0.62, fbm(p.xz * vec2(0.33, 0.5) + 6.0, 4)) * (1.0 - smoothstep(0.1, 0.4, g)), wet = uWet * (1.0 - lie);
    alb *= 1.0 - 0.45 * wet; alb = mix(alb, SNOW, lie * 0.95);
    vec4 s = vec4(0.0); float soft = max(px, 0.03);
    if (uKeyDir.y > 0.02) for (int i = 0; i < 2; i++) s.x = max(s.x, frame(i, p.xz, 1.0, soft).x);
    float key = 1.0 - 0.85 * s.x * smoothstep(0.02, 0.12, uKeyDir.y);
    // the trees behind us and beside us break the light up
    key *= 0.55 + 0.45 * smoothstep(0.3, 0.6, fbm(p.xz * 0.35 + uKeyDir.xz * 2.0, 3));
    vec3 col = shade(alb, vec3(0.0, 1.0, 0.0), key, 0.7 + 0.3 * smoothstep(0.8, 0.2, g));
    vec3 rr = normalize(vec3(rd.x + 0.01 * (vnoise(p.xz * 7.0) - 0.5), -rd.y, rd.z));
    if (wet > 0.01) col = mix(col, skyDir(rr) * smoothstep(-0.02, 0.2, rr.y), wet * (0.12 + 0.75 * pool) * fresnel(-rd.y, 0.25));
    return aerial(col, rd, t, AIR);
}

// What stands in rank i, near to far: x its distance, y what it is (0 grass, 1 a frame of pipes, 2 a birch, 3 the wood,
// 4 the wheel, 5 a block of flats), z how tall, w which one. A rank of far birches has three of them.
vec4 rank(int i) {
    if (i < 4) return i == 0 ? vec4(5.0, 0.0, 0.42, 0.0) : i == 1 ? vec4(7.2, 0.0, 0.4, 0.0) : i == 2 ? vec4(swingAt().z, 1.0, 0.0, 0.0) : vec4(9.0, 0.0, 0.4, 0.0);
    if (i < 8) return i == 4 ? vec4(rocketAt().z, 1.0, 0.0, 1.0) : i == 5 ? vec4(rocketAt().z + 0.15, 2.0, 7.4, 8.3) : i == 6 ? vec4(13.4, 0.0, 0.55, 0.0) : vec4(15.0, 2.0, 9.5, 2.3);
    if (i < 12) return i == 8 ? vec4(18.0, 0.0, 0.7, 0.0) : i == 9 ? vec4(21.0, 2.0, 12.5, 5.1) : i == 10 ? vec4(25.0, 3.0, 2.6, 4.0) : vec4(26.0, 0.0, 0.9, 0.0);
    if (i < 15) return vec4(36.0, 2.0, 13.0, 11.0);
    if (i < 18) return i == 15 ? vec4(48.0, 3.0, 9.5, 17.0) : i == 16 ? vec4(ZW, 4.0, 0.0, 0.0) : vec4(78.0, 3.0, 9.0, 29.0);
    return i == 18 ? vec4(110.0, 3.0, 15.0, 41.0) : i == 19 ? vec4(125.0, 5.0, 0.0, 1.0) : vec4(140.0, 5.0, 0.0, 0.0);
}
vec4 world(vec2 uv) {
    vec3 rd = camRay(uv); vec2 q = rd.xy / rd.z; float px = pixelCone(1.0), zg = rd.y < -1e-4 ? -EYE / q.y : 1e6;
    vec4 acc = vec4(0.0); float K = wide(), before = 0.0;                                                   // before: what stands nearer than the mist
    vec3 air = fogColor(rd) * 2.3 + vec3(0.024, 0.034, 0.046);
    for (int i = 0; i < 21; i++) {
        vec4 r = rank(i), one = vec4(0.0);
        if (acc.a > 0.99 || zg < r.x - 1.0) break;                                                             // whatever stands in front hides the work behind it
        if (r.y < 0.5) one = blades(rd, r.x, r.z, px);
        else if (r.y < 1.5) one = metal(frame(int(r.w), q, 0.0, px), rd, r.x);
        else if (r.y < 2.5) {
            float x = i == 5 ? rocketAt().x + 0.25 : i == 7 ? mix(-3.9, -9.2, K) : mix(5.2, 13.2, K), H = r.z, seed = r.w;
            if (i > 11) {                                                                                      // one birch to a cell, none quite where the last one was
                float id = floor(q.x * r.x / 5.5) + float(i - 13), h = hash11(id * 1.7 + r.w);
                x = (id + 0.2 + 0.6 * hash11(id + r.w * 2.0)) * 5.5; H *= 0.6 + 0.55 * h; seed = h * 9.0 + r.w;
                if (abs(x / r.x - wheelX() / ZW) < 0.22) continue;                                               // the wheel is seen between them
            }
            one = birch(rd, x, r.x, H, seed, i > 11 ? 9 : 12, px);
        }
        else if (r.y < 3.5) one = thicket(rd, r.x, r.z, r.w, px);
        else if (r.y < 4.5) one = wheel(rd, px);
        else { bool right = r.w > 0.5; one = flats(rd, r.x, right ? 48.0 : -88.0, right ? 137.0 : -56.0, right ? 27.5 : 46.4, right ? 3.0 : 8.0, px); }
        acc = wOver(acc, one);
        if (i < 12) before = acc.a;
        if (i == 16 && uNight > 0.01) acc = wOver(acc, vec4(air, uNight * 0.7 * exp(-max(q.y, 0.0) * 3.4) * (0.75 + 0.4 * fbm(q * vec2(2.2, 6.0) + 3.0, 3))));
    }
    if (acc.a < 0.99 && zg > 200.0) acc = wOver(acc, wFarLand(rd, EYE, 420.0, 24.0, vec3(0.06, 0.075, 0.04), AIR));
    if (acc.a < 0.99 && rd.y < 0.0) acc = wOver(acc, vec4(ground(rd, zg / rd.z, px), 1.0));
    // after dark, and toward morning, mist lies between the trees and holds what light there is
    float low = (0.3 + 0.7 * uNight) * smoothstep(12.0, -2.0, uSunElev), far = min(zg, 80.0), drift = fbm(vec2(q.x * 4.0 + uTime * 0.0012, q.y * 13.0), 4);
    float m = low * smoothstep(11.0, 60.0, far) * exp(-max(q.y + 0.03 - 0.12 * drift, 0.0) * 26.0) * (0.35 + 0.65 * smoothstep(0.2, 0.75, drift));
    vec3 pale = fogColor(rd) * (1.0 + 0.7 * uNight) + vec3(0.007, 0.0095, 0.0125) * uNight + uKeyColor * 0.05;
    acc = wOver(vec4(pale, clamp(m, 0.0, 0.7) * (1.0 - 0.85 * before)), acc);
    return finish(acc.rgb, acc.a, uv);
}
