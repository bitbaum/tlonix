// The wheel over the sea. Rings of light hung on the Sun and on the Moon, one inside another and
// none sharing a centre: the innermost holds the light, each larger one stands a little farther off
// to one side, so the family reads as a tunnel with the light at its far end. The whole figure turns
// about the light once in fifteen minutes (Duchamp's Rotoreliefs turned at 33 a minute; this is a
// sky), which is too slow to see and enough to make the tunnel lean another way each time you look.
// They are drawn as halos are: a firm inner edge, a long soft outer one, red inside and blue outside
// by a hair, bright where the ice is thick and gone where it is not. The sea mirrors them, so a
// family whose light is under the horizon is completed by the water. On a moonless night a third,
// fainter wheel stands on the horizon itself.
#include <noise>
#include <light>
#include <post>

const float EYE = 7.0;                        // metres above the water
const float DEG = 0.0174533;
const int RINGS = 7;
const float R0 = 2.0 * DEG, RN = 22.0 * DEG;  // the smallest ring and the largest: the 22 degree halo is the real one
const float ECC = 9.0 * DEG;                  // how far the largest ring's centre stands from the light
const float TAU = 6.2831853;

// One ring's cross-section. x: distance from the ring, in widths, negative inside.
float edge(float x) { return x < 0.0 ? exp(-x * x * 2.6) : 0.62 * exp(-x * x * 0.9) + 0.38 * exp(-x * 0.55) * smoothstep(9.0, 4.0, x); }

// The light of one wheel in direction d (unit). hub: where its light is; turn: the disc's angle;
// scale: 1, smaller in fog (a glory is close); soft: ring width, 1 in clear air; blur: radians of
// extra width (what water does to a mirrored line); fam: which wheel. Light per channel, before tint.
vec3 wheel(vec3 d, vec3 hub, float turn, float scale, float soft, float blur, float fam, float aur) {
    float reach = (RN + ECC) * scale + (aur > 0.0 ? 26.0 : 9.5) * ((0.07 * DEG + 0.018 * RN * scale) * soft * 3.3 + blur);   // the widest ring's outer side ends here
    float ch = dot(d, hub);
    if (ch < cos(min(reach, 1.5))) return vec3(0.0);
    vec3 u = normalize(cross(vec3(0.0, 1.0, 0.0), hub)), v = cross(hub, u);
    vec2 tp = vec2(dot(d, u), dot(d, v)) / max(ch, 0.2);                     // the sky around the light, flat
    float pxw = 1.3 * 2.0 * uFov / uResolution.y;                            // nothing thinner than a pixel and a bit
    // the ice is not even: slow fields in the sky brighten an arc here and let one go there
    float ph = TAU * uTime / 3600.0;
    vec2 drift = 1.6 * vec2(cos(ph), sin(ph)) + fam * 3.1;
    float ice = fbm(tp * 4.0 + drift, octaves(3));
    float day = floor(uSeed * 977.0) + fam * 31.0;
    // by night the outer side of the wide rings stands up in rays here and there, as a curtain of aurora does
    float psi = 0.0, fine = 1.0;
    if (aur > 0.0) { psi = atan(tp.y, tp.x); fine = 0.5 + 0.5 * vnoise(vec2(psi * 47.0, drift.y * 0.5)); }
    vec3 acc = vec3(0.0);
    for (int k = 0; k < RINGS; k++) {
        float fk = float(k) / float(RINGS - 1), kk = float(k);
        float r = R0 * exp(fk * 2.3979) * scale;                              // from R0 to RN: each ring half as large again as the last
        float ang = turn + fk * 0.9;
        vec3 c = normalize(hub + (ECC * scale * fk) * (cos(ang) * u + sin(ang) * v));
        float a = acos(clamp(dot(d, c), -1.0, 1.0));
        // no two rings alike: one is a hair, the next a band; and the near ones are out of focus
        float h1 = hash11(kk * 7.3 + day), h2 = hash11(kk * 3.1 + day + 40.0);
        float w0 = (0.07 * DEG + 0.018 * r) * soft * mix(0.8, 1.5, fk) * mix(0.75, 2.2, h2 * h2);
        float w = max(sqrt(w0 * w0 + blur * blur), pxw);
        float x = (a - r) / w;
        bool rayed = aur > 0.0 && k > 3;
        if (x < -3.0 || x > (rayed ? 26.0 : 9.0)) continue;
        float cf = 0.14 * w0 / w, g = edge(x);                                  // the fringe is the ice's, not the water's
        vec3 p = mix(vec3(g), vec3(edge(x + cf), g, edge(x - cf * 1.2)), 0.45);  // and a tint, not a separation
        float thick = smoothstep(0.34, 0.62, 0.55 * vnoise(tp * 3.4 + drift.yx + kk * 5.7) + 0.45 * ice);    // and each ring has a field of its own
        if (rayed && x > 0.0) {
            float rays = vnoise(vec2(psi * (13.0 + 5.0 * h1), kk * 3.3 + drift.x * 0.6)) * fine;
            p += vec3(0.75, 0.9, 1.0) * aur * thick * rays * rays * 1.6 * exp(-x * 0.17) * smoothstep(0.0, 2.5, x) * smoothstep(26.0, 12.0, x);
        }
        acc += p * mix(0.08, 1.0, thick) * mix(0.4, 1.0, h1) * mix(0.4, 1.0, smoothstep(0.0, 0.4, fk)) * mix(1.0, 0.7, fk) * w0 / w;    // a ring widened keeps its light
    }
    return acc;
}

// Every wheel there is at this moment, in direction d, as linear light. blur: see wheel().
vec3 wheels(vec3 d, float blur) {
    float e = uSunElev;
    float soft = (1.0 + 3.2 * uFog) * (1.0 - 0.4 * uSnow), scale = 1.0 - 0.38 * uFog;
    float veiled = smoothstep(0.3, 0.95, uCloud);
    float vis = (1.0 - 0.6 * veiled) * (1.0 + 1.4 * uSnow) * (1.0 - 0.35 * uFog);
    // a high Sun is out of the frame and its small rings with it: the wheel is seen larger then, up to
    // the 46 degree halo, and what is in the frame is its lowest arcs
    float high = 1.0 + 1.1 * smoothstep(24.0, 60.0, e);
    float low = 1.0 - 0.45 * exp(-max(d.y, 0.0) * 8.0) * smoothstep(-4.0, 2.0, e) * (1.0 - uNight);   // against the bright band over a risen Sun a ring's foot would flare
    vec3 L = vec3(0.0);
    // the Sun's wheel: amber and rose while the Sun is at the horizon, ice white and nearly gone at noon
    float gone = smoothstep(-8.0, -13.0, e);
    float iS = (1.0 - gone) * mix(1.0, mix(0.22, 0.6, veiled), smoothstep(4.0, 16.0, e)) * vis;
    if (iS > 0.004) {
        vec3 warm = mix(vec3(1.0, 0.36, 0.2), vec3(1.0, 0.7, 0.44), smoothstep(-7.0, 3.0, e));
        vec3 tint = mix(warm, vec3(1.0, 0.97, 0.94), smoothstep(2.0, 20.0, e));
        tint = mix(tint, vec3(luma(tint)), 0.6 * max(uCloud, uFog));
        L += tint * wheel(d, uSunDir, TAU * uTime / 900.0 + uSeed * TAU, scale * high, soft, blur, 0.0, 0.0) * iS * low * 0.5 * (0.4 + 0.6 * high);
    }
    // the Moon's wheel, once the Sun's has gone: cold, with a breath of phosphor in it
    float iM = clamp(luma(uMoonColor) / 0.1, 0.0, 1.0) * gone;
    if (iM > 0.004) {
        vec3 tint = mix(vec3(0.62, 0.76, 1.0), W_PHOSPHOR * 1.2, 0.2);
        L += tint * wheel(d, uMoonDir, -TAU * uTime / 1200.0 + uSeed * 11.0, scale, soft, blur, 1.0, 0.5 * (1.0 - uFog)) * iM * vis * low * 0.27;
    }
    // no Moon: a wheel of airglow standing on the horizon, half of it under the sea
    float iA = uNight * smoothstep(0.5, 0.1, luma(uMoonColor) / 0.1) * vis;      // only when the Moon is down or thin
    if (iA > 0.004) {
        vec3 hub = normalize(vec3(0.3 * uAspect * uFov, 0.0, 1.0));
        L += mix(vec3(0.5, 0.7, 0.85), W_PHOSPHOR, 0.45) * wheel(d, hub, TAU * uTime / 1800.0 + uSeed * 5.0, scale * 0.9, soft * 1.3, blur, 2.0, 0.45 * (1.0 - uFog)) * iA * low * 0.12;
    }
    return L;
}

// The sea's slope at p (metres), for a pixel whose footprint along the view is `foot` metres.
// The swell travels round a slow circle, so the clock's hourly return to zero is not seen.
vec2 swell(vec2 p, float foot, float t) {
    float ph = TAU * uTime / 3600.0, wind = length(uWind);
    vec2 drift = 80.0 * vec2(cos(ph), sin(ph));
    vec2 s = vec2(0.0);
    float amp = (0.016 + 0.07 * wind + 0.02 * uRain) / (1.0 + t * 0.0012), f = 0.03;
    int n = octaves(5);
    for (int i = 0; i < 5; i++) {
        if (i >= n) break;
        float keep = smoothstep(2.5, 0.6, foot * f);
        vec2 q = p * f + drift * f * (0.5 + 0.5 * sqrt(f));
        s += amp * keep * vec2(gnoise(q + vec2(0.0, 7.3)), gnoise(q.yx * vec2(1.0, 0.72) + vec2(13.1, 0.0)));
        p = mat2(0.8, 0.6, -0.6, 0.8) * p; f *= 2.4; amp *= 0.7;
    }
    return s;
}

// Rain answers the sky on the water: where a drop lands rings open, one inside another and not
// sharing a centre, the wheel again at the other end of scale. Slow: a ring lives nine seconds.
// xy: slope added to the water; z: light on the crests.
vec3 drops(vec2 p, float t) {
    if (uRain < 0.01 || uTier < 0.5) return vec3(0.0);
    vec3 s = vec3(0.0);
    for (int layer = 0; layer < 2; layer++) {
        float cellM = layer == 0 ? 2.4 : 7.5, reach = layer == 0 ? 110.0 : 420.0, fl = float(layer);
        if (t > reach) continue;
        vec2 g = p / cellM + fl * 17.0, id = floor(g);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y)), h = hash22(c);
            if (hash12(c + 3.0) > uRain * (0.56 - 0.16 * fl)) continue;
            float age = fract(uTime * (300.0 + floor(160.0 * h.x)) / 3600.0 + h.y * 7.0);
            vec2 o = c + 0.3 + 0.4 * hash22(c + 11.0);
            float life = smoothstep(0.0, 0.22, age) * (1.0 - age) * (1.0 - age);
            for (int j = 0; j < 3; j++) {
                float fj = float(j);
                vec2 d = g - o - fj * age * 0.13 * (h - 0.5) * 2.0;         // each inner ring's centre walks off as it grows
                float r = length(d), ring = (r - age * (0.92 - 0.27 * fj)) * cellM;      // metres from the crest
                // one crest per ring, so the water at any point rises once and falls once as it passes
                float wv = 0.075 + 0.07 * fl, crest = exp(-ring * ring / (2.0 * wv * wv));
                float k = life * (1.0 - 0.25 * fj);
                s.xy -= normalize(d + 1e-5) * (ring / wv) * crest * k * 0.15;
                s.z += crest * k;
            }
        }
        s *= smoothstep(reach, reach * 0.3, t);
    }
    return s;
}

// The light's own road on the water: glitter, long along the view, broken into slow facets.
vec3 road(vec3 rd, vec2 slope, vec3 L, vec3 colour) {
    if (L.y <= 0.0 || luma(colour) < 0.002) return vec3(0.0);
    vec3 m = normalize(L - rd);
    vec2 need = -m.xz / max(m.y, 0.05) - slope * 0.6;
    float rough = 0.0016 + 0.02 * length(uWind) + 0.006 * uRain;
    float bell = exp(-need.x * need.x / rough - need.y * need.y / (rough * 8.0));
    if (bell < 0.002) return vec3(0.0);
    float az = rd.x / rd.z, el = -rd.y / rd.z, ph = TAU * uTime / 360.0;
    vec2 fp = vec2(az * 46.0 + slope.x * 60.0, log(el + 0.03) * 30.0);
    float cellPx = (el + 0.03) / 30.0 / (2.0 * uFov / uResolution.y);
    float f1 = gnoise(fp + 2.4 * vec2(cos(ph), sin(ph))) + 0.6 * gnoise(fp * vec2(0.6, 1.9) + 1.8 * vec2(sin(ph), cos(ph)) + 4.7);
    float facet = mix(0.45, smoothstep(-0.25, 0.8, f1) * 1.3, smoothstep(0.5, 1.5, cellPx));
    return colour * bell * (0.16 + facet) * 0.8 * (1.0 - 0.85 * uFog) * (1.0 - 0.9 * smoothstep(0.3, 0.8, uCloud));
}

// One thing on the water, for scale: a spar buoy a long way out, and after dark its lamp.
vec3 buoy(vec3 col, vec3 rd, float t, vec2 slope) {
    const float Z = 520.0, TOP = 3.2;
    float X = (0.27 - 0.5) * 2.0 * min(uAspect, 1.5) * uFov * Z;
    float tp = Z / rd.z;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * tp;
    float px = tp * 2.0 * uFov / uResolution.y;
    if (tp < t) {
        float hw = P.y > TOP - 0.7 ? 0.42 : 0.16;                           // a cage on a spar
        float c = smoothstep(hw + px, hw - px, abs(P.x - X)) * smoothstep(TOP + px, TOP - px, P.y) * smoothstep(-px, px, P.y);
        col = mix(col, uAmbient * 0.12, c * 0.92);
    }
    return col;
}
// The lamp: a point of gold and its glow, seen over the water and against the sky alike.
vec3 lampDir() { return normalize(vec3((0.27 - 0.5) * 2.0 * min(uAspect, 1.5) * uFov * 520.0, 3.2 - EYE, 520.0)); }
float lampOn() { return smoothstep(0.1, 0.6, uNight) * (0.86 + 0.14 * sin(TAU * uTime / 40.0)); }
vec3 lampGlow(vec3 rd) {
    float lamp = lampOn();
    if (lamp <= 0.0) return vec3(0.0);
    float a = acos(clamp(dot(rd, lampDir()), -1.0, 1.0)) / (2.0 * uFov / uResolution.y) * (1080.0 / uResolution.y);   // 1080p pixels from the lamp
    float fogged = 1.0 + 2.5 * uFog;
    return W_GOLD * lamp * (1.5 * exp(-a * a / (2.0 * fogged)) + 0.1 * exp(-a / (4.0 * fogged)));
}
// its road: straight down the water toward the eye, breaking up as it comes
vec3 lampRoad(vec3 rd, vec2 slope) {
    float lamp = lampOn();
    vec3 toL = lampDir();
    float below = (-rd.y / rd.z) - (-toL.y / toL.z);
    if (lamp <= 0.0 || below <= 0.0) return vec3(0.0);
    float dx = (rd.x / rd.z - toL.x / toL.z) * 520.0 + slope.x * 260.0;
    return W_GOLD * lamp * 0.45 * exp(-dx * dx / 0.9) * exp(-below * 55.0) * (0.6 + 0.4 * sin(slope.y * 700.0 + below * 400.0));
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    if (rd.y >= 0.0) {
        // the sky is the host's; the World adds only light to it
        // the sky is the host's; the World adds only light to it. The host lays this pixel over its sky
        // in display space, so the colour and the coverage are chosen there: over the sky they give
        // exactly the sky plus the light, as the water shows it.
        vec3 L = wheels(rd, 0.0) + lampGlow(rd);
        if (max(L.r, max(L.g, L.b)) < 0.0004) return vec4(0.0);
        vec3 S = skyAt(uv), Sd = toSRGB(S), d = toSRGB(shoulder(S + L)) - Sd;
        vec3 need = d / (1.02 - Sd);
        float a = clamp(max(need.r, max(need.g, need.b)) * 1.3, 0.0, 1.0);
        if (a < 0.003) return vec4(0.0);
        return finish(toLinear(Sd + d / a), a, uv);
    }
    float t = EYE / -rd.y, el = -rd.y / rd.z;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float foot = t * t * 2.0 * uFov / (uResolution.y * EYE);
    vec3 dr = drops(P.xz, t);
    vec2 slope = swell(P.xz, foot, t) + dr.xy;
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    // the mirror: the sky as the host drew it, a few facets per pixel tilted along the view, and the
    // wheel worked out again for the mirrored direction, widened by what the water does to a line
    int taps = uTier > 1.5 ? 3 : uTier > 0.5 ? 2 : 1;
    float jitter = ign(uv * uResolution), rough = 0.004 + 0.02 * length(uWind) + 0.008 * uRain;
    vec3 refl = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        if (i >= taps) break;
        float k = taps == 1 ? 0.0 : ((float(i) + jitter) / float(taps) - 0.5) * 2.0;
        vec3 R = reflect(rd, normalize(vec3(-slope.x, 1.0, -slope.y - k * rough)));
        R.y = abs(R.y) + 0.0004; R = normalize(R);
        vec3 base = skyColor(R), c = base;
        if (uSkyTex > 0.5 && R.z > 0.0) {
            vec3 pr = camProject(R);
            vec2 out2 = max(max(-pr.xy, pr.xy - 1.0), 0.0);
            float wgt = (1.0 - smoothstep(0.0, 0.2, max(out2.x, out2.y))) * smoothstep(uHorizon - 0.004, uHorizon + 0.006, pr.y);
            if (wgt > 0.0) c = mix(base, toLinear(wSky(clamp(pr.xy, 0.001, 0.999)).rgb), wgt);
        }
        refl += min(c, base + 0.05 + 0.6 * (1.0 - uNight));                    // a star is a stroke in the water, not a scratch
    }
    refl /= float(taps);
    vec3 R0v = reflect(rd, normalize(vec3(-slope.x * 0.5, 1.0, -slope.y * 0.5)));
    R0v.y = abs(R0v.y) + 0.0004; R0v = normalize(R0v);
    vec3 wheelRefl = wheels(R0v, rough * 1.3 + 0.012 * smoothstep(0.0, 0.3, el));
    float F = mix(fresnel(dot(-rd, n), 0.02), 1.0, 0.22);
    vec3 deep = vec3(0.01, 0.028, 0.038) * (uAmbient * 1.7 + uKeyColor * 0.12);
    vec3 col = mix(deep, refl, F);
    col += road(rd, slope, uSunDir, uSunColor) + road(rd, slope, uMoonDir, uMoonColor * 2.5);
    col += (uSkyHorizon + uAmbient) * dr.z * 0.2;
    col = buoy(col, rd, t, slope);
    // distance: the far water is the colour of the sky it meets
    vec3 far = skyAt(vec2(uv.x, uHorizon + 0.004));
    col = mix(col, far, haze(t, 0.00011));
    // the wheel in the water is light, and light crosses the haze: it meets its own rings at the horizon line
    col += wheelRefl * F + lampGlow(rd) + lampRoad(rd, slope);
    return finish(col, 1.0, uv);
}
