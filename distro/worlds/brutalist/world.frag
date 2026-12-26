// Rain quarter. A square of raw concrete: a stepped tower with deep balconies, slabs behind it, a bridge
// between them, and a basin of black water that holds it all, and the sky, upside down.
#include <noise>
#include <sdf>
#include <land>
#include <post>

const float EYE = 1.75;
const vec3 WARM = vec3(1.45, 0.86, 0.4);
const vec3 COOL = vec3(0.6, 0.82, 1.15);
const vec4 BASIN = vec4(-15.0, 10.0, 8.6, 33.0);        // x from, x to, z from, z to

// ---- what stands -------------------------------------------------------------------------------
// A block with deep bays in it: b its half size, bay (wide, high, deep). Its floors count from the ground.
float block(vec3 p, vec3 b, vec3 bay) {
    float d = sdBox(p - vec3(0.0, b.y, 0.0), b);
    if (d > 1.0) return d;
    vec2 out2 = abs(p.xz) - b.xz;
    bool side = out2.x > out2.y;
    float u = side ? p.z : p.x, edge = side ? b.z : b.x, in1 = -(side ? out2.x : out2.y);
    vec2 c = vec2(mod(u + bay.x * 0.5, bay.x) - bay.x * 0.5, mod(p.y, bay.y) - bay.y * 0.5);
    float hole = max(abs(c.x) - bay.x * 0.42, abs(c.y) - bay.y * 0.36);
    hole = max(hole, max(abs(u) - edge + 0.7, max(bay.y - p.y, p.y - 2.0 * b.y + 0.9)));
    return max(d, -max(hole, in1 - bay.z));
}
const vec3 TOWER = vec3(16.5, 0.0, 50.0);
float tower(vec3 p) {
    vec3 q = p - TOWER;
    float d = sdBox(q - vec3(2.1, 22.3, 0.5), vec3(12.0, 22.4, 7.1));         // far from it all, one box is enough
    if (d > 1.5) return d;
    d = block(q, vec3(6.0, 16.0, 6.0), vec3(4.0, 3.2, 1.7));
    d = min(d, block(q - vec3(1.2, 0.0, 2.2), vec3(4.0, 21.0, 4.0), vec3(2.0, 3.2, 0.9)));
    d = min(d, block(q - vec3(8.0, 0.0, 1.5), vec3(6.0, 9.6, 6.0), vec3(4.0, 3.2, 1.7)));
    // the stair, a drum with a slit; and on the roof what every such roof carries
    vec3 s = q - vec3(-7.6, 0.0, 0.4); float drum = max(length(s.xz) - 2.1, s.y - 37.0);
    drum = max(drum, -max(abs(s.x) - 0.35, max(s.z + 1.0, 3.0 - s.y)));
    d = min(d, drum);
    return min(d, sdBox(q - vec3(1.6, 43.0, 2.4), vec3(2.2, 1.5, 2.2)));
}
float bridge(vec3 p) {
    float far = sdBox(p - vec3(-17.0, 5.4, 58.0), vec3(27.0, 5.6, 3.6));
    if (far > 1.0) return far;
    float deck = sdBox(p - vec3(-17.0, 9.4, 58.0), vec3(27.0, 1.5, 2.0));
    vec2 c = vec2(mod(p.x + 1.5, 3.0) - 1.5, p.y - 9.7);
    deck = max(deck, -max(max(abs(c.x) - 1.2, abs(c.y) - 0.62), 0.4 - abs(p.z - 58.0)));
    float x = p.x + 11.5; x -= 19.0 * clamp(floor(x / 19.0 + 0.5), -1.0, 0.0);      // it stands on two walls, wider at the foot
    float pier = max(max(abs(x) - 0.55, (abs(p.z - 58.0) - 3.4 + 0.2 * p.y) * 0.98), p.y - 8.0);
    return min(deck, pier);
}
// 1 concrete, 2 the kerb of the basin and the benches, 3 lamp posts
vec2 scene(vec3 p) {
    vec2 d = vec2(tower(p), 1.0);
    d.x = min(d.x, bridge(p));
    d.x = min(d.x, block(p - vec3(-31.0, 0.0, 92.0), vec3(8.0, 19.2, 6.0), vec3(4.0, 3.2, 1.6)));
    d.x = min(d.x, block(p - vec3(-10.0, 0.0, 150.0), vec3(13.0, 11.2, 7.0), vec3(4.0, 3.2, 1.6)));
    d.x = min(d.x, block(p - vec3(46.0, 0.0, 118.0), vec3(12.0, 25.6, 8.0), vec3(4.0, 3.2, 1.6)));
    vec2 mid = 0.5 * (BASIN.xz + BASIN.yw), half2 = 0.5 * (BASIN.yw - BASIN.xz);
    vec2 e = abs(p.xz - mid) - half2;
    float rim = max(abs(max(e.x, e.y) - 0.3) - 0.3, p.y - 0.28);
    rim = min(rim, sdRoundBox(p - vec3(13.4, 0.3, 21.0), vec3(0.45, 0.28, 3.6), 0.04));
    if (rim < d.x) d = vec2(rim, 2.0);
    vec3 l = p - vec3(11.6, 0.0, 0.0); l.z -= 14.0 * clamp(floor(l.z / 14.0 + 0.5), 1.0, 2.0);
    float post = min(max(length(l.xz) - 0.07, l.y - 5.2), sdBox(l - vec3(-0.7, 5.2, 0.0), vec3(0.9, 0.06, 0.16)));
    if (post < d.x) d = vec2(post, 3.0);
    return d;
}
float map(vec3 p) { return scene(p).x; }
#include <march>

float evening() { return smoothstep(5.0, -4.0, uSunElev); }
vec3 lamps(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    for (int k = 1; k <= 2; k++) { vec3 l = vec3(10.4, 5.0, 14.0 * float(k)) - p; float d2 = dot(l, l); sum += WARM * max(0.15 + dot(n, l) / sqrt(d2), 0.0) * 6.0 / (4.0 + d2); }
    return sum * evening();
}
// Raw concrete: the boards it was cast in, the holes of the ties, and what fifty winters ran down it.
vec3 concrete(vec3 p, vec3 n, float t) {
    float px = pixelCone(t), u = abs(n.x) > 0.5 ? p.z : p.x;
    vec2 q = abs(n.y) > 0.5 ? p.xz : vec2(u, p.y);
    float boards = hash11(floor(q.y * 5.0) + 3.0), joint = smoothstep(0.0, 0.12, abs(fract(q.y * 5.0) - 0.5) * -1.0 + 0.5);
    float cloudy = fbm(q * 0.23 + 7.0, 5), runs = fbm(vec2(q.x * 1.7, q.y * 0.09) + 3.0, 5), near = smoothstep(0.12, 0.02, px);
    vec3 c = mix(vec3(0.42, 0.395, 0.36), vec3(0.54, 0.51, 0.46), cloudy);
    c *= mix(1.0, (0.9 + 0.2 * boards) * (0.82 + 0.18 * joint), near);
    c *= 1.0 - 0.42 * smoothstep(0.48, 0.75, runs) * (1.0 - abs(n.y));
    vec2 tie = vec2(mod(q.x, 1.33) - 0.66, mod(q.y, 1.6) - 0.8);
    c *= 1.0 - 0.55 * near * smoothstep(0.055, 0.035, length(tie)) * (1.0 - abs(n.y));
    return c * (1.0 - 0.38 * uWet);
}
// Is p on the glass at the back of a bay of this block (as `block` cuts them)?
bool glazed(vec3 p, vec3 b, vec3 bay) {
    vec2 o = abs(p.xz) - b.xz; float in1 = -max(o.x, o.y);
    return in1 > bay.z - 0.06 && in1 < bay.z + 0.06 && p.y > bay.y && p.y < 2.0 * b.y - 0.9 && abs(mod(p.y, bay.y) - 0.5 * bay.y) < bay.y * 0.35;
}
// What a ray meets, before any light: its colour, which way it faces, what shines by itself, how glossy it is,
// and how much of a mirror, which way that faces.
struct Surface { vec3 alb, n, shine; float gloss, mirror; vec3 mn; };
Surface thingAt(vec3 p, vec3 rd, float t) {
    vec3 n = wNormal(p, max(0.006, 0.0009 * t)), q = p - TOWER; float what = scene(p).y;
    vec3 alb = concrete(p, n, t), shine = vec3(0.0), bay = vec3(4.0, 3.2, 1.7);
    if (what < 1.5 && abs(n.y) < 0.4 && (glazed(q, vec3(6.0, 16.0, 6.0), bay) || glazed(q - vec3(1.2, 0.0, 2.2), vec3(4.0, 21.0, 4.0), vec3(2.0, 3.2, 0.9)) || glazed(q - vec3(8.0, 0.0, 1.5), vec3(6.0, 9.6, 6.0), bay)
        || glazed(p - vec3(-31.0, 0.0, 92.0), vec3(8.0, 19.2, 6.0), vec3(4.0, 3.2, 1.6)) || glazed(p - vec3(-10.0, 0.0, 150.0), vec3(13.0, 11.2, 7.0), vec3(4.0, 3.2, 1.6)) || glazed(p - vec3(46.0, 0.0, 118.0), vec3(12.0, 25.6, 8.0), vec3(4.0, 3.2, 1.6)))) {
        // behind some of it somebody is up
        float side = abs(n.x) > 0.5 ? p.z : p.x, fy = fract(p.y / 3.2);
        float k = hash12(vec2(floor(side / 2.0), floor(p.y / 3.2)) + floor(p.z * 0.05) * 17.0 + abs(n.x) * 31.0), mull = smoothstep(0.06, 0.09, 0.5 - abs(fract(side) - 0.5));
        vec3 room = (k > 0.955 ? COOL : WARM) * (0.35 + 0.65 * fract(k * 37.0)) * (0.65 + 0.35 * smoothstep(0.75, 0.3, fy));
        vec3 glass = skyDir(reflect(rd, n)) * (0.1 + 0.6 * fresnel(dot(-rd, n), 0.05));
        alb = vec3(0.04); shine = mull * mix(glass, room, step(0.66, k) * evening());
    }
    if (what > 2.5) { alb = vec3(0.05); shine = WARM * 3.0 * step(n.y, -0.5) * step(p.x, 11.0) * evening(); }
    return Surface(alb, n, shine, 0.0, 0.0, n);
}
Surface groundAt(vec3 p, vec3 rd, float t) {
    vec3 up = vec3(0.0, 1.0, 0.0); float px = pixelCone(t), F = fresnel(-rd.y, 0.03);
    if (p.x > BASIN.x && p.x < BASIN.y && p.z > BASIN.z && p.z < BASIN.w) {
        vec2 rip = vec2(gnoise(p.xz * 1.3 + uTime * 0.09), gnoise(p.xz * 1.3 + vec2(6.3, -uTime * 0.07)));
        vec2 fine = vec2(gnoise(p.xz * 5.0 - uTime * 0.3), gnoise(p.xz * 5.0 + vec2(3.7, uTime * 0.35)));
        vec2 sl = rip * (0.004 + 0.03 * length(uWind)) + fine * (0.0015 + 0.02 * uRain);
        return Surface(mix(vec3(0.03, 0.036, 0.038), vec3(0.7, 0.74, 0.8), uSnowCover * 0.4), up, vec3(0.0), 0.0, (0.32 + 0.68 * F) * (1.0 - 0.4 * uSnowCover), normalize(vec3(sl.x, 1.0, sl.y)));
    }
    // paving: slabs of two sizes, damp in the joints
    vec2 q = p.xz / vec2(1.8, 1.2); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = abs(fract(q) - 0.5);
    float own = hash12(floor(q)), joint = smoothstep(0.5, 0.485 - px * 0.6, max(f.x, f.y)), stain = fbm(p.xz * 0.45, 4);
    vec3 alb = vec3(0.34, 0.325, 0.3) * mix(1.0, 0.8 + 0.4 * own, smoothstep(0.5, 0.1, px)) * (0.65 + 0.6 * stain) * mix(1.0, 0.45 + 0.55 * joint, smoothstep(0.3, 0.05, px)) * (1.0 - 0.45 * uWet);
    alb = mix(alb, vec3(0.8, 0.83, 0.88), uSnowCover * 0.92);
    float wet = clamp(smoothstep(0.52, 0.64, stain) * 0.35 + uWet, 0.0, 1.0) * (1.0 - uSnowCover) * joint * mix(smoothstep(80.0, 30.0, t), 1.0, 0.6 * uWet);
    return Surface(alb, up, vec3(0.0), 0.0, wet * (0.1 + 0.9 * F), normalize(vec3(gnoise(p.xz * 3.0) * 0.012, 1.0, gnoise(p.xz * 3.0 + 5.0) * 0.012)));
}
vec4 behind(vec3 rd, float eye) { return rd.y < 0.0 ? vec4(0.0) : wFarLand(rd, eye, 1500.0, 95.0, vec3(0.1, 0.12, 0.08), 0.0006); }

const vec3 RO = vec3(0.0, EYE, 0.0), BOUNCE = vec3(0.18, 0.16, 0.14);
const float FAR = 190.0, TOP = 52.0, CARE = 0.9, AIR = 0.0011;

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
    // the lamps' own glow in damp air
    vec3 glow = vec3(0.0); float damp = max(uFog, uRain * 0.6);
    for (int k = 1; k <= 2; k++) { float d = length(rd0 - normalize(vec3(10.4, 5.1 - EYE, 14.0 * float(k)))); glow += WARM * exp(-d / (0.018 + 0.04 * damp)) * (0.1 + 0.3 * damp); }
    glow *= evening();
    float a = clamp(alpha + luma(glow), 0.0, 1.0);
    return finish(a > 0.001 ? (sum * alpha + glow) / a : vec3(0.0), a, uv);
}
