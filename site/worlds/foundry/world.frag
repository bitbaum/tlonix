// The steam works. A brick yard with bottle kilns, a hall under a saw-tooth roof and chimneys that
// breathe steam into the sky; rails run through the puddles, and after dark one lamp burns.
#include <noise>
#include <sdf>
#include <land>
#include <post>

const float EYE = 1.8;
const vec3 LAMP = vec3(1.5, 0.92, 0.42);
const vec3 FURNACE = vec3(1.5, 0.5, 0.14);
const vec3 LAMP_AT = vec3(-4.6, 5.6, 21.0);
const float HALL_Z = 46.0;

// ---- what stands -------------------------------------------------------------------------------
float stackHigh(float i) { return i < 0.5 ? 40.0 : i < 1.5 ? 47.0 : 34.0; }
vec3 stackAt(float i) { return i < 0.5 ? vec3(4.0, 0.0, 78.0) : i < 1.5 ? vec3(15.5, 0.0, 86.0) : vec3(37.0, 0.0, 74.0); }
float stack(vec3 p, float i) {
    float high = stackHigh(i); vec3 q = p - stackAt(i);
    float r = length(q.xz), w = 2.5 - 1.15 * clamp(q.y / high, 0.0, 1.0);
    float crown = 0.3 * smoothstep(0.9, 0.6, abs(q.y - high + 1.3)) + 0.14 * smoothstep(0.35, 0.2, abs(q.y - high * 0.72));
    return max((r - w - crown) * 0.95, q.y - high);
}
float kiln(vec3 p, vec3 at, float k) {
    vec3 q = (p - at) / k; float y = clamp(q.y, 0.0, 17.0);
    float w = mix(4.6, 1.35, smoothstep(3.0, 14.0, y)) + 0.25 * smoothstep(0.5, 0.2, abs(y - 3.2)) + 0.22 * smoothstep(0.6, 0.3, abs(y - 16.4));
    float d = max((length(q.xz) - w) * 0.86, q.y - 17.0);
    float door = max(max(abs(q.x) - 0.9, q.z), max(q.y - 2.4, 0.0) + length(vec2(q.x, max(q.y - 1.6, 0.0))) - 0.95);
    return max(d, -door) * k;
}
// 1 brick wall, 2 roof, 3 round brick (stacks, kilns), 4 iron. Each group stands in a box; far from the box, the box is enough.
vec2 scene(vec3 p) {
    vec2 d = vec2(min(stack(p, 0.0), min(stack(p, 1.0), stack(p, 2.0))), 3.0);
    float near = sdBox(p - vec3(-17.0, 8.6, 56.0), vec3(13.5, 10.4, 16.5));
    if (near < 1.0) near = min(kiln(p, vec3(-15.5, 0.0, 47.0), 1.0), min(kiln(p, vec3(-24.5, 0.0, 58.0), 1.12), kiln(p, vec3(-9.0, 0.0, 66.0), 0.95)));
    d.x = min(d.x, near);
    // the hall: bays of seven metres, each under one tooth
    vec3 h = p - vec3(24.0, 0.0, HALL_Z + 14.0); near = sdBox(h - vec3(0.0, 6.2, 0.0), vec3(21.0, 6.2, 14.3));
    if (near > 1.0) { if (near < d.x) d = vec2(near, 1.0); }
    else {
        float wall = sdBox(h - vec3(0.0, 4.2, 0.0), vec3(21.0, 4.2, 14.0));
        if (wall < 0.5) {
            // tall arched windows, set back in the wall
            float u = abs(h.z) - 14.0 > abs(h.x) - 21.0 ? h.x : h.z, in1 = -max(abs(h.x) - 21.0, abs(h.z) - 14.0), c = mod(u, 3.5) - 1.75;
            float arch = max(max(abs(c) - 1.05, 1.3 - p.y), length(vec2(c, max(p.y - 5.2, 0.0))) - 1.05);
            wall = max(wall, -max(arch, in1 - 0.45));
        }
        if (wall < d.x) d = vec2(wall, 1.0);
        float lx = mod(h.x + 21.0, 7.0) - 3.5;
        float tooth = 0.9 * max(max(dot(vec2(lx + 3.5, p.y - 8.6), vec2(-0.437, 0.9)), 8.3 - p.y), max(abs(h.x) - 21.0, abs(h.z) - 14.2));
        if (tooth < d.x) d = vec2(tooth, 2.0);
    }
    // the engine house in front of it, gable to the yard
    vec3 e = p - vec3(15.0, 0.0, 41.0); float house = max(sdBox(e - vec3(0.0, 5.0, 0.0), vec3(3.6, 5.0, 5.0)), dot(vec2(abs(e.x), e.y - 9.6), vec2(0.6, 0.8)));
    if (house < 0.5 && e.z < -4.0) {
        float c = abs(e.x) - 1.55, arch = max(max(abs(c) - 0.62, 1.4 - p.y), length(vec2(c, max(p.y - 4.4, 0.0))) - 0.62);
        house = max(house, -max(arch, e.z + 4.6));
    }
    if (house < d.x) d = vec2(house, 1.0);
    // the pipe that crosses the yard on trestles
    vec3 q = p - vec3(-4.0, 4.2, 52.0); float pipe = sdBox(q, vec3(16.6, 4.3, 1.8));
    if (pipe < 1.0) {
        pipe = max(min(length(q.yz - vec2(3.0, 0.0)) - 0.55, length(q.yz - vec2(3.9, -0.6)) - 0.22), abs(q.x) - 16.5);
        float cx = mod(p.x + 3.5, 7.0) - 3.5;
        pipe = min(pipe, max(max(abs(abs(q.z) - 1.5 + 0.17 * p.y) - 0.13, abs(cx) - 0.13), max(p.y - 7.0, abs(q.x) - 16.0)));
    }
    // the lamp on its post
    vec3 l = p - vec3(LAMP_AT.x, 0.0, LAMP_AT.z); float lamp = length(l.xz - vec2(0.45, 0.0)) - 1.2;
    if (lamp < 0.5) {
        lamp = min(max(length(l.xz) - 0.075, l.y - 6.0), sdCapsule(l, vec3(0.0, 6.0, 0.0), vec3(0.9, 5.9, 0.0), 0.05));
        lamp = min(lamp, sdCylinder(l - vec3(0.9, 5.75, 0.0), 0.36 - 0.6 * clamp(l.y - 5.65, 0.0, 0.3), 0.13));
    }
    pipe = min(pipe, lamp);
    return pipe < d.x ? vec2(pipe, 4.0) : d;
}
float map(vec3 p) { return scene(p).x; }
#include <march>

float evening() { return smoothstep(5.0, -4.0, uSunElev); }
vec3 lamps(vec3 p, vec3 n) {
    vec3 l = LAMP_AT + vec3(0.9, -0.1, 0.0) - p; float d2 = dot(l, l);
    vec3 sum = LAMP * max(0.12 + dot(n, l) / sqrt(d2), 0.0) * 20.0 / (6.0 + d2);
    // and what falls out of the hall's windows onto the yard
    float k = max(HALL_Z - p.z, 0.0); sum += FURNACE * 0.9 * exp(-k * 0.16) * smoothstep(0.0, 7.0, p.x) * (0.35 + 0.65 * max(n.y, 0.0)) * smoothstep(7.0, 0.0, p.y);
    return sum * evening();
}
vec3 bricks(vec2 q, float px) {
    q *= vec2(4.0, 12.0); q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 f = abs(fract(q) - 0.5); float near = smoothstep(0.06, 0.012, px), own = hash12(floor(q));
    float mortar = max(smoothstep(0.44, 0.49, f.x), smoothstep(0.36, 0.47, f.y));
    vec3 c = mix(vec3(0.29, 0.135, 0.095), vec3(0.43, 0.235, 0.155), mix(0.5, own, near));
    c = mix(c, vec3(0.2, 0.09, 0.075), near * step(0.88, own));
    return mix(c, vec3(0.42, 0.385, 0.34), mortar * near * 0.75 + (1.0 - near) * 0.16);
}
// What a ray meets, before any light: its colour, which way it faces, what shines by itself, how glossy it is,
// and how much of a mirror, which way that faces.
struct Surface { vec3 alb, n, shine; float gloss, mirror; vec3 mn; };
Surface thingAt(vec3 p, vec3 rd, float t) {
    vec3 n = wNormal(p, max(0.006, 0.0009 * t)); float what = scene(p).y, px = pixelCone(t), gloss = 0.0;
    vec3 alb, shine = vec3(0.0);
    if (what < 1.5) {
        vec2 q = vec2(abs(n.x) > 0.6 ? p.z : p.x, p.y);
        alb = bricks(q, px) * (0.7 + 0.5 * fbm(q * 0.35, 4)) * mix(0.65, 1.0, smoothstep(0.0, 1.6, p.y));
        alb = mix(alb, vec3(0.44, 0.4, 0.34), smoothstep(0.16, 0.1, abs(p.y - 7.7)) * 0.8);
        // glass: iron bars, some panes gone
        float deep = p.z > 43.0 ? p.z - HALL_Z : p.z - 36.0;
        if (n.z < -0.6 && deep > 0.25 && p.y > 1.3) {
            vec2 b = vec2(p.x, p.y) * vec2(2.0, 1.7), f = abs(fract(b) - 0.5); float bar = smoothstep(0.42 - px * 2.0, 0.45, max(f.x, f.y)), k = hash12(floor(b));
            vec3 glass = skyDir(reflect(rd, normalize(n + 0.05 * vec3(k - 0.5, fract(k * 9.0) - 0.5, 0.0)))) * (0.12 + 0.7 * fresnel(dot(-rd, n), 0.05)) * step(0.12, k);
            vec3 fire = mix(FURNACE, LAMP, smoothstep(1.5, 5.5, p.y)) * (0.45 + 0.35 * vnoise(vec2(p.x * 0.5, uTime * 0.6)) + 0.3 * k);
            alb = vec3(0.03); shine = (1.0 - bar) * mix(glass, fire, evening() * step(0.1, k));
        }
    } else if (what < 2.5) {
        float seam = smoothstep(0.42, 0.48, abs(fract(p.z * 0.8) - 0.5));
        alb = vec3(0.21, 0.22, 0.235) * (0.7 + 0.5 * fbm(p.xz * vec2(0.5, 1.6), 4)) * (1.0 - 0.35 * seam * smoothstep(0.3, 0.05, px));
        alb = mix(alb, vec3(0.32, 0.14, 0.06), 0.65 * smoothstep(0.52, 0.72, fbm(p.xz * vec2(0.35, 1.1) + 4.0, 4)));
        if (n.x > 0.7) { shine = skyDir(reflect(rd, n)) * 0.35 + LAMP * 0.3 * evening(); alb *= 0.3; }
        gloss = 0.1;
    } else if (what < 3.5) {
        // round brick: courses run round it; soot from the top
        vec3 c = p.x < -4.0 ? (p.z > 62.0 ? vec3(-9.0, 0.0, 66.0) : p.x < -19.9 ? vec3(-24.5, 0.0, 58.0) : vec3(-15.5, 0.0, 47.0)) : p.x < 9.0 ? stackAt(0.0) : p.x < 25.0 ? stackAt(1.0) : stackAt(2.0);
        float a = atan(p.x - c.x, c.z - p.z), high = p.x < -4.0 ? 17.0 : p.x < 9.0 ? 40.0 : p.x < 25.0 ? 47.0 : 34.0;
        alb = bricks(vec2(a * 2.6, p.y), px) * (0.62 + 0.7 * fbm(vec2(a * 1.6, p.y * 0.42) + c.x, 5));
        alb = mix(alb, vec3(0.055, 0.05, 0.05), smoothstep(high * 0.62, high, p.y + 3.0 * vnoise(vec2(a * 5.0, p.y * 0.2))) * 0.85);
        if (p.x < -4.0) { float d0 = length(p.xz - c.xz), glow = smoothstep(4.2, 3.4, d0) * step(p.y, 2.7); alb *= 1.0 - 0.6 * glow; shine = FURNACE * glow * (0.8 + 0.4 * vnoise(vec2(uTime * 1.3, p.x))) * (0.15 + 0.85 * evening()); }
    } else {
        float rust = fbm(p.xy * vec2(0.9, 2.0) + p.z, 4);
        alb = mix(vec3(0.1, 0.105, 0.115), vec3(0.3, 0.125, 0.05), smoothstep(0.4, 0.65, rust)); gloss = 0.25;
        vec3 l = p - LAMP_AT; if (abs(l.z) < 0.5 && l.x > 0.45 && l.x < 1.35 && n.y < -0.5) shine = LAMP * 3.0 * evening();
    }
    alb *= 1.0 - 0.3 * uWet;
    return Surface(alb, n, shine, gloss, 0.0, n);
}

// Steam from the chimneys: bright where the light stands, blown by the wind, thinning as it goes.
vec4 behind(vec3 rd, float eye) {
    vec4 acc = vec4(0.0);
    if (rd.z < 0.05 || rd.y < 0.0) return acc;
    for (int k = 2; k >= 0; k--) {
        int j = k == 2 ? 2 : k == 1 ? 0 : 1; float i = float(j); vec3 at = stackAt(i); at.y = stackHigh(i);
        float D = at.z / rd.z;
        vec2 q = rd.xy * D + vec2(0.0, eye) - at.xy; if (q.y < -1.0 || q.y > 46.0) continue;
        float lean = (0.32 + 1.7 * uWind.x) * pow(max(q.y, 0.0), 1.15) * 0.75; q.x -= lean + 1.2 * sin(q.y * 0.16 - uTime * 0.2 + i * 2.0) * smoothstep(0.0, 14.0, q.y);
        float w = 1.5 + 0.36 * max(q.y, 0.0), r = q.x / w; if (abs(r) > 1.8) continue;
        vec2 f = q * vec2(0.16, 0.13) + vec2(i * 7.0, -uTime * 0.16);
        float n = fbm(f + 0.6 * vec2(gnoise(f * 1.7), gnoise(f * 1.7 + 4.0)), 5), edge = smoothstep(1.25, 0.2, abs(r) + 1.1 * (0.55 - n));
        float d = edge * smoothstep(-0.8, 1.0, q.y) * smoothstep(46.0, 9.0, q.y);
        float side = clamp(0.55 + 0.45 * r * sign(uKeyDir.x) + 0.9 * (n - 0.5), 0.0, 1.0);
        vec3 c = 0.82 * (uAmbient * 1.35 + uKeyColor * (0.18 + 0.6 * side)) + LAMP * 0.012 * evening();
        c = aerial(c, rd, D, 0.0013);
        acc = wOver(acc, vec4(c, d));
    }
    return wOver(wFarLand(rd, eye, 1700.0, 120.0, vec3(0.1, 0.11, 0.08), 0.0006), acc);
}

Surface groundAt(vec3 p, vec3 rd, float t) {
    vec3 up = vec3(0.0, 1.0, 0.0); float px = pixelCone(t), F = fresnel(-rd.y, 0.03);
    float low = fbm(p.xz * 0.11 + vec2(3.1, 7.4), 4), grit = vnoise(p.xz * 11.0), stain = fbm(p.xz * 0.6 + 9.0, 3);
    float pool = smoothstep(0.52 - 0.2 * uWet, 0.545 - 0.2 * uWet, low) * (1.0 - 0.7 * uSnowCover);
    // setts of the yard, cinders between
    vec2 q = p.xz * vec2(2.3, 3.4); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = abs(fract(q) - 0.5); float near = smoothstep(0.14, 0.03, px);
    vec3 alb = mix(vec3(0.2, 0.185, 0.17), vec3(0.3, 0.27, 0.235), stain) * mix(1.0, (0.7 + 0.6 * hash12(floor(q))) * (0.45 + 0.55 * smoothstep(0.5, 0.36, max(f.x, f.y))), near) * (0.85 + 0.3 * grit * near);
    alb *= 1.0 - 0.45 * max(uWet, smoothstep(0.42, 0.52, low));
    // two rails, curving to the hall
    float bend = p.x - 1.2 - 0.0042 * p.z * p.z, rail = min(abs(bend), abs(bend - 1.5)), iron = smoothstep(0.045 + px * 0.7, 0.03, rail);
    alb = mix(alb, vec3(0.1, 0.085, 0.075), smoothstep(0.16, 0.06, rail));
    alb = mix(alb, vec3(0.8, 0.83, 0.88), uSnowCover * 0.9 * (1.0 - iron));
    vec3 polished = (skyDir(reflect(rd, up)) * 0.75 + lamps(p, up) * 0.35) * iron * (1.0 - 0.4 * pool) * 0.75;
    vec2 rip = vec2(gnoise(p.xz * 2.2 + uTime * 0.12), gnoise(p.xz * 2.2 + vec2(6.3, -uTime * 0.1))) * (0.003 + 0.02 * uRain + 0.012 * length(uWind));
    return Surface(alb * (1.0 - 0.75 * iron), up, polished, 0.0, t < 150.0 ? pool * (0.3 + 0.7 * F) * (1.0 - 0.8 * iron) : 0.0, normalize(vec3(rip.x, 1.0, rip.y)));
}

const vec3 RO = vec3(0.0, EYE, 0.0), BOUNCE = vec3(0.18, 0.16, 0.14);
const float FAR = 150.0, TOP = 48.0, CARE = 0.88, AIR = 0.0016;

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
    // the lamp's own glow in damp air
    float d = length(rd0 - normalize(LAMP_AT + vec3(0.9, -0.15 - EYE, 0.0))), damp = max(uFog, uRain * 0.6);
    vec3 glow = LAMP * (exp(-d / (0.02 + 0.04 * damp)) * (0.16 + 0.35 * damp)) * evening();
    float a = clamp(alpha + luma(glow), 0.0, 1.0);
    return finish(a > 0.001 ? (sum * alpha + glow) / a : vec3(0.0), a, uv);
}
