#include <color>
// The last step of every World: soft-clip, encode, dither, premultiply.
// Below 0.8 the shoulder is the identity, so mirrored sky stays the sky; above, highlights roll off.
vec3 shoulder(vec3 c) {
    vec3 x = max(c - 0.8, 0.0);
    return min(c, vec3(0.8)) + 0.2 * (1.0 - exp(-x * 5.0));
}
// interleaved gradient noise (Jimenez 2014): cheap, no visible pattern at 1/255
float ign(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
// alpha is coverage 0..1; the result is premultiplied display sRGB, dithered to kill banding
vec4 finish(vec3 linearColour, float alpha, vec2 uv) {
    vec2 px = uv * uResolution;
    float n = ign(px) + ign(px + vec2(47.0, 17.0)) - 1.0;       // triangular, -1..1
    vec3 c = toSRGB(shoulder(linearColour)) + n / 255.0;
    float a = clamp(alpha, 0.0, 1.0);
    a = clamp(a + (a > 0.002 && a < 0.998 ? n / 255.0 : 0.0), 0.0, 1.0);
    return vec4(clamp(c, 0.0, 1.0) * a, a);
}
