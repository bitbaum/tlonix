// Rain quarter. Stepped raw-concrete towers silhouetted against the real sky, solitary warm
// apartment windows after dusk, and a rain-slicked avenue holding smeared reflections of streetlamps
// and stars.
#include <noise>
#include <light>
#include <post>

const float EYE = 1.75;
const vec3 WIN_WARM = vec3(1.35, 0.88, 0.45);
const vec3 WIN_COOL = vec3(0.65, 0.85, 1.15);
const vec3 SODIUM = vec3(1.5, 0.82, 0.32);

// ---- one skyline plane of brutalist slabs and stepped towers ----------------------------------
vec4 cityBand(vec3 rd, float D, float seed, float maxH, float fogK, float winScale) {
    float az = rd.x / rd.z;
    float X = az * D + seed * 419.0;
    float Y = rd.y / rd.z * D + EYE;
    if (Y < -2.0 || Y > maxH * 1.45) return vec4(0.0);
    float px = max(D * 2.0 * uFov / uResolution.y * 0.75, 0.08);

    float slot = 26.0 * (D / 460.0);
    float c = floor(X / slot);
    float lx = (X - c * slot) / slot;
    vec3 r = hash32(vec2(c * 13.3 + seed * 37.0, seed * 7.1));
    // leave clear sky avenues so the upper frame breathes
    if (r.x < 0.22) return vec4(0.0);

    float pad = 0.08 + 0.1 * r.y;
    float wMask = smoothstep(px / slot, -px / slot, pad - lx) * smoothstep(px / slot, -px / slot, lx - (1.0 - pad));
    // stepped brutalist silhouette (main block + set-back penthouse / elevator core)
    float h1 = maxH * (0.28 + 0.62 * r.x * r.x);
    float h2 = h1 + maxH * 0.16 * step(0.45, r.z);
    float inCore = step(0.28 + 0.12 * r.y, lx) * step(lx, 0.72 - 0.08 * r.z);
    float h = mix(h1, h2, inCore);
    // subtle rooftop antenna on tall blocks
    float ant = step(0.76, r.z) * smoothstep(px, -px, abs(lx - 0.5) * slot - 0.35) * smoothstep(px, -px, Y - (h + 10.0));
    float cov = max(wMask * smoothstep(px, -px, Y - h), ant) * smoothstep(-px, px, Y);
    if (cov < 0.004) return vec4(0.0);

    // raw board-formed concrete bands + dark shadow recess
    float floorH = 3.4 * winScale;
    float fy = fract(Y / floorH);
    float slabBand = smoothstep(0.16, 0.24, fy) * smoothstep(0.96, 0.88, fy);
    float tex = 0.82 + 0.32 * vnoise(vec2(X * 0.22, Y * 0.38));
    vec3 concrete = vec3(0.036, 0.04, 0.048) * tex * (0.72 + 0.28 * slabBand);
    float sideFace = step(0.76, lx);
    vec3 n = normalize(vec3(sideFace > 0.5 ? 0.75 : -0.15, 0.12, -0.9));
    vec3 lit = concrete * (uAmbient * 0.92 + uKeyColor * (0.1 + 0.55 * max(dot(n, uKeyDir), 0.0)));

    // lit apartment windows: sparse, human, mostly warm tungsten with occasional cool desk glow
    float nightVis = smoothstep(0.05, 0.55, uNight);
    if (nightVis > 0.005 && Y > floorH * 1.2 && Y < h1 - floorH * 0.8 && lx > pad + 0.06 && lx < 1.0 - pad - 0.06) {
        float colW = 2.6 * winScale;
        float wx = fract((X - c * slot) / colW);
        float winShape = step(0.2, wx) * step(wx, 0.8) * step(0.32, fy) * step(fy, 0.8);
        vec2 wid = vec2(floor(X / colW), floor(Y / floorH) + seed * 31.0);
        float wh = hash12(wid);
        float on = step(0.84, wh) * nightVis;
        vec3 wc = mix(WIN_WARM, WIN_COOL, step(0.965, wh)) * (0.65 + 0.5 * fract(wh * 29.3));
        lit += wc * winShape * on * 0.85;
    }

    // aviation warning beacon on the tallest antennas
    if (ant > 0.4 && Y > h + 8.5) {
        float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 1.4 + c * 2.1), 4.0);
        lit += vec3(1.5, 0.12, 0.08) * pulse * smoothstep(0.1, 0.5, uNight);
    }

    lit = mix(lit, fogColor(rd), haze(D, fogK) * (1.0 - 0.52 * uNight * (1.0 - uFog)));
    return vec4(lit * cov, cov);
}

vec4 skyline(vec3 rd) {
    vec4 farC = cityBand(rd, 920.0, 3.0, 125.0, 0.00062, 1.35);
    vec4 midC = cityBand(rd, 460.0, 1.0, 82.0, 0.00052, 1.0);
    vec4 acc = farC;
    acc.rgb = acc.rgb * (1.0 - midC.a) + midC.rgb;
    acc.a = acc.a + midC.a * (1.0 - acc.a);
    return acc;
}

// ---- row of sodium avenue lamps receding along both curbs -------------------------------------
vec3 streetLamps(vec3 rd) {
    float on = smoothstep(0.05, 0.5, uNight);
    if (on < 0.005 || rd.y < -0.02) return vec3(0.0);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        float z = 34.0 + float(i) * 44.0;
        for (int s = -1; s <= 1; s += 2) {
            vec3 lp = vec3(float(s) * 10.5, 6.2, z);
            vec3 toL = normalize(lp - vec3(0.0, EYE, 0.0));
            float d = length(rd - toL);
            float att = 1.0 / (1.0 + z * 0.015);
            sum += SODIUM * (exp(-d * d / 0.000014) * 2.2 + exp(-d / (0.016 + 0.03 * uFog + 0.015 * uRain)) * (0.22 + 0.35 * uFog)) * att;
        }
    }
    return sum * on;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    if (rd.y >= 0.0) {
        vec4 c = skyline(rd);
        vec3 g = streetLamps(rd);
        float a = clamp(c.a + luma(g) * 1.3, 0.0, 1.0);
        return finish(a > 0.0 ? (c.rgb + g) / a : vec3(0.0), a, uv);
    }

    // rain-slicked dark asphalt avenue with subtle lane marks and curbs
    float t = EYE / -rd.y;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float onRoad = smoothstep(10.8, 9.8, abs(P.x));
    float wet = clamp(0.45 + 0.45 * uRain + 0.22 * fbm(P.xz * 0.14, 2), 0.25, 0.95);
    float micro = vnoise(P.xz * 5.2);

    vec2 slope = vec2(gnoise(P.xz * 1.1 + uTime * 0.05), gnoise(P.xz * 1.1 + vec2(6.3, -uTime * 0.05))) * (0.007 + 0.016 * uRain);
    vec3 n = normalize(vec3(-slope.x * (1.2 - 0.6 * wet), 1.0, -slope.y * (1.2 - 0.6 * wet)));

    vec3 asphalt = mix(vec3(0.026, 0.028, 0.032), vec3(0.018, 0.02, 0.024), onRoad) * (0.78 + 0.35 * micro);
    // worn dashed centre line
    float dash = smoothstep(0.14, 0.06, abs(P.x)) * step(0.45, fract(P.z * 0.07)) * onRoad;
    asphalt = mix(asphalt, vec3(0.16, 0.15, 0.13), dash * 0.45);
    vec3 col = asphalt * (uAmbient * 0.95 + uKeyColor * (0.1 + 0.45 * max(uKeyDir.y, 0.0)));
    col = mix(col, vec3(0.44, 0.47, 0.52) * (uAmbient + uKeyColor * 0.2), uSnowCover * (1.0 - onRoad * 0.7) * 0.6);

    // vertically smeared reflections on wet street
    vec3 R = reflect(rd, n);
    R.y = abs(R.y) + 0.0005;
    R = normalize(R);
    vec3 skyR = skyDir(R);
    vec4 cityR = skyline(R);
    vec3 refl = skyR * (1.0 - cityR.a) + cityR.rgb + streetLamps(R) * 0.45 * smoothstep(10.0, 28.0, t);
    float F = fresnel(dot(-rd, n), 0.03);
    col = mix(col, refl, wet * mix(0.22, 0.85, F));

    // warm sodium pools along the wet curbs
    float lampOn = smoothstep(0.05, 0.5, uNight);
    if (lampOn > 0.005) {
        float edgeFade = smoothstep(8.0, 24.0, t);
        for (int i = 0; i < 4; i++) {
            float z = 34.0 + float(i) * 44.0;
            for (int s = -1; s <= 1; s += 2) {
                vec3 lp = vec3(float(s) * 10.5, 6.2, z);
                vec3 toL = lp - P;
                float d2 = dot(toL, toL);
                float sp = specular(n, -rd, normalize(toL), mix(0.36, 0.14, wet));
                col += SODIUM * (55.0 / (d2 + 45.0) * 0.035 + sp * 0.35 * wet) * lampOn * edgeFade;
            }
        }
    }

    col = aerial(col, rd, t, 0.00085);
    return finish(col, 1.0, uv);
}
