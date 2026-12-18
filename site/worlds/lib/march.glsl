// Sphere tracing. Define `float map(vec3 p)` first, then include this.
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
vec3 wNormal(vec3 p, float eps) {
    vec2 e = vec2(1.0, -1.0) * eps;
    return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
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
