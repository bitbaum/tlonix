// Hearth lane. A village street of plastered cottages with tiled roofs, a church at its end and hills
// behind. By day the walls have colour and the lane has shadow; after dusk the windows are lit.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float EYE = 1.7;
const vec3 HEARTH = vec3(1.5, 0.82, 0.34);
const float PLOT = 12.0;            // one house stands on each plot along the lane
const float LAST = 7.0;
const float ROOFS = 11.4;            // no house is higher, chimney and all
const vec3 CHURCH = vec3(-7.5, 0.0, 104.0);

// ---- the houses --------------------------------------------------------------------------------
// The house on plot i, on side s (-1 left, 1 right): four numbers of its own, and whether it is there.
vec4 character(float i, float s) { vec2 k = vec2(i * 7.3 + 1.7, s * 3.1 + 11.0); return vec4(hash32(k), hash12(k + 17.3)); }
bool built(float i, float s) { return s > 0.0 || (i > 1.5 && i != 4.0); }
struct House { vec3 q; vec2 size; float wall, rise; bool gable; };
// The point p in that house's own room: q.x across the ridge, q.z along it, q.y up.
House houseAt(vec3 p, float i, float s, vec4 r) {
    House h;
    float deep = 4.0 + 1.0 * r.y, wide = 4.1 + 0.8 * r.z;
    vec2 l = vec2(s * p.x - (4.7 + 1.0 * r.x + deep), p.z - (i + 0.5) * PLOT);
    h.gable = r.y > 0.42;           // the gable looks at the lane, or the eaves do
    h.q = h.gable ? vec3(l.y, p.y, l.x) : vec3(l.x, p.y, l.y);
    h.size = h.gable ? vec2(wide, deep) : vec2(deep, wide);
    h.wall = 3.1 + 2.1 * r.w; h.rise = h.size.x * (0.82 + 0.25 * r.x);
    return h;
}
// Distance, and what is there: 1 wall, 2 roof, 3 chimney.
vec2 houseMap(House h) {
    vec3 q = h.q; vec2 a = abs(q.xz);
    float slope = dot(vec2(a.x, q.y - h.wall - h.rise), normalize(vec2(h.rise, h.size.x)));
    float body = max(max(a.x - h.size.x, a.y - h.size.y), slope);
    float roof = max(abs(slope - 0.13) - 0.13, max(a.x - h.size.x - 0.5, a.y - h.size.y - 0.4));
    vec2 d = body < roof ? vec2(body, 1.0) : vec2(roof, 2.0);
    float ch = sdBox(q - vec3(h.size.x * 0.42, h.wall + h.rise * 0.85, h.size.y * 0.45), vec3(0.42, 1.5, 0.42));
    return ch < d.x ? vec2(ch, 3.0) : d;
}
float fir(vec3 p, float high, float wide) {
    float y = clamp(p.y / high, 0.0, 1.0), a = atan(p.z, p.x), layer = fract(y * 9.0 + 0.1 * sin(a * 3.0));
    float r = wide * (1.0 - y) * (0.62 + 0.38 * (1.0 - layer)) + 0.1 * sin(a * 9.0 + y * 40.0) * (1.0 - y);
    return max((length(p.xz) - r) * 0.6, p.y - high);
}
// Everything that stands: 4 fir, 5 church, 6 its roof, 7 the low wall.
vec2 scene(vec3 p) {
    float s = p.x > 0.0 ? 1.0 : -1.0, i = clamp(floor(p.z / PLOT), 0.0, LAST), l = abs(p.z - (i + 0.5) * PLOT);
    vec2 d = vec2(abs(p.x) + 4.0, 0.0);                                       // never past the other side in one step
    if (l < PLOT * 0.5) d.x = min(d.x, PLOT * 0.5 - l + 0.55);                // nor past the next plot
    d.x = max(d.x, p.y - ROOFS);                                              // above them all, only the way down to them
    if (p.y < ROOFS && built(i, s)) { vec2 h = houseMap(houseAt(p, i, s, character(i, s))); if (h.x < d.x) d = h; }
    vec3 c = p - CHURCH;
    float far = sdBox(c - vec3(-6.5, 18.0, 1.0), vec3(9.8, 18.2, 4.6));       // far from the church, the box around it is enough
    if (far > 2.0) d = far < d.x ? vec2(far, 5.0) : d;
    else {
    float tower = sdBox(c - vec3(0.0, 9.0, 0.0), vec3(2.9, 9.0, 2.9)), nave = max(sdBox(c - vec3(-8.0, 4.0, 1.0), vec3(8.0, 8.0, 4.4)), dot(vec2(abs(c.z - 1.0), c.y - 10.6), vec2(0.78, 0.62)));
    float spire = max(dot(vec2(max(abs(c.x), abs(c.z)), c.y - 36.0), normalize(vec2(17.4, 3.4))), 17.8 - c.y);
    if (min(tower, nave) < d.x) d = vec2(min(tower, nave), 5.0);
    if (spire < d.x) d = vec2(spire, 6.0);
    }
    if (p.x < 0.0 && p.z < 30.0) {
        float w = sdRoundBox(p - vec3(-4.4, 0.45, 12.0), vec3(0.3, 0.6, 11.0), 0.12);
        if (w < d.x) d = vec2(w, 7.0);
        float t = sdBox(p - vec3(-11.9, 6.8, 20.9), vec3(6.2, 6.9, 8.2));
        if (t < 0.8) t = min(fir(p - vec3(-10.5, 0.0, 21.0), 11.0, 2.7), min(fir(p - vec3(-14.5, 0.0, 25.5), 13.5, 3.1), fir(p - vec3(-7.6, 0.0, 15.5), 5.6, 1.6)));
        if (t < d.x) d = vec2(t, 4.0);
    }
    return d;
}
float map(vec3 p) { return scene(p).x; }
#include <march>

// ---- what is far -------------------------------------------------------------------------------
vec4 hills(vec3 rd) {
    vec4 acc = vec4(0.0);
    for (int k = 0; k < 3; k++) {
        float f = float(k), D = 2600.0 - 850.0 * f, X = rd.x / rd.z * D, Y = rd.y / rd.z * D + EYE;
        float ridge = (330.0 - 115.0 * f) * (0.35 + 0.95 * fbm(vec2(X * (0.0009 + 0.0004 * f) + 4.3 * f + 2.3, f), 5)) - 40.0;
        float px = D * pixelCone(1.0) * 0.8, cov = smoothstep(px, -px, Y - ridge);
        if (cov < 0.004) continue;
        float slope = fbm(vec2(X * 0.006 + 3.0, Y * 0.012 + f), 4), wood = smoothstep(0.42, 0.58, fbm(vec2(X, Y * 2.2) * 0.011 + f * 7.0, 4));
        vec3 alb = mix(vec3(0.21, 0.25, 0.1), vec3(0.05, 0.085, 0.045), wood);
        alb = mix(alb, vec3(0.7, 0.74, 0.8), max(uSnowCover * (1.0 - 0.45 * wood), smoothstep(150.0, 235.0, Y + 60.0 * slope) * 0.85 * step(f, 0.5)));
        vec3 n = normalize(vec3((slope - 0.5) * 2.4, 0.75, -0.6));
        vec3 c = alb * (skyLight(n) + uKeyColor * wrapDiffuse(n, uKeyDir, 0.2));
        c = aerial(c, rd, D, 0.00022);
        acc = vec4(mix(acc.rgb, c, cov), max(acc.a, cov));
    }
    return acc;
}

// ---- light -------------------------------------------------------------------------------------
float evening() { return smoothstep(5.0, -4.0, uSunElev); }
// The light that falls out of the windows and from the lantern beside each door, on whatever is near.
vec3 lamps(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0); float i0 = floor(p.z / PLOT);
    for (int k = -1; k <= 1; k++) for (int j = 0; j < 2; j++) {
        float i = i0 + float(k), s = j == 0 ? 1.0 : -1.0;
        if (i < 0.0 || i > LAST || !built(i, s)) continue;
        vec3 l = vec3(s * (4.45 + character(i, s).x), 2.3, (i + 0.5) * PLOT + 1.5) - p;
        float d2 = dot(l, l);
        sum += HEARTH * (0.25 + max(dot(n, l) / sqrt(d2), 0.0)) * 2.4 / (1.2 + d2) * smoothstep(PLOT * PLOT * 1.6, 20.0, d2);
    }
    return sum * evening();
}
float line(float x, float w, float px) { return smoothstep(w + px, w - px, abs(x)); }
// A wall: plaster over a stone foot, dark timber, windows with shutters, a door on the lane.
vec3 facade(vec3 p, vec3 n, vec3 rd, float t, out vec3 shine) {
    float s = p.x > 0.0 ? 1.0 : -1.0, i = clamp(floor(p.z / PLOT), 0.0, LAST);
    vec4 r = character(i, s); House h = houseAt(p, i, s, r);
    bool onLane = abs(n.x) > 0.5;
    float u = onLane ? p.z - (i + 0.5) * PLOT : abs(p.x) - 8.7, y = p.y, px = pixelCone(t) * 0.8;
    float reach = onLane ? (h.gable ? h.size.x : h.size.y) : (h.gable ? h.size.y : h.size.x);
    float hue = fract(i * 0.37 + s * 0.17 + 0.4);           // neighbours never wear the same colour
    vec3 paint = hue < 0.25 ? vec3(0.8, 0.7, 0.52) : hue < 0.5 ? vec3(0.76, 0.46, 0.18) : hue < 0.75 ? vec3(0.7, 0.35, 0.25) : vec3(0.5, 0.58, 0.55);
    vec3 shut = r.w < 0.35 ? vec3(0.08, 0.2, 0.16) : r.w < 0.7 ? vec3(0.1, 0.17, 0.28) : vec3(0.3, 0.07, 0.05);
    float worn = fbm(vec2(u * 0.7 + i * 9.0, y * 0.8) + s * 5.0, 4);
    vec3 alb = paint * (0.82 + 0.34 * worn) * mix(0.72, 1.0, smoothstep(0.4, 1.8, y));
    // stone at the foot
    vec2 b = vec2(u * 1.5 + 0.5 * mod(floor(y * 3.2), 2.0), y * 3.2);
    float stone = 0.75 + 0.5 * hash12(floor(b) + i * 3.0), joint = min(min(fract(b.x), 1.0 - fract(b.x)), min(fract(b.y), 1.0 - fract(b.y)));
    alb = mix(vec3(0.3, 0.28, 0.25) * stone * (0.6 + 0.4 * smoothstep(0.02, 0.1 + 3.0 * px, joint)), alb, smoothstep(0.85 - px, 0.85 + px, y));
    // timber: sills between the floors, posts, and the gable's braces
    float beam = max(line(y - 2.85, 0.11, px), line(y - h.wall, 0.12, px));
    if (y > 2.8 && r.x > 0.35) beam = max(beam, max(line(mod(u + 1.1, 2.2) - 1.1, 0.08, px), y > h.wall ? line(abs(u) * 0.8 - (y - h.wall), 0.09, px) : 0.0));
    beam = max(beam, line(abs(u) - reach + 0.1, 0.12, px));
    alb = mix(alb, vec3(0.075, 0.05, 0.035) * (0.8 + 0.5 * worn), beam);
    shine = vec3(0.0);
    // windows: two rows, one every 2.2 metres
    float row = y < 2.85 ? 0.0 : 1.0, cell = floor((u + 1.1) / 2.2), wx = mod(u + 1.1, 2.2) - 1.1, wy = y - (row < 0.5 ? 1.65 : 3.85);
    bool there = abs(cell * 2.2) < reach - 0.8 && (row < 0.5 || h.wall > 4.55 || (y > h.wall - 1.6 && abs(cell) < 0.5 && reach < 5.5 && h.wall + h.rise > 6.4));
    bool door = onLane && row < 0.5 && cell == 0.0;
    if (door) {
        float in1 = line(wx, 0.55, px) * step(y, 2.25);
        alb = mix(alb, vec3(0.33, 0.3, 0.27), line(wx, 0.7, px) * step(y, 2.42));
        alb = mix(alb, shut * (0.75 + 0.35 * smoothstep(0.02, 0.05, abs(fract(wx * 3.6) - 0.5))), in1);
    } else if (there) {
        float wood = line(abs(wx) - 0.74, 0.25, px) * line(wy, 0.62, px), frame = line(wx, 0.5, px) * line(wy, 0.66, px), pane = line(wx, 0.42, px) * line(wy, 0.57, px);
        alb = mix(alb, shut * (0.7 + 0.4 * step(0.3, fract(wy * 9.0))), wood);
        alb = mix(alb, vec3(0.6, 0.57, 0.5), frame);
        float bars = max(line(wx, 0.025, px), line(wy - 0.12, 0.025, px));
        pane *= 1.0 - bars * smoothstep(0.03, 0.01, px);
        float lit = step(0.3, hash12(vec2(cell + i * 13.0, row * 3.0 + s * 7.0 + (onLane ? 0.0 : 29.0)))) * evening();
        vec3 glass = skyDir(reflect(rd, n)) * (0.2 + 0.5 * fresnel(dot(-rd, n), 0.05)) + vec3(0.004);
        float curtain = 0.6 + 0.4 * smoothstep(0.1, 0.4, abs(wx)) - 0.25 * smoothstep(0.0, 0.5, wy);
        alb *= 1.0 - pane;
        shine = pane * mix(glass, HEARTH * curtain * (0.95 + 0.05 * sin(uTime * 0.7 + cell * 4.0 + i)), lit);
    }
    // the lantern beside the door
    if (onLane) { float lamp = length(vec2(u - 1.0, y - 2.3)); alb *= 1.0 - line(lamp, 0.13, px); shine += HEARTH * line(lamp, 0.12, px) * 1.6 * evening(); }
    return alb;
}
// What a ray meets, before any light: its colour, which way it faces, what shines by itself, how glossy it is,
// and how much of a mirror, which way that faces.
struct Surface { vec3 alb, n, shine; float gloss, mirror; vec3 mn; };
Surface thingAt(vec3 p, vec3 rd, float t) {
    float what = scene(p).y;
    vec3 n = wNormal(p, max(0.004, 0.0008 * t)), alb = vec3(0.4), shine = vec3(0.0);
    float gloss = 0.0;
    if (what < 1.5) alb = facade(p, n, rd, t, shine);
    else if (what < 2.5) {
        float s = p.x > 0.0 ? 1.0 : -1.0, i = clamp(floor(p.z / PLOT), 0.0, LAST), h = hash12(vec2(i * 5.0, s * 9.0 + 2.0));
        House ho = houseAt(p, i, s, character(i, s));
        vec2 b = vec2(ho.q.z * 3.2, p.y * 4.4); b.x += 0.5 * mod(floor(b.y), 2.0);
        float seen = smoothstep(0.25, 0.05, pixelCone(t) * 4.0), row = fract(b.y);
        vec3 tile = h < 0.62 ? vec3(0.42, 0.17, 0.095) : vec3(0.17, 0.18, 0.21);
        alb = tile * (0.72 + 0.5 * hash12(floor(b) + i)) * (0.8 + 0.4 * fbm(b * 0.13 + i, 3)) * mix(1.0, 0.55 + 0.6 * row, seen);
        gloss = 0.06 + 0.3 * uWet;
    } else if (what < 3.5) alb = vec3(0.34, 0.2, 0.15) * (0.75 + 0.5 * hash12(floor(vec2(p.x + p.z, p.y) * vec2(4.0, 8.0))));
    else if (what < 4.5) alb = vec3(0.045, 0.085, 0.045) * (0.6 + 0.9 * vnoise(p.xy * 5.0 + p.z * 3.0));
    else if (what < 5.5) {
        alb = vec3(0.62, 0.57, 0.48) * (0.8 + 0.35 * fbm(p.xy * vec2(0.8, 0.5), 4));
        vec3 c = p - CHURCH; float bell = max(line(c.x, 0.7, 0.05), 0.0) * line(c.y - 15.0, 1.3, 0.05) * step(n.z, -0.5);
        alb *= 1.0 - 0.9 * bell; shine = HEARTH * 0.5 * bell * evening();
    } else if (what < 6.5) alb = vec3(0.13, 0.21, 0.19) * (0.8 + 0.4 * vnoise(p.xy * vec2(1.0, 3.0)));
    else alb = vec3(0.33, 0.31, 0.28) * (0.55 + 0.7 * vnoise(vec2(p.z * 2.4, p.y * 4.0 + p.x * 3.0))) * (0.75 + 0.4 * vnoise(p.zx * vec2(7.0, 9.0) + p.y * 8.0));
    return Surface(alb, n, shine, gloss, 0.0, n);
}

// Smoke from three chimneys, leaning with the wind.
vec4 smoke(vec3 rd, float far) {
    vec4 acc = vec4(0.0);
    for (int k = 0; k < 3; k++) {
        float i = 1.0 + 2.0 * float(k); vec4 r = character(i, 1.0); House h = houseAt(vec3(0.0), i, 1.0, r);
        float a = h.size.x * 0.42, b = h.size.y * 0.45, mid = 4.7 + r.x + 4.0 + r.y;
        vec3 at = vec3(mid + (h.gable ? b : a), h.wall + h.rise * 0.85 + 1.5, (i + 0.5) * PLOT + (h.gable ? a : b));
        float D = at.z / rd.z; if (D > far) continue;
        vec2 q = rd.xy * D + vec2(0.0, EYE) - at.xy; if (q.y < 0.0 || q.y > 16.0) continue;
        q.x -= (0.12 + 1.5 * uWind.x) * pow(q.y, 1.25) * 0.4 + 0.25 * sin(q.y * 0.7 - uTime * 0.35 + i);
        float w = 0.28 + 0.13 * q.y, body = exp(-q.x * q.x / (w * w)) * smoothstep(16.0, 2.0, q.y) * smoothstep(0.0, 0.5, q.y);
        float d = body * smoothstep(0.2, 0.75, fbm(q * vec2(0.9, 0.55) + vec2(i * 3.0, -uTime * 0.22), 4)) * 0.55;
        vec3 c = 0.72 * (uAmbient * 1.4 + uKeyColor * 0.45) + HEARTH * 0.04 * evening() * smoothstep(3.0, 0.0, q.y);
        acc = wOver(acc, vec4(c, d));
    }
    return acc;
}

Surface groundAt(vec3 p, vec3 rd, float t) {
    float px = pixelCone(t), way = p.x - 0.9 * sin(p.z * 0.06), lane = smoothstep(3.7, 3.4, abs(way) + 0.35 * vnoise(p.xz * 1.3));
    // setts: each its own stone
    vec2 q = vec2(way * 3.1, p.z * 3.6 + 0.06 * way * way); q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = fract(q) - 0.5; float own = hash12(floor(q)), dome = 1.0 - smoothstep(0.28, 0.5, max(abs(f.x), abs(f.y))), seen = smoothstep(0.12, 0.02, px);
    vec3 sett = vec3(0.27, 0.255, 0.24) * mix(vec3(1.0), vec3((0.65 + 0.7 * own) * (0.35 + 0.65 * dome)), seen);
    vec3 grass = mix(vec3(0.1, 0.15, 0.045), vec3(0.2, 0.2, 0.075), fbm(p.xz * 1.7, 3)) * (0.75 + 0.5 * vnoise(p.xz * 9.0));
    vec3 n = normalize(vec3(-f.x * 0.45 * dome * seen * lane, 1.0, -f.y * 0.45 * dome * seen * lane));
    float snow = uSnowCover * (1.0 - 0.5 * lane);
    vec3 alb = mix(mix(grass, sett, lane), vec3(0.78, 0.82, 0.88), snow);
    // the stones are worn smooth, and wet they are mirrors
    vec3 mn = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.55 + 0.4 * uWet));
    float wet = lane * (0.1 + 0.75 * uWet) * (1.0 - snow) * (0.08 + fresnel(dot(-rd, n), 0.04));
    if (uWet > 0.2) return Surface(alb, n, vec3(0.0), 0.0, t < 60.0 ? wet : 0.0, mn);
    vec3 R = reflect(rd, mn); R.y = abs(R.y) + 0.001;
    return Surface(alb * (1.0 - wet), n, skyDir(R) * wet * 0.8, 0.0, 0.0, mn);
}
vec4 behind(vec3 rd, float eye) { return rd.y < 0.0 ? vec4(0.0) : hills(rd); }

const vec3 RO = vec3(-0.5, EYE, 0.0), BOUNCE = vec3(0.42, 0.31, 0.2);
const float FAR = 135.0, TOP = 36.2, CARE = 0.92, AIR = 0.0016;

// Twice along the ray at most: what is seen, and, where the ground is wet, what stands in it upside down. Each
// time one search, one shadow and one shade, whatever is met: that is what keeps this cheap.
// What stands in the frame does not move: this is worked out once (march.glsl, wKeep).
vec2 seek(vec3 ro, vec3 rd, bool seen) {
    float reach = (rd.y > 1e-4 ? TOP - ro.y : -ro.y) / (abs(rd.y) < 1e-4 ? 1e-6 * sign(rd.y) - 1e-9 : rd.y);      // nothing stands higher than TOP, or under the ground
    return wTrace(ro, rd, seen ? 0.4 : 0.05, min(reach < 0.0 ? 1e6 : reach, seen ? FAR : 0.7 * FAR), seen ? 90 : 42, CARE);
}
vec4 keep(vec2 uv) {
    vec3 rd = camRay(uv); vec2 hit = seek(RO, rd, true); float ground = rd.y < -1e-4 ? RO.y / -rd.y : 1e6;
    bool thing = hit.x > 0.0 && (hit.y > 0.5 || ground > 1e5); float t = thing ? hit.x : ground;
    vec3 p = RO + rd * t;
    return wKeep(hit, t > 1e5 ? 1.0 : wAO(p, thing ? wNormal(p, max(0.005, 0.0009 * t)) : vec3(0.0, 1.0, 0.0), 2.2));
}
vec4 world(vec2 uv) {
    vec3 rd0 = camRay(uv), rd = rd0, ro = RO, sum = vec3(0.0); vec2 hit; float open; bool kept = wKept(uv, hit, open);
    float share = 1.0, alpha = 0.0, first = 0.0; bool night = luma(uKeyColor) < 0.004;
    for (int turn = 0; turn < 2; turn++) {
        bool seen = turn == 0;
        float ground = rd.y < -1e-4 ? ro.y / -rd.y : 1e6;
        kept = kept && seen;
        if (!kept) hit = seek(ro, rd, seen);
        bool thing = hit.x > 0.0 && (hit.y > 0.5 || ground > 1e5);
        float t = thing ? hit.x : ground, cov = thing ? hit.y : step(ground, 1e5);
        vec4 back = cov < 1.0 ? behind(rd, ro.y) : vec4(0.0);                  // what is far only where it can be seen
        if (!seen) back = vec4(wOver(back, vec4(skyDir(rd), 1.0)).rgb, 1.0);
        vec3 col = vec3(0.0); float wet = 0.0; Surface s;
        if (cov > 0.0) {
            vec3 p = ro + rd * t;
            if (thing) s = thingAt(p, rd, t); else s = groundAt(p, rd, t);
            vec3 o = p + s.n * 0.06; float up = smoothstep(0.35, 0.8, s.n.y);
            if (thing) s.alb = mix(s.alb, vec3(0.8, 0.83, 0.88), uSnowCover * up * 0.95);
            float ao = (kept ? open : wAO(p, s.n, 2.2)) * (thing ? mix(0.6, 1.0, smoothstep(0.0, 1.8, p.y)) : 1.0);
            float face = max(dot(s.n, uKeyDir), 0.0), sh = uTier > 0.5 && face > 0.0 && !night ? wShadowFar(o, uKeyDir, TOP, 90.0, 14.0, seen ? 24 : 9) : 1.0;
            vec3 bounce = BOUNCE * uKeyColor * max(uKeyDir.y, 0.0) * max(0.0, 0.62 - 0.5 * s.n.y) * exp(-p.y * 0.05);
            col = s.alb * (skyLight(s.n) * 1.12 * ao + bounce * ao + uKeyColor * face * sh + lamps(p, s.n) * mix(ao, 1.0, 0.4)) + s.shine;
            if (s.gloss > 0.0) col += uKeyColor * specular(s.n, -rd, uKeyDir, 0.4) * s.gloss * sh;
            wet = seen && !thing ? s.mirror : 0.0;
            if (seen) { first = t; col = mix(col, fogColor(rd) * 0.8, thing ? 0.0 : smoothstep(110.0, 400.0, t)); }
            else col = aerial(col, rd, t, AIR);
            if (wet > 0.02) { sum = col * (1.0 - wet); share = wet; alpha = 1.0; ro = p + vec3(0.0, 0.03, 0.0); rd = reflect(rd, s.mn); rd.y = abs(rd.y) + 0.0008; rd = normalize(rd); continue; }
        }
        if (seen) {
            if (cov > 0.0) col = aerial(col, rd, t, AIR);
            vec4 all = wOver(vec4(col, cov), back);
            sum = all.rgb; alpha = all.a;
        } else sum = aerial(sum + share * mix(back.rgb, col, cov), rd0, first, AIR);
        break;
    }
    vec4 sm = smoke(rd0, first > 0.0 ? first : 1e6), all = wOver(sm, vec4(sum, alpha));
    return finish(all.rgb, all.a, uv);
}
