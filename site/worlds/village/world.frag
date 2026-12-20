// Hearth lane. A quiet village of pitched roofs, one stone spire, gentle hills behind, and warm
// amber hearth windows glowing above a dew-damp cobblestone lane under the real sky.
#include <noise>
#include <light>
#include <post>

const float EYE = 1.65;
const vec3 HEARTH = vec3(1.5, 0.92, 0.38);

// ---- distant hills behind the village ---------------------------------------------------------
vec4 hills(vec3 rd) {
    float az = rd.x / rd.z;
    float D = 1450.0;
    float X = az * D;
    float Y = rd.y / rd.z * D + EYE;
    float ridge = 42.0 + 48.0 * fbm(vec2(X * 0.0012 + 2.3, 1.7), 3) + 14.0 * vnoise(vec2(X * 0.005, 4.1));
    float px = D * 2.0 * uFov / uResolution.y * 0.8;
    float cov = smoothstep(px, -px, Y - ridge) * smoothstep(-px, px, Y);
    if (cov < 0.004) return vec4(0.0);
    vec3 alb = vec3(0.022, 0.032, 0.028);
    vec3 lit = alb * (uAmbient * 0.9 + uKeyColor * (0.1 + 0.35 * max(uKeyDir.y, 0.0)));
    lit = mix(lit, vec3(0.5, 0.54, 0.6) * (uAmbient + uKeyColor * 0.25), uSnowCover * smoothstep(55.0, 95.0, Y) * 0.7);
    lit = mix(lit, fogColor(rd), haze(D, 0.00048) * (1.0 - 0.65 * uNight * (1.0 - uFog)));
    return vec4(lit * cov, cov);
}

// ---- village houses: pitched gable roofs, chimneys, warm windows, and one stone spire --------
vec4 villageLayer(vec3 rd, float D, float seed, float scaleH, bool withSpire) {
    float az = rd.x / rd.z;
    float X = az * D + seed * 173.0;
    float Y = rd.y / rd.z * D + EYE;
    if (Y < -1.0 || Y > 85.0) return vec4(0.0);
    float px = max(D * 2.0 * uFov / uResolution.y * 0.75, 0.05);

    float plotW = 16.0 * scaleH;
    float c = floor(X / plotW);
    float lx = (X - c * plotW) / plotW;
    vec3 r = hash32(vec2(c * 23.1 + seed * 19.0, seed * 5.3));
    float r4 = hash11(c * 47.9 + seed * 11.0);

    // gentle hillside base rising on the flanks into the valley
    float valley = 1.0 + 0.000012 * X * X;
    float hillBase = (2.8 + 5.8 * vnoise(vec2(X * 0.012 + seed, 2.0))) * scaleH * min(valley, 2.6);
    float cov = smoothstep(px, -px, Y - hillBase);
    float isRoof = 0.0;
    float isSpire = 0.0;
    float isTree = 0.0;

    float wallH = hillBase + (4.2 + 5.2 * r.x) * scaleH;
    float pitch = r4 < 0.35 ? (1.8 + 1.4 * r.y) : (3.6 + 3.2 * r.y);
    float peakH = wallH + pitch * scaleH;
    // organic clustering: some houses touch neighbors, some leave gardens with dark trees
    float padL = r4 < 0.45 ? 0.0 : (0.08 + 0.14 * r.z);
    float padR = r.y < 0.45 ? 0.0 : (0.06 + 0.14 * r4);

    if (r.x > 0.2 && lx > padL && lx < 1.0 - padR) {
        float u = (lx - padL) / max(1.0 - padL - padR, 0.12);
        // mix gable roofs and wide hipped alpine barns
        float roofY = r4 < 0.32
            ? mix(wallH, peakH, smoothstep(0.0, 0.25, u) * smoothstep(1.0, 0.75, u))
            : mix(wallH, peakH, 1.0 - abs(u * 2.0 - 1.0));
        float chim = step(0.42, r.z) * smoothstep(px, -px, abs(u - 0.72) * plotW - 0.48 * scaleH) * smoothstep(px, -px, Y - (peakH + 1.3 * scaleH)) * step(wallH, Y);
        float hCov = max(smoothstep(px, -px, Y - roofY), chim);
        if (hCov > cov) {
            cov = hCov;
            isRoof = step(wallH, Y);
        }
    } else if (r.x <= 0.2 || lx <= padL) {
        // dark cypress / spruce trees between cottages
        float tx = abs(lx - 0.5) * plotW;
        float tH = hillBase + (9.5 + 7.0 * r.y) * scaleH;
        float fracY = clamp((Y - hillBase) / max(tH - hillBase, 1.0), 0.0, 1.0);
        float tW = (2.6 * (1.0 - fracY) + 0.45 * sin(fracY * 22.0 + r.z * 9.0)) * scaleH;
        float tCov = smoothstep(px, -px, tx - tW) * step(hillBase - 0.5, Y) * smoothstep(px, -px, Y - tH);
        if (tCov > cov) { cov = tCov; isTree = 1.0; }
    }

    // one quiet stone church spire right of centre
    if (withSpire) {
        float spX = 48.0;
        float towerH = hillBase + 16.5;
        float spireTop = towerH + 16.0;
        float dTower = abs(X - spX) - 3.1;
        float tCov = smoothstep(px, -px, dTower) * smoothstep(px, -px, Y - towerH);
        float sFrac = clamp((Y - towerH) / max(spireTop - towerH, 1.0), 0.0, 1.0);
        float dSpire = abs(X - spX) - (3.1 * (1.0 - sFrac));
        float sCov = smoothstep(px, -px, dSpire) * step(towerH - 0.2, Y) * smoothstep(px, -px, Y - spireTop);
        float cSp = max(tCov, sCov);
        if (cSp > cov) {
            cov = cSp;
            isSpire = 1.0;
            isRoof = step(towerH, Y);
        }
    }

    cov *= smoothstep(-px, px, Y);
    if (cov < 0.004) return vec4(0.0);

    vec3 wallAlb = vec3(0.055, 0.05, 0.044) * (0.8 + 0.35 * vnoise(vec2(X * 0.6, Y * 0.6)));
    vec3 roofAlb = vec3(0.032, 0.034, 0.04) * (0.85 + 0.3 * vnoise(vec2(X * 1.1, Y * 1.1)));
    vec3 alb = mix(wallAlb, roofAlb, isRoof);
    vec3 lit = alb * (uAmbient * 0.95 + uKeyColor * (0.14 + 0.55 * max(uKeyDir.y, 0.0)));
    // snow resting on pitched roofs
    lit = mix(lit, vec3(0.58, 0.61, 0.67) * (uAmbient + uKeyColor * 0.28), isRoof * uSnowCover * 0.8);

    // warm hearth windows glowing softly after dusk
    float nightVis = smoothstep(0.05, 0.55, uNight);
    if (nightVis > 0.005 && isRoof < 0.5 && isSpire < 0.5 && isTree < 0.5 && r.x > 0.2 && lx > padL && lx < 1.0 - padR && Y > hillBase + 1.2 * scaleH && Y < wallH - 0.9 * scaleH) {
        float u = (lx - padL) / max(1.0 - padL - padR, 0.12);
        float wx = fract(u * 3.0);
        float wy = fract((Y - hillBase) / (2.7 * scaleH));
        float pane = step(0.3, wx) * step(wx, 0.7) * step(0.28, wy) * step(wy, 0.74);
        float wh = hash12(vec2(floor(u * 3.0) + c * 17.0, floor((Y - hillBase) / (2.7 * scaleH)) + seed * 9.0));
        float on = step(0.58, wh) * nightVis;
        float glow = 0.92 + 0.08 * sin(uTime * 0.9 + wh * 25.0);
        lit += HEARTH * pane * on * glow * 0.85;
    }

    lit = mix(lit, fogColor(rd), haze(D, 0.00052) * (1.0 - 0.62 * uNight * (1.0 - uFog)));
    return vec4(lit * cov, cov);
}

// ---- gentle valley evening mist ---------------------------------------------------------------
vec4 valleyMist(vec3 rd) {
    if (rd.y < 0.0 || rd.y > 0.18) return vec4(0.0);
    float az = rd.x / rd.z;
    float w = fbm(vec2(az * 3.2 + uTime * 0.015, rd.y * 22.0), 3);
    float band = exp(-rd.y * 28.0) * smoothstep(0.25, 0.8, w) * (0.2 + 0.45 * uFog + 0.15 * uNight);
    vec3 col = mix(fogColor(rd), uAmbient * 0.75, 0.45);
    return vec4(col * band, band);
}

vec4 above(vec3 rd) {
    vec4 h = hills(rd);
    vec4 vFar = villageLayer(rd, 360.0, 2.0, 1.15, false);
    vec4 m = valleyMist(rd);
    vec4 vNear = villageLayer(rd, 195.0, 1.0, 1.0, true);
    vec4 acc = h;
    acc.rgb = acc.rgb * (1.0 - vFar.a) + vFar.rgb;
    acc.a = acc.a + vFar.a * (1.0 - acc.a);
    acc.rgb = acc.rgb * (1.0 - m.a) + m.rgb;
    acc.a = acc.a + m.a * (1.0 - acc.a);
    acc.rgb = acc.rgb * (1.0 - vNear.a) + vNear.rgb;
    acc.a = acc.a + vNear.a * (1.0 - acc.a);
    return acc;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    if (rd.y >= 0.0) {
        vec4 c = above(rd);
        return finish(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a, uv);
    }

    // narrow cobblestone village lane curving softly toward the houses, flanked by dark meadow
    float t = EYE / -rd.y;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float laneCenter = 2.6 * sin(P.z * 0.025);
    float laneMask = smoothstep(3.4, 2.2, abs(P.x - laneCenter));

    // cobblestones vs dark meadow grass
    vec2 cobbleCell = fract(P.xz * vec2(2.4, 3.1));
    float mortar = smoothstep(0.08, 0.18, cobbleCell.x) * smoothstep(0.08, 0.18, 1.0 - cobbleCell.x)
                 * smoothstep(0.08, 0.18, cobbleCell.y) * smoothstep(0.08, 0.18, 1.0 - cobbleCell.y);
    float stoneVar = hash12(floor(P.xz * vec2(2.4, 3.1)));
    vec3 stoneAlb = vec3(0.042, 0.04, 0.038) * (0.7 + 0.45 * stoneVar) * (0.55 + 0.45 * mortar);
    vec3 grassAlb = vec3(0.02, 0.032, 0.022) * (0.75 + 0.4 * fbm(P.xz * 0.35, 2));
    vec3 alb = mix(grassAlb, stoneAlb, laneMask);

    float wet = laneMask * (0.28 + 0.55 * uRain);
    vec3 n = normalize(vec3((stoneVar - 0.5) * 0.12 * laneMask, 1.0, (vnoise(P.xz * 2.0) - 0.5) * 0.12));
    vec3 col = alb * (uAmbient * 0.95 + uKeyColor * (0.12 + 0.5 * max(uKeyDir.y, 0.0)));
    col = mix(col, vec3(0.5, 0.54, 0.6) * (uAmbient + uKeyColor * 0.25), uSnowCover * (1.0 - laneMask * 0.45) * 0.72);

    // soft sky & hearth reflection on damp cobblestones
    if (wet > 0.02) {
        vec3 R = reflect(rd, n);
        R.y = abs(R.y) + 0.0006;
        R = normalize(R);
        vec3 skyR = skyDir(R);
        vec4 vR = above(R);
        float F = fresnel(dot(-rd, n), 0.025);
        col = mix(col, skyR * (1.0 - vR.a) + vR.rgb, wet * mix(0.2, 0.72, F));
    }

    // warm lantern glow near the bend in the lane after dusk
    float nightVis = smoothstep(0.08, 0.55, uNight);
    vec3 lp = vec3(-2.6, 3.1, 28.0);
    float d2 = dot(lp - P, lp - P);
    col += HEARTH * (38.0 / (d2 + 16.0)) * 0.06 * nightVis;

    col = aerial(col, rd, t, 0.0008);
    col = mix(col, fogColor(rd) * (0.8 + 0.2 * uNight), lowMist(vec3(0.0, EYE, 0.0), rd, t, 0.0045, 0.28) * 0.5);
    return finish(col, 1.0, uv);
}
