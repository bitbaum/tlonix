#include <hash>
// Noise. Everything is band-limited and quintic-interpolated: no grid creases, no sparkle.
// vnoise: value noise 0..1.  gnoise: gradient noise, about -1..1.
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
               mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float gnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = hash22(i) * 2.0 - 1.0, b = hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0;
    vec2 c = hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, d = hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0;
    return 1.4 * mix(mix(dot(a, f), dot(b, f - vec2(1.0, 0.0)), u.x), mix(dot(c, f - vec2(0.0, 1.0)), dot(d, f - vec2(1.0, 1.0)), u.x), u.y);
}
// Fractal sums. Each octave is rotated so the lattice never lines up; `oct` up to 8.
const mat2 W_OCT = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p, int oct) {
    float v = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < 8; i++) { if (i >= oct) break; v += a * vnoise(p); n += a; p = W_OCT * p * 2.03 + 11.7; a *= 0.5; }
    return v / n;
}
float fbm(vec3 p, int oct) {
    float v = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < 8; i++) { if (i >= oct) break; v += a * vnoise(p); n += a; p = p.yzx * 2.03 + vec3(7.1, 3.3, 5.7); a *= 0.5; }
    return v / n;
}
// Ridged: sharp crests, for rock, bark and veins. 0..1.
float ridged(vec2 p, int oct) {
    float v = 0.0, a = 0.5, n = 0.0, w = 1.0;
    for (int i = 0; i < 8; i++) {
        if (i >= oct) break;
        float r = 1.0 - abs(gnoise(p)); r *= r * w; w = clamp(r * 2.0, 0.0, 1.0);
        v += a * r; n += a; p = W_OCT * p * 2.03 + 5.3; a *= 0.5;
    }
    return v / n;
}
// Domain warp: push a point by a slow vector noise. The cheapest way to make a form look grown.
vec2 warp(vec2 p, float amount) {
    return p + amount * vec2(gnoise(p + vec2(3.1, 7.7)), gnoise(p + vec2(8.3, 2.9)));
}
// Cells (Worley): x nearest distance, y second nearest, z the cell's id 0..1.
vec3 cells(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float d1 = 8.0, d2 = 8.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y)), o = hash22(i + g);
        float d = length(g + o - f);
        if (d < d1) { d2 = d1; d1 = d; id = hash12(i + g + 17.0); } else if (d < d2) d2 = d;
    }
    return vec3(d1, d2, id);
}
// How many octaves this tier may spend: hi at tier 2, one fewer at each tier below, never under 2.
int octaves(int hi) { return max(2, hi - 2 + int(uTier + 0.5)); }
