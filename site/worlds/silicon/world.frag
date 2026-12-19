// Wafer city. From a sill of cleaved silicon, a wafer that is a city: one die repeated to the horizon
// with scribe lanes for avenues, its blocks (memory, logic, analog) standing a little proud of the
// wafer and carrying their wiring in relief (arrays, buses that jog and fan out, a ring of pads), and
// the wafer itself polished enough to hold the real sky. On the skyline, arches of gold wire; after
// dark the vias alight in rows along the buses, and now and then one thought crossing an arch.
// Nothing is marched. The plain is walked cell by cell: a ray enters the layout where it comes down
// to the height of the tallest block and steps from rectangle to rectangle (die, then the die's
// blocks, found by a guillotine cut that needs no neighbours) until it meets a side, a top or the
// wafer. The same walk, toward the light, casts the shadows.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float EYE = 64.0;                 // metres above the wafer: the ridge
const float DP = 300.0;                 // die pitch
const float LANE = 9.0;                 // half the width of a scribe lane
const float RING = 20.0;                // pad ring and power ring, inside the lane
const float CORE = DP * 0.5 - LANE - RING;
const float MARGIN = 3.0;               // half a routing channel between blocks
const float HMAX = 4.6;                 // no block stands higher
const float FLAT = 1700.0;              // beyond this the relief is under a pixel and is not walked

vec3 gRo;                               // the eye, in the layout's frame
mat2 gYaw;                              // view xz -> layout xz
float gDesign;                          // today's die: a whole number; every die on the wafer is this one
vec2 gHero;                             // the arch the picture is composed on: its span (i) and its plane (k)
vec2 gFoot;                             // the pixel's footprint on the wafer in the eye's own frame: across, along
vec2 gSun;                              // how far the light reaches sideways per metre of height (layout x, z): edges and shadows of what stands a hand high

vec2 safe2(vec2 d) { return vec2(abs(d.x) < 1e-6 ? 1e-6 : d.x, abs(d.y) < 1e-6 ? 1e-6 : d.y); }
// leaving the rectangle [lo, hi] from a point inside it
float exitRect(vec2 p, vec2 d, vec2 lo, vec2 hi) {
    vec2 t = (mix(lo, hi, step(0.0, d)) - p) / d;
    return max(min(t.x, t.y), 0.0);
}

// The block that holds the die-local point l (inside the core): its rectangle and a whole number
// that names it. A wafer is one die repeated, so the cut does not depend on which die this is.
// Cuts alternate in direction; a piece that is already small is left alone.
void blockAt(vec2 l, out vec2 lo, out vec2 hi, out float n) {
    lo = vec2(-CORE); hi = vec2(CORE); n = 1.0;
    float ax = hash12(vec2(gDesign, 3.0)) < 0.5 ? 0.0 : 1.0;
    for (int k = 0; k < 4; k++) {
        vec2 s = hi - lo;
        float len = ax < 0.5 ? s.x : s.y;
        if (len > 74.0 + 60.0 * hash12(vec2(gDesign, n + 40.0))) {
            float f = 0.34 + 0.32 * hash12(vec2(gDesign, n + 80.0));
            if (ax < 0.5) { float c = mix(lo.x, hi.x, f); if (l.x < c) { hi.x = c; n = n * 2.0; } else { lo.x = c; n = n * 2.0 + 1.0; } }
            else { float c = mix(lo.y, hi.y, f); if (l.y < c) { hi.y = c; n = n * 2.0; } else { lo.y = c; n = n * 2.0 + 1.0; } }
        }
        ax = 1.0 - ax;
    }
}
// is this die one the process never touched: bare wafer, a lake of sky
bool bareDie(vec2 die) { return hash12(die + 7.0) < 0.09; }
// what stands on a block: kind 2 memory, 3 logic, 4 analog, 5 bare wafer; its height
void blockKind(vec2 die, float n, vec2 centre, out float kind, out float h, out float id) {
    id = hash12(vec2(gDesign, n + 120.0));
    kind = bareDie(die) ? 5.0 : id < 0.36 ? 2.0 : id < 0.82 ? 3.0 : id < 0.94 ? 4.0 : 5.0;
    float v = fract(id * 13.7);
    h = kind < 2.5 ? 1.1 + 0.9 * v : kind < 3.5 ? 2.0 + 2.5 * v : kind < 4.5 ? 0.9 : 0.0;
    h *= 1.0 - smoothstep(FLAT * 0.62, FLAT * 0.96, length(centre - gRo.xz));       // the relief sinks into the distance
}

struct Hit { float t; vec3 n; float kind; float id; vec2 q; vec2 size; vec2 die; float h; };

// Walk the layout along a ray that comes down (rd.y < 0), to the first side, top or the wafer.
Hit walk(vec3 ro, vec3 rd) {
    Hit H; H.n = vec3(0.0, 1.0, 0.0); H.kind = 0.0; H.id = 0.0; H.q = vec2(0.0); H.size = vec2(1.0); H.die = vec2(0.0); H.h = 0.0;
    vec2 d = safe2(rd.xz);
    float tg = -ro.y / rd.y;
    float t = ro.y > HMAX ? (HMAX - ro.y) / rd.y : 0.0;
    bool far = false;
    int steps = uTier > 1.5 ? 12 : uTier > 0.5 ? 10 : 7;
    for (int i = 0; i < 12; i++) {
        if (i >= steps) { t = tg - 0.01; far = true; }
        vec3 p = ro + rd * t;
        vec2 die = floor(p.xz / DP + 0.5), l = p.xz - die * DP;
        H.die = die;
        if (max(abs(l.x), abs(l.y)) >= CORE) {
            // lanes, pads: the wafer itself. Next comes this die's core, or the next die.
            float te = exitRect(l, d, vec2(-0.5 * DP), vec2(0.5 * DP));
            vec2 t1 = (vec2(-CORE) - l) / d, t2 = (vec2(CORE) - l) / d;
            float tn = max(min(t1.x, t2.x), min(t1.y, t2.y)), tf = min(max(t1.x, t2.x), max(t1.y, t2.y));
            float st = tf > max(tn, 0.0) ? min(te, max(tn, 0.0)) : te;
            if (far || t + st >= tg) { H.t = tg; H.kind = 0.0; H.q = (ro.xz + rd.xz * tg) - die * DP; H.size = vec2(DP); H.id = 0.0; return H; }
            t += st + 0.02;
            continue;
        }
        vec2 lo, hi; float n; blockAt(l, lo, hi, n);
        float kind, h, id; blockKind(die, n, die * DP + 0.5 * (lo + hi), kind, h, id);
        float te = exitRect(l, d, lo, hi);
        H.id = id; H.size = hi - lo; H.h = h;
        if (far) { H.t = tg; H.kind = kind; vec2 q = l - lo; H.q = q; if (kind < 4.9 && (min(q.x, q.y) < MARGIN || max(q.x - H.size.x, q.y - H.size.y) > -MARGIN)) H.kind = 1.0; return H; }
        if (h > 0.0) {
            vec2 t1 = (lo + MARGIN - l) / d, t2 = (hi - MARGIN - l) / d;
            vec2 tmn = min(t1, t2), tmx = max(t1, t2);
            float tn = max(tmn.x, tmn.y), tf = min(tmx.x, tmx.y);
            if (tf > max(tn, 0.0)) {
                float y1 = p.y + rd.y * max(tn, 0.0);
                if (y1 < h) {
                    H.t = t + max(tn, 0.0); H.kind = tn > 0.0 ? 6.0 : kind; H.q = l + d * max(tn, 0.0) - lo;
                    if (tn > 0.0) H.n = tmn.x > tmn.y ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(d.y));
                    H.h = kind;                                         // a side remembers what it is the side of
                    return H;
                }
                float tt = (h - p.y) / rd.y;
                if (tt <= tf) { H.t = t + tt; H.kind = kind; H.q = l + d * tt - lo; return H; }
            }
        }
        if (t + te >= tg) { H.t = tg; H.kind = h > 0.0 ? 1.0 : 5.0; H.q = (ro.xz + rd.xz * tg) - die * DP - lo; return H; }
        t += te + 0.02;
    }
    H.t = tg; return H;
}

// Is the point p (just off a surface) lit from direction l (l.y > 0)? The same walk, upward.
float lit(vec3 p, vec3 l) {
    vec2 d = safe2(l.xz);
    float t = 0.0;
    int steps = uTier > 1.5 ? 9 : uTier > 0.5 ? 7 : 5;
    for (int i = 0; i < 9; i++) {
        if (i >= steps) break;
        vec3 x = p + l * t;
        if (x.y >= HMAX) return 1.0;
        vec2 die = floor(x.xz / DP + 0.5), q = x.xz - die * DP;
        if (max(abs(q.x), abs(q.y)) >= CORE) {
            float te = exitRect(q, d, vec2(-0.5 * DP), vec2(0.5 * DP));
            vec2 t1 = (vec2(-CORE) - q) / d, t2 = (vec2(CORE) - q) / d;
            float tn = max(min(t1.x, t2.x), min(t1.y, t2.y)), tf = min(max(t1.x, t2.x), max(t1.y, t2.y));
            t += (tf > max(tn, 0.0) ? min(te, max(tn, 0.0)) : te) + 0.02;
            continue;
        }
        vec2 lo, hi; float n; blockAt(q, lo, hi, n);
        float kind, h, id; blockKind(die, n, die * DP + 0.5 * (lo + hi), kind, h, id);
        if (h > x.y) {
            vec2 t1 = (lo + MARGIN - q) / d, t2 = (hi - MARGIN - q) / d;
            vec2 tmn = min(t1, t2), tmx = max(t1, t2);
            float tn = max(tmn.x, tmn.y), tf = min(tmx.x, tmx.y);
            if (tf > max(tn, 0.0) && x.y + l.y * max(tn, 0.0) < h) return 0.0;
        }
        t += exitRect(q, d, lo, hi) + 0.02;
    }
    return 1.0;
}

// box-filtered stripes: the share of [x - fw/2, x + fw/2] covered by lines of width w every p
float stripes(float x, float p, float w, float fw) {
    float a = x - 0.5 * fw, b = x + 0.5 * fw;
    float ia = floor(a / p) * w + min(fract(a / p) * p, w), ib = floor(b / p) * w + min(fract(b / p) * p, w);
    return (ib - ia) / max(fw, 1e-4);
}
// thin-film colour: what a layer of oxide `thick` (in waves) does to white light seen at cosine c
// Not the free rainbow: the colours oxide really takes on a wafer as it thickens, in their order.
vec3 film(float thick, float c) {
    float x = fract(thick * (0.55 + 0.45 * c)) * 5.0, f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    vec3 bronze = vec3(1.25, 0.8, 0.36), violet = vec3(0.72, 0.5, 1.4), blue = vec3(0.36, 0.66, 1.45), teal = vec3(0.34, 1.05, 1.0), rose = vec3(1.3, 0.5, 0.78);
    return x < 1.0 ? mix(bronze, violet, f) : x < 2.0 ? mix(violet, blue, f) : x < 3.0 ? mix(blue, teal, f) : x < 4.0 ? mix(teal, rose, f) : mix(rose, bronze, f);
}
// Lines of width w every p that stand hh proud of what is under them: x how much of the pixel they
// cover, y the edge that faces the light, z the shadow they lay beside them. lx: the light's reach
// across the lines. All three are box-filtered, so far away they are tone and nothing crawls.
vec3 relief(float x, float p, float w, float fw, float lx, float hh) {
    float c = stripes(x, p, w, fw), sg = lx < 0.0 ? -1.0 : 1.0;
    float e = min(0.35 * w, 0.4), sh = min(abs(lx) * hh, 0.8 * (p - w));
    float k = abs(lx) / (abs(lx) + 0.6);
    return vec3(c, max(c - stripes(x + sg * e, p, w, fw), 0.0) * k, max(stripes(x + sg * sh, p, w, fw) - c, 0.0));
}
// A bus: a bundle of lines along q.x, in the band (width B) that holds q.y. It jogs at 45 degrees
// from stretch to stretch, and some fan out where they end. f: the footprints; len: the block's
// length. Returns the lines in relief; o gets the band, the distance from the bus's centre line and
// whether a bus is there at all.
vec3 bus(vec2 q, vec2 f, float len, float B, float p, float w, float n0, float hh, float lx, float salt, out vec3 o) {
    float b = floor(q.y / B), hb = hash12(vec2(b, salt));
    float S = 44.0 + 30.0 * fract(hb * 7.0);
    float xs = q.x / S + fract(hb * 13.0), k = floor(xs), xl = (xs - k) * S;
    float o0 = (hash12(vec2(k, b + salt * 1.7)) - 0.5) * 7.0, o1 = (hash12(vec2(k + 1.0, b + salt * 1.7)) - 0.5) * 7.0;
    float dj = abs(o1 - o0), r = clamp((xl - S + dj) / max(dj, 1e-3), 0.0, 1.0);
    float nl = n0 + floor(4.0 * fract(hb * 29.0)), hw = 0.5 * nl * p;
    float fan = 1.0 + 0.8 * smoothstep(len - 34.0, len - 8.0, q.x) * step(0.5, fract(hb * 53.0)) * step(nl, n0 + 1.5);
    float yy = (q.y - (b + 0.5) * B - mix(o0, o1, r)) / fan;
    float fy = (f.y + f.x * step(0.001, r) * step(r, 0.999)) / fan;
    float there = step(hb, 0.88), soft = smoothstep(0.9 * B, 0.35 * B, f.y);
    float band = stripes(yy + hw, 4096.0, nl * p - p + w / fan, fy);
    vec3 L = relief(yy + hw, p, w / fan, fy, lx / fan, hh) * band * there;
    o = vec3(b, yy * fan, there * soft);
    return mix(vec3(0.88 * (n0 + 1.5) * w / B, 0.0, 0.0), L, soft);
}
// Lights on a lattice (a via at a crossing): q in metres, one every `pitch`, radius r; fp the pixel's
// footprint. A light is far brighter than the screen can show, so it stays a bright point long after
// it has shrunk under a pixel, and only then fades. Lights closer together than a pixel run together:
// along one axis first, so a row of vias becomes a lit line before it becomes tone. `share`: how many
// are lit; `salt` tells lattices apart. Each breathes on its own clock, a whole number of times an
// hour, so nothing jumps when uTime wraps. Returns the light in x and, in y, a wide dim pool round it
// (what a via spills on the metal about it).
vec2 vias(vec2 q, vec2 pitch, float r, vec2 fp, float share, float salt, vec2 fwd) {
    vec2 c = floor(q / pitch), d = q - (c + 0.5) * pitch;
    vec2 s = max(vec2(r), 0.6 * fp);
    float h = hash13(vec3(c, salt));
    float on = step(h, share), h2 = fract(h * 61.0 / max(share, 1e-3));
    float breath = 0.7 + 0.3 * sin(uTime * 6.2832 * floor(52.0 + 80.0 * h2) / 3600.0 + h2 * 977.0);
    float e = min(90.0 * r * r / (s.x * s.y), 2.6);
    vec2 g = exp(-d * d / (s * s));
    // one light alone is drawn in the eye's own frame, so it is round on the screen; on a wet wafer
    // it draws out toward the eye
    float al = dot(d, fwd), ac = dot(d, vec2(fwd.y, -fwd.x));
    vec2 sv = max(r, 0.6 * gFoot.x) * vec2(1.0, gFoot.y / gFoot.x);
    float lone = (exp(-ac * ac / (sv.x * sv.x) - al * al / (sv.y * sv.y))
                  + uWet * 0.4 * exp(-ac * ac / (sv.x * sv.x) - al * al / (sv.y * sv.y * 64.0)) * smoothstep(0.5 * sv.y, -0.5 * sv.y, al))
               * on * breath * min(90.0 * r * r / (sv.x * sv.x), 2.6);
    vec2 m = min(1.7725 * s / pitch, vec2(1.0));
    vec2 w = smoothstep(vec2(0.22), vec2(0.5), s / pitch);
    float pt = mix(mix(lone, share * m.x * g.y * e * 0.45, w.x), mix(share * g.x * m.y * 0.45, share * m.x * m.y * 0.25, w.x) * e, w.y);
    float pool = exp(-dot(d, d) / (r * r * 90.0 + dot(s, s))) * on * breath * (1.0 - max(w.x, w.y));
    return vec2(pt, pool);
}

// What is built at a point of a top or of the wafer. kind: 0 lane and pad ring (q from the die's
// centre), 1 channel, 2 memory, 3 logic, 4 analog, 5 bare (q from the block's corner). Out: how much
// of the mirror survives, the film's colour, metal and how golden it is, light after dark, and the
// relief: the edges that catch the light and the shadows beside them.
void built(float kind, vec2 q, vec2 size, float id, vec2 fp, float cosv, float drift, float salt, vec2 fwd,
           out float keep, out vec3 tint, out float metal, out float gold, out float emit, out float edge, out float shade) {
    keep = 0.96; tint = vec3(1.0); metal = 0.0; gold = 0.0; emit = 0.0; edge = 0.0; shade = 0.0;
    vec2 v;
    float slide = drift + 0.003 * (0.8 * q.x + 0.6 * q.y);      // the oxide is not one thickness across a plate: its colour slides
    if (kind < 0.5) {
        vec2 a = abs(q);
        bool sx = a.x > a.y;
        float m = max(a.x, a.y);     // distance from the die's centre, square
        float ring = smoothstep(CORE, CORE + 1.0, m) * (1.0 - smoothstep(CORE + RING - 1.0, CORE + RING, m));
        keep = mix(0.96, 0.14, ring);
        float fm = sx ? fp.x : fp.y, along = sx ? q.y : q.x, fa = sx ? fp.y : fp.x, inside = step(min(a.x, a.y), CORE);
        float pwr = stripes(m - CORE - 2.0, 400.0, 4.0, fm);                 // the power ring: one band of metal
        vec3 pad = relief(along + 3.0, 12.0, 6.0, fa, sx ? gSun.y : gSun.x, 0.8) * stripes(m - CORE - 10.5, 400.0, 6.0, fm) * inside;
        float lead = stripes(along + 0.6, 12.0, 1.2, fa) * stripes(m - CORE - 6.0, 400.0, 4.5, fm) * inside;   // each pad's lead, in to the ring
        metal = max(max(pwr * 0.6, lead * 0.7), pad.x * 0.45); gold = pad.x;
        edge = pad.y; shade = pad.z;
        // the pads are lit in runs, and the lane beside a lit run is faintly lit by it
        float run = smoothstep(0.5, 0.62, vnoise(vec2(along / 60.0 + (sx ? 17.0 : 0.0) + (sx ? sign(q.x) : sign(q.y)) * 5.0, salt * 0.013)));
        v = vias(vec2(along + 3.0, m - CORE - 13.5 + 200.0), vec2(12.0, 400.0), 0.22, vec2(fa, fm), 0.9, salt + 5.0, fwd) * step(abs(m - CORE - 13.5), 6.0) * inside;
        float dm = (m - CORE - 13.5) / 9.0;
        emit = v.x * 0.7 * run + exp(-dm * dm) * run * 0.012 * inside;
    } else if (kind < 1.5) {
        keep = 0.22;                 // a routing channel: nearly bare
    } else if (kind < 2.5) {
        // memory: a fine regular field (bit lines over word lines), cut into sub-arrays by straps
        vec3 bl = relief(q.x, 1.6, 0.8, fp.x, gSun.x, 0.25);
        float wl = stripes(q.y, 3.2, 1.1, fp.y);
        vec3 gx = relief(q.x + 1.2, 52.0, 2.4, fp.x, gSun.x, 0.8), gy = relief(q.y + 1.0, 36.0, 2.0, fp.y, gSun.y, 0.8);
        float gaps = max(gx.x, gy.x);
        keep = mix(0.06 + 0.07 * bl.x + 0.04 * wl, 0.2, gaps);
        tint = mix(vec3(1.0), film(1.3 + 2.2 * id + slide, cosv) * 1.3, 0.92 * (1.0 - gaps));
        metal = gaps * 0.75;
        edge = max(bl.y * 0.3 * (1.0 - gaps), max(gx.y, gy.y)); shade = max(gx.z, gy.z) * (1.0 - gaps);
        // lit along the straps, in runs: the array's own grid
        float row = floor((q.y + 18.0) / 36.0);
        float thr = 0.2 + 0.4 * fract(id * 29.0);
        float run = mix(thr, step(hash12(vec2(floor(q.x / 104.0 + 0.37 * row), row + id * 77.0)), thr), smoothstep(60.0, 20.0, fp.x));
        v = vias(q + vec2(6.5, 18.0), vec2(13.0, 36.0), 0.2, fp, 0.85, salt, fwd) * run;
        emit = v.x * 1.1 + v.y * 0.25 * (0.3 + gaps);
    } else if (kind < 3.5) {
        // logic: rows of cells under two layers of wiring at right angles, in buses; a via where they cross
        float rows = stripes(q.y, 5.0, 4.2, fp.y);
        keep = 0.04 + 0.035 * rows + 0.03 * stripes(q.x, 2.4, 0.8, fp.x);
        tint = mix(vec3(1.0), film(0.6 + 1.5 * id + slide, cosv) * 1.2, 0.7);
        vec3 oa, ob;
        vec3 A = bus(q, fp, size.x, 30.0, 2.0, 1.0, 4.0, 0.5, gSun.y, id * 64.0 + 5.0, oa);              // metal 1, along x
        vec3 M = bus(q.yx, fp.yx, size.y, 34.0, 2.8, 1.4, 3.0, 1.0, gSun.x, id * 64.0 + 9.0, ob);         // metal 2, along y, above it
        metal = max(A.x * 0.65 * (1.0 - M.x), M.x * 0.9);
        gold = A.x * M.x;                                                    // the vias: a dot where a line of one crosses a line of the other
        edge = max(A.y * 0.6 * (1.0 - M.x), M.y); shade = max(A.z * 0.6, M.z) * (1.0 - M.x);
        // after dark the vias are lit in rows along the buses, a stretch at a time
        float busy = fract(id * 29.0), thr = 0.12 + 0.5 * busy * busy;
        float runA = mix(thr, step(hash12(vec2(floor(q.x / 52.0 + 0.37 * oa.x), oa.x + id * 77.0)), thr), smoothstep(40.0, 14.0, fp.x));
        v = vias(vec2(q.x, (oa.x + 0.5) * 30.0 + clamp(oa.y, -14.5, 14.5)), vec2(6.5, 30.0), 0.2, fp, 0.85, salt, fwd) * runA * oa.z;
        float runB = mix(thr * 0.6, step(hash12(vec2(floor(q.y / 68.0 + 0.61 * ob.x), ob.x + id * 131.0)), thr * 0.6), smoothstep(40.0, 14.0, fp.y));
        vec2 v2 = vias(vec2((ob.x + 0.5) * 34.0 + clamp(ob.y, -16.5, 16.5), q.y), vec2(34.0, 8.5), 0.24, fp, 0.85, salt + 1.0, fwd) * runB * ob.z;
        emit = v.x + v2.x * 1.2 + (v.y + v2.y) * 0.3 * (0.2 + metal);
    } else if (kind < 4.5) {
        // analog: a coil (a square spiral)
        vec2 cq = q - 0.5 * size;
        bool sx = abs(cq.x) > abs(cq.y);
        float rr = max(abs(cq.x), abs(cq.y)), lim = 0.5 * min(size.x, size.y) - 8.0;
        float quad = sx ? (cq.x > 0.0 ? 0.0 : 0.5) : (cq.y > 0.0 ? 0.25 : 0.75);
        vec3 coil = relief(rr + quad * 7.0, 7.0, 3.2, sx ? fp.x : fp.y, sx ? gSun.x * sign(cq.x) : gSun.y * sign(cq.y), 0.9) * step(rr, lim) * step(lim * 0.3, rr);
        keep = 0.08;
        tint = mix(vec3(1.0), film(2.4 + id + slide, cosv) * 1.2, 0.6);
        metal = coil.x * 0.9; edge = coil.y; shade = coil.z * (1.0 - coil.x);
        v = vias(cq + vec2(3.5), vec2(7.0), 0.4, fp, 1.0, salt, fwd);
        emit = v.x * step(rr, lim * 0.2) * 0.7;                               // one light at the heart of the coil
    }
}

// Aerial perspective, the World's own: fog here thickens the air less than elsewhere, because most
// of it lies on the wafer, in the lanes.
float hazeW(float t) { return 1.0 - exp(-t * 0.00017 * (1.0 + 5.0 * uFog + 2.5 * uRain + 3.5 * uSnow + uCloud)); }

// The arches: bond wires as bridges. They stand in the planes z = k DP (through the dies' centres),
// each leaping one die from lane to lane, three wires nested. After dark, now and then, one thought
// crosses one of them. Returns premultiplied colour and coverage.
vec4 arches(vec3 ro, vec3 rd, float tSurf, vec3 keyG, vec3 fogC, float night) {
    vec4 acc = vec4(0.0);
    if (abs(rd.z) < 1e-4) return acc;
    float sg = sign(rd.z), k0 = sg > 0.0 ? ceil(ro.z / DP) : floor(ro.z / DP);
    int n = uTier > 1.5 ? 14 : uTier > 0.5 ? 11 : 8;
    for (int j = 13; j >= 0; j--) {
        if (j >= n) continue;
        float k = k0 + sg * float(j), t = (k * DP - ro.z) / rd.z;
        if (t > tSurf || t < 420.0) continue;
        float X = ro.x + rd.x * t, Y = ro.y + rd.y * t;
        float sx = X / DP - 0.5, i = floor(sx), u = sx - i;
        float e = hash12(vec2(i, k) + 11.0);
        bool hero = i == gHero.x && k == gHero.y;
        if ((e > 0.1 && !hero) || Y > 150.0) continue;
        float e2 = fract(e * 370.0), hgt = hero ? 118.0 : 42.0 + 80.0 * e2 * e2, pc = pixelCone(t);
        float hz = hazeW(t);
        for (int w = 0; w < 3; w++) {
            float fw = float(w), a = 0.03 * fw, uu = (u - a) / (1.0 - 2.0 * a);
            if (uu < 0.0 || uu > 1.0) continue;
            float hw = hgt * (1.0 - 0.14 * fw);
            float y = 4.0 * hw * uu * (1.0 - uu), sl = 4.0 * hw * (1.0 - 2.0 * uu) / (DP * (1.0 - 2.0 * a));
            float dist = abs(Y - y) / sqrt(1.0 + sl * sl), R = 0.5;
            float cov = clamp((max(R, 0.55 * pc) - dist) / pc + 0.5, 0.0, 1.0) * max(min(1.0, R / (0.55 * pc)), 0.3);
            vec3 T = normalize(vec3(1.0, sl, 0.0)), hv = normalize(keyG - rd);
            float dT = dot(T, keyG), dH = dot(T, hv);
            vec3 gold = vec3(0.78, 0.56, 0.26);
            vec3 c = gold * (uAmbient * 0.35 + uKeyColor * sqrt(max(1.0 - dT * dT, 0.0)) * 0.12)
                   + gold * uKeyColor * pow(max(1.0 - dH * dH, 0.0), 24.0) * 1.1;
            c += vec3(0.03, 0.034, 0.042) * night * (1.0 - 0.6 * max(uFog, uCloud));        // the Moon finds them: hairlines
            c = mix(c, fogC, hz);
            acc = vec4(c * cov, cov) + acc * (1.0 - cov);
            if (w == 0 && night > 0.01 && hero) {
                // the thought: a head and the stretch behind it still warm. Its pace is set on the screen
                // (a walk), it crosses a whole number of times an hour, and it is born and dies dim.
                float len = DP * (1.0 + 2.2 * hw * hw / (DP * DP));
                float pcA = pixelCone(length(vec2((i + 1.0) * DP - ro.x, k * DP - ro.z)));   // one pace for the whole arch
                float per = max(floor(3600.0 * min(0.009 * uResolution.y * pcA, 6.0) / len + 0.5), 1.0);
                float sp = fract(uTime * per / 3600.0 + fract(e * 131.0));
                float da = (uu - sp) * len;
                float sig = max(2.5, 1.0 * pc);
                float head = exp(-da * da / (sig * sig)) + (da < 0.0 ? 0.22 * exp(da / 30.0) : 0.0);
                float life = smoothstep(0.0, 0.1, sp) * smoothstep(1.0, 0.9, sp) * smoothstep(0.1, 0.95, sin(uTime * 6.2832 * 60.0 / 3600.0 + fract(e * 7919.0) * 6.2832));
                float glow = exp(-dist / (0.35 + 0.9 * pc)) * head * life * night;
                vec3 g = W_GOLD * glow * 1.3 * (1.0 - 0.6 * hz);
                acc.rgb += g; acc.a = clamp(acc.a + luma(g), 0.0, 1.0);
            }
        }
    }
    return acc;
}

// The sill we stand on: the top of one slab of cleaved silicon across the foot of the frame, dark,
// its far edge in three straight runs. Seen from above it holds little; toward its edge, where the
// eye grazes it, it holds the sky, and each run is a facet that holds a different share.
vec4 sill(vec2 uv) {
    float wide = smoothstep(0.6, 1.5, uAspect), sd = floor(uSeed * 53.0);
    float k1 = 0.26 + 0.1 * hash11(sd + 3.0), k2 = 0.62 + 0.1 * hash11(sd + 8.0);       // where the edge turns
    float h0 = mix(0.04, 0.058, wide), h1 = h0 * 0.7, h2 = h0 * 0.86, h3 = h0 * 0.4, x = uv.x;
    float top = x < k1 ? mix(h0, h1, x / k1) : x < k2 ? mix(h1, h2, (x - k1) / (k2 - k1)) : mix(h2, h3, (x - k2) / (1.0 - k2));
    float px = 1.0 / uResolution.y, d = top - uv.y;
    float cov = clamp(d / px + 0.5, 0.0, 1.0);
    if (cov <= 0.0) return vec4(0.0);
    // the facets meet along lines that run toward us from the two turns
    float f1 = clamp((x - k1 + 1.1 * (h1 - uv.y)) * uResolution.x + 0.5, 0.0, 1.0);
    float f2 = clamp((x - k2 - 0.7 * (h2 - uv.y)) * uResolution.x + 0.5, 0.0, 1.0);
    float hold = mix(mix(0.035, 0.11, f1), 0.06, f2);
    vec3 S = skyAt(vec2(uv.x, uHorizon + 0.04 + 5.0 * d));
    float graze = exp(-d / 0.012);
    vec3 c = vec3(0.007, 0.008, 0.011) * (uAmbient * 2.0 + uKeyColor * 0.2) + S * hold * (0.12 + 0.88 * graze);
    c += (S * 0.35 + uKeyColor * 0.02) * smoothstep(2.0 * px, 0.0, d);          // the cleaved edge itself
    return vec4(c * cov, cov);
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    float yaw = 0.42 + 0.3 * (uSeed - 0.5);
    gYaw = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw));
    gDesign = floor(uSeed * 977.0);
    gRo = vec3(floor(uSeed * 61.0) * DP + 110.0, EYE, floor(uSeed * 37.0) * DP + 40.0);
    vec3 rg = vec3(gYaw * rd.xz, rd.y).xzy;                              // the ray in the layout's frame
    // one arch is placed, not found: a kilometre out, right of centre in a wide frame, centred in a tall one
    float wide = smoothstep(0.6, 1.5, uAspect);
    vec2 aim = gRo.xz + gYaw * vec2(0.3 * wide * uAspect * uFov * 1150.0, 1150.0);
    gHero = vec2(floor(aim.x / DP - 0.5), floor(aim.y / DP + 0.5));
    vec3 keyG = normalize(vec3(gYaw * uKeyDir.xz, max(uKeyDir.y, 0.03)).xzy);
    gSun = keyG.xz / max(keyG.y, 0.1);
    vec3 fogC = fogColor(rd);
    if (uSkyTex > 0.5) {
        vec3 h = vec3(0.0);
        for (int i = 0; i < 5; i++) h += skyAt(vec2(uv.x + (float(i) - 2.0) * 0.035, uHorizon + 0.005 + 0.004 * float(i)));
        fogC = mix(fogC, h * 0.2, mix(0.6, 1.0, max(uFog, max(uRain, uSnow))));
    }
    float night = smoothstep(2.0, -5.0, uSunElev);
    // mist: in fog, and on its own at the cold ends of the day; it lies on the wafer, under the blocks' tops
    float low = smoothstep(-8.0, 0.0, uSunElev) * smoothstep(9.0, 2.0, uSunElev);
    float mist = clamp(max(uFog, 0.45 * low * (1.0 - uRain)) , 0.0, 1.0);
    vec3 col = vec3(0.0); float alpha = 0.0, tSurf = 1e9;
    if (rd.y < -1e-4) {
        float tg = -gRo.y / rg.y;
        float pcg = pixelCone(tg);
        vec2 fwd = normalize(rg.xz), rgt = vec2(fwd.y, -fwd.x);
        float cosv = max(-rd.y, 0.0);
        vec3 sky = skyAt(vec2(uv.x, 2.0 * uHorizon - uv.y));
        float F = fresnel(cosv, 0.36);
        float keep, metal, gold, emit, edge = 0.0, shade = 0.0, sun = 1.0, snowOn = 0.0, hgt = 0.0; vec3 tint;
        vec3 c; bool side = false; float t;
        if (tg > FLAT) {
            // far: no relief. A lane is a share of the pixel, and a block sinks into its die's tone.
            t = tg;
            vec2 g = gRo.xz + rg.xz * tg, die = floor(g / DP + 0.5), l = g - die * DP;
            vec2 fp = abs(rgt) * pcg + abs(fwd) * pcg / max(-rg.y, 0.004);
            gFoot = vec2(pcg, pcg / max(-rg.y, 0.004));
            bool bare = bareDie(die);
            float drift = 0.0009 * length(g - gRo.xz - vec2(900.0, 2600.0));
            float salt = floor(hash12(die + 3.0) * 4096.0);
            float lane = 1.0 - (1.0 - stripes(l.x + 0.5 * DP + LANE, DP, 2.0 * LANE, fp.x)) * (1.0 - stripes(l.y + 0.5 * DP + LANE, DP, 2.0 * LANE, fp.y));
            keep = 0.16; tint = vec3(1.0); metal = 0.0; gold = 0.0; emit = 0.0;
            if (max(abs(l.x), abs(l.y)) < CORE) {
                vec2 lo, hi; float n; blockAt(l, lo, hi, n);
                float kind, h, id; blockKind(die, n, die * DP + 0.5 * (lo + hi), kind, h, id);
                vec2 q = l - lo, sz = hi - lo;
                if (kind < 4.9 && (min(q.x, q.y) < MARGIN || max(q.x - sz.x, q.y - sz.y) > -MARGIN)) kind = 1.0;
                built(kind, q, sz, id, fp, cosv, drift, salt + n, fwd, keep, tint, metal, gold, emit, edge, shade);
                snowOn = kind > 1.5 && kind < 4.5 ? 1.0 : 0.0;
            } else if (max(abs(l.x), abs(l.y)) < CORE + RING) {
                built(0.0, l, vec2(DP), 0.0, fp, cosv, drift, salt, fwd, keep, tint, metal, gold, emit, edge, shade);
            }
            float w = smoothstep(18.0, 70.0, max(fp.x, fp.y));             // blocks sink into the die's mean
            float act = 0.3 + 1.4 * hash12(die + 19.0);
            keep = mix(keep, bare ? 0.96 : 0.12, w); tint = mix(tint, vec3(1.0, 0.98, 0.96), w); metal *= 1.0 - w; edge *= 1.0 - w; shade *= 1.0 - w;
            // seen at a grazing angle the lights crowd together: the far field is a band of glow
            float band = 0.012 * min(0.05 / max(-rg.y, 0.004), 6.0);
            emit = bare ? 0.0 : mix(emit, band, w) * act;
            snowOn = mix(snowOn, bare ? 0.0 : 0.75, w);
            keep = mix(keep, 0.96, lane); metal *= 1.0 - lane; edge *= 1.0 - lane; shade *= 1.0 - lane; emit *= 1.0 - 0.5 * lane; snowOn *= 1.0 - lane;
            tint = mix(tint, vec3(1.0), lane);
            emit += vias(g + 0.5 * DP, vec2(DP), 0.7, fp, 0.6, 77.0, fwd).x * 1.5;   // a via alight at the crossings
        } else {
            Hit H = walk(gRo, rg);
            t = H.t;
            vec3 P = gRo + rg * H.t;
            float pc = pixelCone(H.t);
            vec2 fp = abs(rgt) * pc + abs(fwd) * pc / max(-rg.y, 0.02);
            gFoot = vec2(pc, pc / max(-rg.y, 0.02));
            float drift = 0.0009 * length(P.xz - gRo.xz - vec2(900.0, 2600.0));
            float salt = floor(hash12(H.die + 3.0) * 4096.0) + floor(H.id * 512.0);
            sun = lit(P + H.n * 0.05 + vec3(0.0, 0.02, 0.0), keyG);
            hgt = P.y;
            if (H.kind > 5.5) {
                side = true;
                vec3 nV = H.n; nV.xz = nV.xz * gYaw;                      // the normal, back in view space (a rotation's inverse is its transpose)
                vec3 r = reflect(rd, nV);
                float ndl = max(dot(H.n, keyG), 0.0);
                c = vec3(0.012, 0.012, 0.015) * skyLight(nV) + vec3(0.5, 0.48, 0.45) * uKeyColor * ndl * sun * 0.28 + skyDir(r) * fresnel(max(dot(-rd, nV), 0.0), 0.04) * 0.07;
                keep = 0.0; emit = 0.0;
            } else {
                float act = 0.3 + 1.4 * hash12(H.die + 19.0);
                built(H.kind, H.q, H.size, H.id, fp, cosv, drift, salt, fwd, keep, tint, metal, gold, emit, edge, shade);
                emit *= act;
                if (H.kind < 0.5) { vec2 vx = vias(P.xz + 0.5 * DP, vec2(DP), 0.7, fp, 0.6, 77.0, fwd); emit += vx.x * 1.5 + vx.y * 0.3; }   // a via alight at the crossings
                snowOn = H.kind > 1.5 && H.kind < 4.5 ? 1.0 : 0.0;
            }
        }
        tSurf = t;
        if (!side) {
            // a top, or the wafer: a mirror of the true sky, then what is built on it. Rain lays a film
            // of water over everything, which is a better mirror than any of it.
            keep = mix(keep, 0.5 + 0.5 * keep, 0.6 * uWet);
            c = sky * F * keep * mix(tint, vec3(1.0), 0.4 * uWet);
            // metal: aluminium (or gold) holding the sky less sharply, and the key light
            vec3 mc = mix(vec3(0.56, 0.58, 0.62), vec3(0.95, 0.68, 0.3), gold);
            vec3 al = mc * (skyLight(vec3(0.0, 1.0, 0.0)) * 0.1 + uKeyColor * keyG.y * sun * 0.12)
                    + mc * uKeyColor * sun * specular(vec3(0.0, 1.0, 0.0), -rg, keyG, 0.3) * 0.8;
            c = mix(c, al + sky * F * 0.5 * mc, metal);
            c *= 1.0 - 0.6 * shade * sun * (1.0 - night);                  // what stands proud lays a shadow beside it
            c *= mix(1.0, 0.75 + 0.25 * sun, 1.0 - keep);                  // in a block's shadow a mirror still mirrors; only what scatters goes dark
            c += mc * (uKeyColor * 0.3 + sky * F * 0.5) * edge * sun;      // and its edge catches the light
            // snow and frost gather on what stands up, on the metal first; the lanes stay dark
            vec3 snow = vec3(0.5, 0.55, 0.62) * (uAmbient * 1.5 + uSkyHorizon * 0.5 + uKeyColor * (0.1 + 0.35 * sun * keyG.y) + 0.05 * night);
            c = mix(c, snow, uSnowCover * snowOn * (0.55 + 0.4 * max(metal, edge)));
        }
        {
            // fog lies on the wafer, lower than the tops: the lanes become rivers of it, the dies islands
            vec3 P2 = gRo + rg * t;
            float lies = smoothstep(0.25, 0.75, fbm(P2.xz * 0.006 + 2.5 * vec2(sin(uTime * 6.2832 / 3600.0), cos(uTime * 6.2832 / 3600.0)), octaves(4)) + 0.25 * mist);
            float lie = mist * (1.0 - smoothstep(0.5, 1.9, hgt)) * (1.0 - exp(-(0.05 + 0.25 * lies) / max(-rg.y, 0.01)));
            c = mix(c, fogC * (1.04 + 1.6 * night), lie * 0.92);
            emit *= 1.0 - 0.5 * lie;
        }
        float hz = hazeW(t);
        c = mix(c, fogC, hz) + W_GOLD * emit * night * (1.0 - hz) * sqrt(1.0 - hz) * (1.0 - 0.35 * uSnowCover * snowOn);     // a light carries through haze farther than a surface does
        col = c; alpha = 1.0;
    }
    vec4 ar = arches(gRo, rg, tSurf, keyG, fogC, night);
    col = ar.rgb + col * (1.0 - ar.a); alpha = ar.a + alpha * (1.0 - ar.a);
    if (rd.y >= 0.0 && night > 0.01) {
        // where the far lights merge, a low gold haze stands over them
        vec3 g = W_GOLD * 0.014 * night * exp(-rd.y / 0.014) * (1.0 - 0.8 * max(uFog, max(uRain, uSnow)));
        col += g * (1.0 - alpha); alpha = clamp(alpha + luma(g), 0.0, 1.0);
    }
    vec4 rj = sill(uv);
    col = rj.rgb + col * (1.0 - rj.a); alpha = rj.a + alpha * (1.0 - rj.a);
    return finish(col, alpha, uv);
}
