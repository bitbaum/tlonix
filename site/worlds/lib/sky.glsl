#include <camera>
#include <color>
// The sky, twice: as a function of direction (from the uniforms: gradient, twilight glow, the
// aureoles of sun and Moon; no stars, no discs, no clouds) and as the picture on screen (uSky: the
// host's true sky, with stars, Moon, Milky Way and weather). Water and glass should prefer the picture.
// the dome without its lights: gradient, twilight under the sun, greyed by fog
vec3 skyBase(vec3 rd) {
    float y = clamp(rd.y, 0.0, 1.0);
    vec3 c = mix(uSkyHorizon, uSkyZenith, 1.0 - pow(1.0 - y, 3.4));
    vec2 sf = normalize(uSunDir.xz + vec2(1e-5, 0.0)), rf = normalize(rd.xz + vec2(0.0, 1e-5));
    float az = 0.5 + 0.5 * dot(sf, rf);
    // twilight: amber hugging the horizon under the sun, rose higher and wider
    c += uSunGlow * (1.5 * pow(az, 26.0) * exp(-y * 13.0) + 0.4 * pow(az, 5.0) * exp(-y * 5.5) * vec3(1.0, 0.72, 0.8));
    return mix(c, uSkyHorizon, uFog * 0.6);
}
vec3 skyColor(vec3 rd) {
    vec3 c = skyBase(rd);
    float veil = 1.0 - 0.7 * uFog;
    float sd = max(dot(rd, uSunDir), 0.0);
    c += uSunColor * (0.12 * pow(sd, 24.0) + 0.5 * pow(sd, 320.0)) * veil;
    float md = max(dot(rd, uMoonDir), 0.0);
    c += uMoonColor * (0.07 * pow(md, 40.0) + 0.5 * pow(md, 700.0)) * veil;
    return c;
}
// The sky behind a pixel of the frame, linear.
vec3 skyAt(vec2 uv) {
    if (uSkyTex > 0.5) return toLinear(wSky(clamp(uv, 0.0, 1.0)).rgb);
    return skyColor(camRay(uv));
}
// The sky in any direction, linear: the true picture where that direction is on screen above the
// horizon (and a little past the frame's edge, stretched), the function elsewhere. For mirrors,
// chrome and glass. A flat mirror on the ground always lands on screen, so water gets the true sky.
vec3 skyDir(vec3 rd) {
    vec3 f = skyColor(rd);
    if (uSkyTex < 0.5 || rd.z <= 0.0 || rd.y <= 0.0) return f;
    vec3 p = camProject(rd);
    vec2 out2 = max(max(-p.xy, p.xy - 1.0), 0.0);
    float w = (1.0 - smoothstep(0.0, 0.2, max(out2.x, out2.y))) * smoothstep(uHorizon - 0.004, uHorizon + 0.006, p.y);
    return w > 0.0 ? mix(f, toLinear(wSky(clamp(p.xy, 0.001, 0.999)).rgb), w) : f;
}
// Where the light is seen, for a glitter path, a halo or a shaft: the Sun by day, else what lights the World.
// (By day uKeyDir stands beside us, so that things show their lit side: skystate.js.)
vec3 wSeenLight() { return uSunElev > 4.0 ? uSunDir : uKeyDir; }
// The colour distance dissolves into: the sky just above the horizon in that direction, without
// the discs' aureoles, with a little forward scatter toward the light.
vec3 fogColor(vec3 rd) {
    vec3 c = skyBase(normalize(vec3(rd.x, 0.03 + 0.25 * max(rd.y, 0.0), rd.z)));
    float toward = max(dot(normalize(rd), wSeenLight()), 0.0);
    return c + uKeyColor * 0.06 * toward * toward;
}
