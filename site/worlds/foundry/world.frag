// The steam works. Eraserhead-inspired industrial decay: wet brick kilns, tall iron smokestacks,
// a distant girder viaduct, slow drifting steam plumes, and oil-sheened puddles on cracked concrete
// reflecting the real sky and one solitary tungsten work lamp after dark.
#include <noise>
#include <light>
#include <post>

const float EYE = 1.85;
const vec3 LAMP_COL = vec3(1.45, 0.92, 0.42);
const vec3 FURNACE_COL = vec3(1.15, 0.48, 0.18);

// ---- distant industrial skyline: sawtooth roofs, gasometer, water tower, tall stacks ----------
vec4 factoryLayer(vec3 rd, float D, float seed, float scaleH, float fogK, bool withStacks) {
    float az = rd.x / rd.z;
    float X = az * D + seed * 311.0;
    float Y = rd.y / rd.z * D + EYE;
    if (Y < -2.0 || Y > 190.0) return vec4(0.0);
    float px = max(D * 2.0 * uFov / uResolution.y * 0.75, 0.08);

    // industrial block cells along X
    float blockW = 36.0 * scaleH;
    float cell = floor(X / blockW);
    float lx = X - cell * blockW;
    float r1 = hash11(cell * 17.3 + seed * 41.0);
    float r2 = hash11(cell * 31.7 + seed * 89.0);
    float r3 = hash11(cell * 53.1 + seed * 13.0);

    // base warehouse wall + sawtooth or arched kiln roofline
    float baseH = (12.0 + 18.0 * r1) * scaleH;
    float roof = baseH;
    if (r2 < 0.42) {
        // sawtooth factory bays
        float tooth = fract(lx / (blockW * 0.333));
        roof += (1.0 - tooth) * 5.2 * scaleH;
    } else if (r2 < 0.72) {
        // stepped warehouse + monitor skylight
        float mid = step(blockW * 0.22, lx) * step(lx, blockW * 0.78);
        roof += mid * 4.5 * scaleH;
    } else {
        // low brick wall gap between yards
        roof *= 0.45;
    }

    float cov = smoothstep(px, -px, Y - roof);
    float isStack = 0.0;
    float stackX = 0.0;

    // tall tapered brick/iron smokestacks rising cleanly into the real sky
    if (withStacks) {
        float scell = floor(X / 115.0);
        for (int k = -1; k <= 1; k++) {
            float sc = scell + float(k);
            float sh = hash11(sc * 71.3 + seed * 19.0);
            if (sh < 0.38) continue;
            float sx0 = (sc + 0.25 + 0.5 * hash11(sc * 19.1 + seed)) * 115.0;
            float stH = (56.0 + 48.0 * hash11(sc * 43.7 + seed)) * scaleH;
            float stW = mix(3.8, 1.85, clamp(Y / max(stH, 1.0), 0.0, 1.0)) * scaleH;
            float dStack = abs(X - sx0) - stW;
            // iron flange ring near crown
            float crown = smoothstep(2.2, 0.0, abs(Y - stH * 0.94)) * 0.55 * scaleH;
            float cS = smoothstep(px, -px, dStack - crown) * smoothstep(px, -px, Y - stH);
            if (cS > cov) {
                cov = cS;
                isStack = 1.0;
                stackX = (X - sx0) / max(stW, 0.1);
            }
        }
    }

    // girder bridge silhouette spanning the middle distance
    if (!withStacks && Y > 18.0 * scaleH && Y < 26.5 * scaleH) {
        float deck = smoothstep(px, -px, abs(Y - 21.5 * scaleH) - 1.35 * scaleH);
        float topChord = smoothstep(px, -px, abs(Y - 25.4 * scaleH) - 0.55 * scaleH);
        float gx = fract(X / (7.5 * scaleH));
        float diag1 = smoothstep(px, -px, abs((Y - 21.5 * scaleH) / (3.9 * scaleH) - gx) * 3.0 - 0.28);
        float diag2 = smoothstep(px, -px, abs((Y - 21.5 * scaleH) / (3.9 * scaleH) - (1.0 - gx)) * 3.0 - 0.28);
        float truss = max(max(deck, topChord), max(diag1, diag2) * step(21.5 * scaleH, Y) * step(Y, 25.5 * scaleH));
        cov = max(cov, truss);
    }

    cov *= smoothstep(-px, px, Y);
    if (cov < 0.004) return vec4(0.0);

    // monochrome soot-stained brick & iron shading
    float brick = vnoise(vec2(X * 0.45, Y * 1.2 + seed * 7.0));
    float grime = fbm(vec2(X * 0.06, Y * 0.09 + seed), 3);
    vec3 alb = vec3(0.042, 0.041, 0.044) * (0.65 + 0.5 * grime) * (0.85 + 0.3 * brick);
    vec3 n = isStack > 0.5
        ? normalize(vec3(clamp(stackX, -0.95, 0.95), 0.12, -sqrt(max(0.05, 1.0 - stackX * stackX))))
        : normalize(vec3((brick - 0.5) * 0.25, 0.22, -0.94));
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5);
    vec3 lit = alb * (uAmbient * 0.85 + uKeyColor * (0.16 + 0.65 * max(dot(n, uKeyDir), 0.0)) + rim * uKeyColor * 0.28);

    // sparse dim factory clerestory windows lit after dusk
    if (isStack < 0.5 && r2 < 0.72 && Y > 3.5 * scaleH && Y < baseH - 2.5 * scaleH) {
        float wx = fract(lx / (4.4 * scaleH));
        float wy = fract(Y / (4.8 * scaleH));
        float pane = step(0.24, wx) * step(wx, 0.76) * step(0.28, wy) * step(wy, 0.78);
        float wHash = hash12(vec2(floor(lx / (4.4 * scaleH)) + cell * 19.0, floor(Y / (4.8 * scaleH)) + seed * 11.0));
        float on = step(0.84, wHash) * smoothstep(0.18, 0.68, uNight);
        float flicker = 0.92 + 0.08 * sin(uTime * 1.7 + wHash * 40.0);
        lit += mix(FURNACE_COL, LAMP_COL, fract(wHash * 13.7)) * pane * on * flicker * 0.42;
    }

    // subtle snow rim on flat roofs when snow is on the ground
    float roofEdge = smoothstep(1.8 * scaleH, 0.0, abs(Y - roof)) * (1.0 - isStack);
    lit = mix(lit, vec3(0.45, 0.48, 0.52) * (uAmbient + uKeyColor * 0.25), roofEdge * uSnowCover * 0.55);

    // desaturate slightly toward silver-gelatin industrial mood
    float g = luma(lit);
    lit = mix(lit, vec3(g) * vec3(0.98, 0.99, 1.02), 0.35);
    lit = mix(lit, fogColor(rd), haze(D, fogK) * (1.0 - 0.55 * uNight * (1.0 - uFog)));
    return vec4(lit * cov, cov);
}

// ---- slow drifting steam plumes rising from the stacks into the sky --------------------------
vec4 steamPlumes(vec3 rd) {
    if (rd.y < 0.0) return vec4(0.0);
    float az = rd.x / rd.z;
    float D = 420.0;
    float X = az * D + 311.0;
    float Y = rd.y / rd.z * D + EYE;
    float windDir = uWind.x >= 0.0 ? 1.0 : -1.0;
    float windMag = 0.45 + 1.1 * length(uWind);
    float dens = 0.0;

    float scell = floor(X / 115.0);
    for (int k = -2; k <= 1; k++) {
        float sc = scell + float(k);
        float sh = hash11(sc * 71.3 + 19.0);
        if (sh < 0.38) continue;
        float sx0 = (sc + 0.25 + 0.5 * hash11(sc * 19.1 + 1.0)) * 115.0;
        float stH = 56.0 + 48.0 * hash11(sc * 43.7 + 1.0);
        float dy = Y - stH;
        if (dy < -2.0 || dy > 105.0) continue;
        float driftX = (X - sx0) - windDir * pow(max(dy, 0.0), 1.18) * 0.42 * windMag;
        float spread = 2.6 + max(dy, 0.0) * 0.44;
        float core = exp(-(driftX * driftX) / (2.0 * spread * spread)) * smoothstep(-1.5, 4.0, dy) * smoothstep(105.0, 12.0, dy);
        if (core < 0.01) continue;
        vec2 q = vec2(X * 0.045 - windDir * uTime * 0.08, dy * 0.055 - uTime * 0.11);
        float billow = smoothstep(0.22, 0.78, fbm(q + sc * 3.1, 3));
        dens += core * billow * 0.46;
    }
    dens = clamp(dens, 0.0, 0.62);
    if (dens < 0.005) return vec4(0.0);
    vec3 col = mix(fogColor(rd), uAmbient * 0.72 + uKeyColor * 0.22, 0.55);
    col = mix(col, vec3(luma(col)), 0.4);
    return vec4(col * dens, dens);
}

// ---- solitary warm tungsten yard lamp on the left mid-ground ---------------------------------
vec3 lampPos() { return vec3(-18.0, 7.2, 62.0); }
vec3 lampGlow(vec3 rd) {
    float on = smoothstep(0.08, 0.55, uNight);
    if (on < 0.005) return vec3(0.0);
    vec3 toL = normalize(lampPos() - vec3(0.0, EYE, 0.0));
    float d = length(rd - toL);
    float hum = 0.94 + 0.06 * sin(uTime * 11.0) * sin(uTime * 2.3);
    float core = exp(-d * d / 0.000018) * 2.6;
    float halo = exp(-d / (0.022 + 0.045 * uFog + 0.02 * uRain)) * (0.28 + 0.42 * uFog);
    return LAMP_COL * (core + halo) * on * hum;
}

vec4 yardAbove(vec3 rd) {
    vec4 farL = factoryLayer(rd, 980.0, 2.0, 1.35, 0.00055, false);
    vec4 midL = factoryLayer(rd, 420.0, 1.0, 1.0, 0.00048, true);
    vec4 stm = steamPlumes(rd);
    // composite back-to-front: far -> steam -> mid
    vec4 acc = farL;
    acc.rgb = acc.rgb * (1.0 - stm.a) + stm.rgb;
    acc.a = acc.a + stm.a * (1.0 - acc.a);
    acc.rgb = acc.rgb * (1.0 - midL.a) + midL.rgb;
    acc.a = acc.a + midL.a * (1.0 - acc.a);
    return acc;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    if (rd.y >= 0.0) {
        vec4 c = yardAbove(rd);
        vec3 g = lampGlow(rd);
        float a = clamp(c.a + luma(g) * 1.4, 0.0, 1.0);
        return finish(a > 0.0 ? (c.rgb + g) / a : vec3(0.0), a, uv);
    }

    // cracked concrete industrial yard with dark rainwater puddles
    float t = EYE / -rd.y;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float puddleN = fbm(P.xz * 0.065 + vec2(3.1, 7.4), 3);
    float wet = smoothstep(0.46 - 0.24 * uRain, 0.62 - 0.18 * uRain, puddleN);
    float crack = smoothstep(0.035, 0.006, abs(vnoise(P.xz * 0.42) - 0.5));
    float grain = vnoise(P.xz * 2.4);

    // normal: almost mirror-flat in puddles, gritty concrete elsewhere
    vec2 slope = vec2(gnoise(P.xz * 0.6 + uTime * 0.06), gnoise(P.xz * 0.6 + vec2(9.2, -uTime * 0.05))) * (0.004 + 0.014 * uRain);
    vec3 nWet = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 nDry = normalize(vec3((grain - 0.5) * 0.14, 1.0, (vnoise(P.xz * 2.4 + 4.1) - 0.5) * 0.14));
    vec3 n = normalize(mix(nDry, nWet, wet));

    // concrete albedo (monochrome dark wet asphalt/concrete)
    vec3 concrete = vec3(0.032, 0.033, 0.035) * (0.72 + 0.45 * grain) * (1.0 - 0.45 * wet) * (1.0 - 0.5 * crack);
    vec3 col = concrete * (uAmbient * 0.95 + uKeyColor * (0.12 + 0.5 * max(uKeyDir.y, 0.0)));
    col = mix(col, vec3(0.42, 0.44, 0.48) * (uAmbient * 0.9 + uKeyColor * 0.2), uSnowCover * (1.0 - wet) * 0.65);

    // reflections in puddles of real sky + factory silhouette + lamp
    vec3 R = reflect(rd, n);
    R.y = abs(R.y) + 0.0006;
    R = normalize(R);
    vec3 skyR = skyDir(R);
    vec4 yardR = yardAbove(R);
    vec3 refl = skyR * (1.0 - yardR.a) + yardR.rgb + lampGlow(R) * 0.85;
    float F = fresnel(dot(-rd, n), 0.025);
    col = mix(col, refl, wet * mix(0.28, 0.92, F));

    // warm tungsten pool cast onto the wet concrete under the lamp
    float lampOn = smoothstep(0.08, 0.55, uNight);
    vec3 toL = lampPos() - P;
    float d2 = dot(toL, toL);
    vec3 lDir = normalize(toL);
    float pool = 180.0 / (d2 + 45.0);
    float spec = specular(n, -rd, lDir, mix(0.45, 0.07, wet)) * (0.35 + 1.4 * wet);
    col += LAMP_COL * (pool * 0.055 + spec * 1.1) * lampOn;

    // silver-gelatin industrial grade + ground mist
    col = mix(col, vec3(luma(col)) * vec3(0.98, 0.99, 1.02), 0.25);
    col = aerial(col, rd, t, 0.00095);
    col = mix(col, fogColor(rd) * (0.75 + 0.25 * uNight), lowMist(vec3(0.0, EYE, 0.0), rd, t, 0.0055, 0.24) * 0.6);
    return finish(col, 1.0, uv);
}
