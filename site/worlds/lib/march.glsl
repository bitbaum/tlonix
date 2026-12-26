// Sphere tracing. Define `float map(vec3 p)` first, then include this.
#include <camera>
// Every count scales with the tier, so a World's cost falls by about half per tier without edits.
int wSteps(int hi) { return uTier > 1.5 ? hi : uTier > 0.5 ? (hi * 2) / 3 : hi / 2; }
// distance to the first surface along the ray, or -1
float wMarch(vec3 ro, vec3 rd, float tmin, float tmax, int hi) {
    float t = tmin; int n = wSteps(hi);
    for (int i = 0; i < 160; i++) {
        if (i >= n) break;
        float d = map(ro + rd * t);
        if (d < 0.0006 * t) return t;
        t += d;
        if (t > tmax) return -1.0;
    }
    return t < tmax ? t : -1.0;
}
// The same, for a World whose edges stand against the sky: x the distance (or -1), y how much of the
// pixel it covers, so that an edge the ray only just misses is drawn thinly and never in steps.
// `care` below 1 is for a map that is not a true distance everywhere.
vec2 wTrace(vec3 ro, vec3 rd, float tmin, float tmax, int hi, float care) {
    float t = tmin, best = 1e9, at = -1.0, px = pixelCone(1.0); int n = wSteps(hi);
    for (int i = 0; i < 160; i++) {
        if (i >= n) break;
        float d = map(ro + rd * t);
        if (d < 0.0008 * t) return vec2(t, 1.0);
        if (d / t < best) { best = d / t; at = t; }
        t += d * care;
        if (t > tmax) break;
    }
    if (t < tmax && best < 8.0 * px) return vec2(at, 1.0);      // out of steps while gliding along a surface: it is that surface
    float c = 1.0 - smoothstep(0.0, 1.1, best / px);
    return c > 0.01 && at < tmax ? vec2(at, c) : vec2(-1.0, 0.0);
}
// For a World that stands still ("bake": "frame" in its manifest): what the search found and how open the place is,
// kept once for every pixel by its own `vec4 keep(vec2 uv)`, so that afterwards only the light is worked out.
// The distance in two parts, because the picture holds small numbers only; nothing met is 512.
vec4 wKeep(vec2 hit, float ao) { return hit.x > 0.0 ? vec4(floor(hit.x) + 1.0, fract(hit.x), hit.y, ao) : vec4(512.0, 0.0, 0.0, ao); }
// What was kept for this pixel, or false: not there (yet), then search.
bool wKept(vec2 uv, out vec2 hit, out float ao) {
    vec2 size = vec2(textureSize(uBake, 0)); vec4 k = wBakeLod((floor(uv * size) + 0.5) / size, 0.0);
    hit = k.x > 400.0 ? vec2(-1.0, 0.0) : vec2(k.x - 1.0 + k.y, k.z); ao = k.w;
    return k.x > 0.5;
}
vec3 wNormal(vec3 p, float eps) {
    // (in a loop, so that a graphics driver has to make `map` ready once here and not four times)
    vec3 n = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        vec3 e = i == 0 ? vec3(1.0, -1.0, -1.0) : i == 1 ? vec3(-1.0, -1.0, 1.0) : i == 2 ? vec3(-1.0, 1.0, -1.0) : vec3(1.0);
        n += e * map(p + e * eps);
    }
    return normalize(n);
}
// soft shadow, 0 dark .. 1 lit; k is sharpness (8 soft, 32 hard)
float wShadow(vec3 ro, vec3 rd, float tmin, float tmax, float k, int hi) {
    float res = 1.0, t = tmin; int n = wSteps(hi);
    for (int i = 0; i < 64; i++) {
        if (i >= n) break;
        float d = map(ro + rd * t);
        res = min(res, k * d / t);
        t += clamp(d, 0.02, 0.5);
        if (res < 0.004 || t > tmax) break;
    }
    return clamp(res, 0.0, 1.0);
}
// The same for a World whose things stand high and far apart: longer steps the further the light has gone, and
// nothing to look for above `top`. Reaches many times as far for the same work.
float wShadowFar(vec3 ro, vec3 rd, float top, float tmax, float k, int hi) {
    float res = 1.0, t = 0.12; int n = wSteps(hi);
    tmax = min(tmax, (top - ro.y) / max(rd.y, 1e-3));
    for (int i = 0; i < 64; i++) {
        if (i >= n || t > tmax) break;
        float d = map(ro + rd * t);
        res = min(res, k * d / t);
        if (res < 0.01) break;
        t += clamp(d, 0.03, 0.5 + 0.35 * t);
    }
    return clamp(res, 0.0, 1.0);
}
// ambient occlusion from five samples along the normal, 0 buried .. 1 open
float wAO(vec3 p, vec3 n, float scale) {
    float o = 0.0, w = 1.0;
    for (int i = 1; i <= 5; i++) {
        float h = scale * float(i) * 0.2;
        o += w * (h - map(p + n * h));
        w *= 0.7;
    }
    return clamp(1.0 - 1.6 * o / scale, 0.0, 1.0);
}
