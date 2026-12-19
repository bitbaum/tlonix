// Falling weather, drawn over everything when the engine supplies its own sky. A host with its own
// sky draws its own rain and snow; a World never does: it only shows what weather does to its surfaces.
#include <noise>
#include <post>
vec4 world(vec2 uv) {
    vec2 p = vec2(uv.x * uAspect, uv.y);
    float a = 0.0;
    vec3 tint = uAmbient * 2.2 + uSkyHorizon * 0.6 + vec3(0.02);
    if (uRain > 0.01) {
        for (int i = 0; i < 3; i++) {
            float fi = float(i), sc = 26.0 + 20.0 * fi, sp = 0.95 + 0.32 * fi;   // slow rain: a streak takes four to seven seconds to cross the frame
            vec2 q = vec2(p.x + p.y * (0.1 + 0.5 * uWind.x), p.y) * vec2(sc, sc * 0.16);
            q.y += uTime * sp + fi * 7.3;
            vec2 id = floor(q), f = fract(q);
            float h = hash12(id + fi * 31.0);
            float streak = smoothstep(0.035, 0.0, abs(f.x - 0.2 - 0.6 * h)) * smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.6, f.y);
            a += streak * step(1.0 - 0.5 * uRain, hash12(id * 1.7 + 3.0)) * (0.2 - 0.045 * fi);
        }
    }
    if (uSnow > 0.01) {
        for (int i = 0; i < 5; i++) {
            float fi = float(i), sc = 14.0 + 13.0 * fi;
            vec2 q = p * sc + vec2(uTime * (0.2 + 0.5 * uWind.x) + sin(uTime * 0.4 + fi) * 0.3, uTime * (0.5 + 0.1 * fi)) + fi * 13.7;
            vec2 id = floor(q), f = fract(q) - 0.5;
            vec2 o = (hash22(id) - 0.5) * 0.7;
            float r = 0.085 - 0.008 * fi;
            a += smoothstep(r, 0.0, length(f - o)) * step(1.0 - 0.5 * uSnow, hash12(id + 5.0)) * (0.5 - 0.07 * fi);
        }
    }
    return finish(tint + 0.25, clamp(a, 0.0, 0.85), uv);
}
