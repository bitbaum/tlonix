#include <sky>
// Light: the few terms every World needs, so they all answer the same sun and Moon the same way.
float fresnel(float cosTheta, float f0) { float m = 1.0 - clamp(cosTheta, 0.0, 1.0); float m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
// diffuse that wraps a little past the terminator: softer than Lambert, for skin, bone, moss
float wrapDiffuse(vec3 n, vec3 l, float wrap) { return clamp((dot(n, l) + wrap) / (1.0 + wrap), 0.0, 1.0); }
// one GGX lobe; rough 0.05 (wet, chrome) .. 1 (chalk)
float specular(vec3 n, vec3 v, vec3 l, float rough) {
    vec3 h = normalize(v + l);
    float a = rough * rough, a2 = a * a, nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0);
    float d = nh * nh * (a2 - 1.0) + 1.0;
    return nl * a2 / (3.14159 * d * d + 1e-6) * 0.25;
}
// light from the sky dome above and a little bounce from the ground below
vec3 skyLight(vec3 n) { return mix(uAmbient * 0.35 * vec3(0.9, 0.85, 0.8), uAmbient, 0.5 + 0.5 * n.y); }
// Aerial perspective. `density` is the World's own clear-day haze per unit distance; the weather
// thickens it (fog most, rain and snow a little), so no World has to remember to.
float haze(float dist, float density) {
    float k = density * (1.0 + 14.0 * uFog + 2.5 * uRain + 3.5 * uSnow + 1.0 * uCloud);
    return 1.0 - exp(-dist * k);
}
vec3 aerial(vec3 col, vec3 rd, float dist, float density) { return mix(col, fogColor(rd), haze(dist, density)); }
// Mist that lies low: the amount of an exponential height fog along a ray of length t from `ro`.
float lowMist(vec3 ro, vec3 rd, float t, float density, float falloff) {
    float a = density * exp(-falloff * ro.y), b = falloff * rd.y;
    float f = abs(b) < 1e-4 ? a * t : a * (1.0 - exp(-b * t)) / b;
    return 1.0 - exp(-max(f, 0.0));
}
