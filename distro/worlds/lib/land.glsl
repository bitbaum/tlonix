#include <light>
#include <noise>
// Rolling land at the horizon, `dist` away and up to `high` tall, coverage in w: what a flat ground needs behind it.
vec4 wFarLand(vec3 rd, float eye, float dist, float high, vec3 alb, float density) {
    float X = rd.x / rd.z * dist, Y = rd.y / rd.z * dist + eye, px = dist * pixelCone(1.0) * 0.8;
    float cov = smoothstep(px, -px, Y - high * (0.35 + 0.75 * fbm(vec2(X * 1.6 / dist + 3.7, 0.5), 5) + 0.05 * vnoise(vec2(X * 60.0 / dist, 2.0))));
    if (cov < 0.004) return vec4(0.0);
    vec3 n = normalize(vec3(1.6 * (fbm(vec2(X * 7.0 / dist, Y * 14.0 / dist), 4) - 0.5), 0.8, -0.5));
    vec3 c = mix(alb, vec3(0.7, 0.74, 0.8), uSnowCover * 0.8) * (skyLight(n) + uKeyColor * wrapDiffuse(n, uKeyDir, 0.2));
    return vec4(aerial(c, rd, dist, density), cov);
}
