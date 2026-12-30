// The engine's own sky: a plain, honest stand-in for the host's. It draws what the uniforms say and
// nothing more: gradient and twilight by the real sun, the sun's disc, the Moon with its true phase
// and bright limb turned to the sun, a statistical star field and the Milky Way on the real galactic
// plane turning with sidereal time, and cloud by the real cover. The site and the desktop bring
// their own sky (real catalogue stars, constellations); this one is for the demo, previews and tests.
#include <noise>
#include <sdf>
#include <sky>
#include <post>

float starLayer(vec3 c, float S, float keep, float size) {
    vec3 p = c * S, cell = floor(p);
    vec3 h = hash33(cell);
    if (h.z > keep) return 0.0;
    vec3 pos = cell + 0.2 + 0.6 * hash33(cell + 7.3);
    float px = 2.0 * uFov / uResolution.y * S;            // one pixel, in this layer's units
    float mag = pow(hash13(cell + 3.1), 5.0);              // few bright, many faint
    float r0 = size * (0.45 + 1.1 * mag), r = max(r0, 0.75 * px);
    float d = length(p - pos);
    float tw = 0.9 + 0.1 * sin(uTime * (0.7 + 2.0 * h.x) + 40.0 * h.y);
    return (0.16 + 0.84 * mag) * (r0 * r0) / (r * r) * smoothstep(r, r * 0.25, d) * tw;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    float below = smoothstep(0.0, -0.02, rd.y);
    rd.y = abs(rd.y);                                      // under the horizon the sky is mirrored, dimmer
    vec3 col = skyColor(rd);
    mat3 toEq = transpose(mat3(uCelestial));
    vec3 c = toEq * rd;

    // stars and the Milky Way, put out by daylight, haze near the horizon, cloud and fog
    float dark = uNight * (1.0 - 0.9 * uFog);
    if (dark > 0.01) {
        float ext = smoothstep(0.0, 0.16, rd.y);
        // A host that draws the catalogue's real stars over this (the desktop) builds it with HOST_STARS: no invented ones.
#ifdef HOST_STARS
        float s = 0.0;
#else
        float s = starLayer(c, 70.0, 0.05, 0.11) * 1.3 + starLayer(c, 150.0, 0.08, 0.13) * 0.8 + starLayer(c, 330.0, 0.16, 0.16) * 0.45 + starLayer(c, 520.0, 0.3, 0.2) * 0.22;
#endif
        vec3 tint = mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.9, 0.78), hash13(floor(c * 150.0) + 9.0));
        const vec3 GPOLE = vec3(-0.8677, -0.1981, 0.4560), GCEN = vec3(-0.0549, -0.8734, -0.4839);
        float b = asin(clamp(dot(c, GPOLE), -1.0, 1.0));
        vec3 inPlane = normalize(c - GPOLE * dot(c, GPOLE));
        float core = 0.5 + 0.5 * dot(inPlane, GCEN);
        vec2 g = vec2(atan(dot(inPlane, cross(GPOLE, GCEN)), dot(inPlane, GCEN)), b);
        float n = fbm(g * vec2(3.0, 9.0) + 3.7, 5), lanes = fbm(g * vec2(7.0, 22.0) + 11.0, 5);
        float sig = (0.09 + 0.13 * core * core) * (0.7 + 0.6 * n);
        float band = exp(-(b + (n - 0.5) * 0.2) * (b + (n - 0.5) * 0.2) / (sig * sig));
        band = band * (0.35 + 0.65 * core) * (1.0 - 0.6 * smoothstep(0.48, 0.66, lanes)) + 0.1 * exp(-b * b / (sig * sig * 9.0));
        vec3 mw = mix(vec3(0.62, 0.68, 0.86), vec3(0.95, 0.82, 0.66), core * core) * band * 0.085;
        float dust = starLayer(c, 620.0, 0.5, 0.2) * band * 0.5;
        col += (s * tint + mw + dust) * dark * dark * ext;
    }

    // the sun's disc (the aureole is in skyColor)
    float sd = acos(clamp(dot(rd, uSunDir), -1.0, 1.0));
    float sunUp = smoothstep(-1.5, 0.5, uSunElev) * (1.0 - below);
    float soft = 1.0 + 1.2 * uFog;                           // in fog the disc is a pale, blurred coin
    col = mix(col, max(col, normalize(uSunColor + 1e-4) * 3.0 + 0.6), smoothstep(0.0105 * soft, 0.0085 / soft, sd) * sunUp * step(1e-4, luma(uSunColor)) * (1.0 - 0.92 * uCloud) * (1.0 - 0.55 * uFog));

    // the Moon: a lit ball, bright limb toward the sun, maria of our own
    float R = 0.021;
    // measured on the picture, not on the sky: a round Moon stays round near the edge, where a wide view stretches things
    vec3 ms = camProject(uMoonDir), ss = camProject(uSunDir);
    vec2 m = (uv - ms.xy) * vec2(uAspect, 1.0) * 2.0 * uFov / R;
    float mr = length(m);
    if (mr < 1.3 && uMoonDir.y > -0.05 && below < 0.5) {
        vec2 toSun = normalize((ss.xy - ms.xy) * vec2(uAspect, 1.0) * (ss.z > 0.0 ? 1.0 : -1.0) + vec2(1e-4, 0.0));
        float psi = uMoonPhase * 6.2831853;
        vec3 L = normalize(vec3(toSun * abs(sin(psi)), -cos(psi)));
        vec3 nm = vec3(m, sqrt(max(1.0 - mr * mr, 0.0)));
        float lit = smoothstep(-0.02, 0.22, dot(nm, L));
        vec2 q = m * rot(0.4);
        float maria = smoothstep(0.38, 0.7, fbm(q * 1.25 + 4.0, 5)) * 0.3 + 0.08 * fbm(q * 7.0, 4);
        float rays = 0.08 * smoothstep(0.72, 0.8, fbm(q * 5.0 + 20.0, 4));
        vec3 alb = vec3(0.92, 0.9, 0.84) * (0.86 - maria + rays) * (0.72 + 0.28 * nm.z);
        float disc = smoothstep(1.0, 0.97, mr);
        float day = 1.0 - uNight;
        vec3 face = alb * lit * mix(1.0, 0.62, day) + vec3(0.016, 0.02, 0.03) * (1.0 - lit) * uNight;
        float vis = disc * mix(1.0, lit, day) * (1.0 - 0.85 * uCloud) * (1.0 - 0.8 * uFog);
        col = mix(col, face + col * day * 0.55, vis);
    }

    // cloud: a layer seen from below, thicker with the cover, lit from the sun's side, warm at low sun
    if (uCloud > 0.02) {
        vec2 q = rd.xz / (rd.y + 0.12);
        vec2 drift = uWind * uTime * 0.012;
        float n = fbm(q * 0.9 + drift + 5.0, 6);
        float n2 = fbm(q * 2.6 - drift * 1.7 + 13.0, 5);
        float d = smoothstep(1.02 - uCloud * 0.98, 1.34 - uCloud * 0.9, n + 0.38 * n2 + uCloud * 0.16);
        float thick = smoothstep(0.0, 0.9, d);
        vec3 lightC = uSkyHorizon * 1.5 + uSunColor * 0.55 + uMoonColor * 1.4 + vec3(0.004, 0.005, 0.008);
        vec3 shadeC = mix(uSkyZenith, uSkyHorizon, 0.5) * mix(0.55, 0.32, uCloud) + vec3(0.002, 0.0025, 0.004);
        float toward = pow(0.5 + 0.5 * dot(normalize(rd.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 3.0);
        vec3 cc = mix(lightC, shadeC, smoothstep(0.1, 0.95, thick * (0.55 + 0.6 * n2)) * mix(1.0, 0.6, uCloud));
        cc += uSunGlow * toward * exp(-rd.y * 4.0) * (1.0 - thick * 0.7) * 1.2;
        col = mix(col, cc, d * (0.3 + 0.7 * smoothstep(0.0, 0.1, rd.y)) * mix(0.92, 1.0, uCloud) * (1.0 - 0.8 * uFog));
    }
    // fog lifts the horizon into itself
    col = mix(col, fogColor(rd), uFog * (0.62 + 0.36 * exp(-rd.y * 3.0)));
    col *= 1.0 - 0.45 * below;
    return finish(col, 1.0, uv);
}
