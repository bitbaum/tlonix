// Lake of stars. Still water that holds the real sky, under old firs.
// Nothing here is a picture: the far shore is three ranks of firs drawn from a profile function,
// the water is a plane whose ripples bend the true sky (uSky) by Fresnel's law, and the one warm
// light on the far shore is the only colour the World adds of its own.
#include <noise>
#include <light>
#include <post>

const float EYE = 1.7;                       // metres above the water

// ---- firs -------------------------------------------------------------------------------------
// One old fir, drawn bough by bough. q.x is the distance from the trunk and q.y the height, both
// as fractions of the tree's height (q.y 0 at the foot .. 1 at the tip); e is one pixel in those units.
// Whorls of boughs leave the trunk, sweep down and out and lift at the tip; needles hang under each.
// Returns coverage in x and a light term in y (1 on the top of a bough, 0 beneath it).
vec2 fir(vec2 q, float id, float e) {
    float N = 14.0 + floor(9.0 * hash11(id + 1.0));
    float side = q.x < 0.0 ? 0.0 : 1.0, x = abs(q.x);
    float spread = (0.165 + 0.08 * hash11(id + 2.0)) * (1.0 - 0.3 * hash11(id + 8.0 + side));   // lopsided
    float droop = 0.5 + 0.6 * hash11(id + 3.0);
    float foot = 0.06 + 0.2 * hash11(id + 4.0) * hash11(id + 4.5);                             // some are bare far up
    float crown = hash11(id + 5.5) < 0.14 ? 0.8 + 0.1 * hash11(id + 6.5) : 1.0;                // a broken top
    float cov = smoothstep(e, -e, x - (0.0025 + 0.008 * (1.0 - q.y))) * step(q.y, crown);     // trunk and leader
    float lightT = 0.3;
    float j0 = floor(q.y * N);
    for (int k = 0; k < 5; k++) {
        float j = j0 + float(k);
        if (j >= N) break;
        vec3 r = hash32(vec2(j + side * 57.0, id));
        float yj = (j + 0.15 + 0.7 * r.x) / N;
        if (yj < foot || yj > crown || r.z < 0.1) continue;                                    // no bough here
        float old = smoothstep(0.45, 0.1, yj);                                                 // the low boughs: longer, sparser, hanging
        float L = spread * pow(1.0 - yj, 0.9) * (0.4 + 0.9 * r.y) * (1.0 - 0.35 * old * r.z);
        float u = x / max(L, 1e-4);
        if (u > 1.15) continue;
        float line = yj - droop * (1.0 + 0.6 * old) * (0.7 + 0.6 * r.z) * L * pow(u, 1.25) + 0.24 * L * u * u * u * u;
        float n = vnoise(vec2(x * 230.0 + j * 3.1, id + side));
        float th = (0.6 / N) * (1.15 - 0.8 * u) * (0.5 + 0.95 * n) * min(1.0, L / 0.035) * (1.0 - 0.45 * old);
        float end = smoothstep(1.0 + 0.12 * n, 0.88 + 0.12 * n, u);
        float c = smoothstep(-e, e, q.y - (line - th * 1.5)) * smoothstep(e, -e, q.y - (line + th * 0.4)) * end;
        if (c > cov) { cov = c; lightT = smoothstep(line - th * 0.6, line + th * 0.4, q.y); }
    }
    return vec2(cov, lightT);
}
// A rank of firs along the ground line y = 0. X, Y in metres at the rank's distance.
// Returns coverage; vOut is the height fraction and lightOut the bough light of the fir that won.
float firRank(float X, float Y, float spacing, float H, float seed, float px, out float vOut, out float lightOut) {
    float cov = 0.0; vOut = 0.0; lightOut = 0.0;
    float cell = floor(X / spacing);
    for (int k = -2; k <= 2; k++) {
        float c = cell + float(k), id = c * 13.7 + seed * 91.0;
        if (hash11(id + 9.0) < 0.14) continue;                                           // a gap
        float h = H * (0.5 + 0.55 * hash11(id) + 0.55 * step(0.88, hash11(id + 5.0)));  // the odd giant
        float x0 = (c + 0.5 + (hash11(id + 6.0) - 0.5) * 0.95) * spacing;
        vec2 q = vec2(X - x0 - (hash11(id + 7.0) - 0.5) * 0.07 * Y, Y) / h;
        if (abs(q.x) > 0.26 || q.y > 1.0 || q.y < 0.0) continue;
        vec2 f = fir(q, id, px / h);
        if (f.x > cov) { cov = f.x; vOut = q.y; lightOut = f.y; }
    }
    return cov;
}

// ---- the far shore ----------------------------------------------------------------------------
// Three ranks of firs, far to near: a far shore across the whole frame, a point of land reaching in
// from the left, and a near headland with a few giants. Returns premultiplied colour and coverage of
// the land for a view direction (above or below the horizon; a rank ends at its own waterline).
vec4 shore(vec3 rd) {
    vec4 acc = vec4(0.0);
    vec3 fogC = fogColor(rd);
    float az = rd.x / rd.z, sx = az / (uAspect * uFov);                   // sx: -1 at the left edge .. 1 at the right
    float NEAR = mix(0.5, 1.0, smoothstep(0.6, 1.5, uAspect));            // a tall frame stands closer to the shore
    for (int i = 0; i < 3; i++) {
        float fi = float(i);
        // the shore is not a straight wall: each rank's distance wanders, so its firs grow and shrink along it
        float wander = vnoise(vec2(az * 1.6 + fi * 7.0 + uSeed * 9.0, fi));
        float D = (i == 0 ? 1500.0 + 1500.0 * wander : i == 1 ? 760.0 + 300.0 * wander : 330.0 + 60.0 * wander) * NEAR;
        float X = az * D + fi * 517.0, Y = rd.y / rd.z * D + EYE;
        if (Y < -1.0 || Y > 76.0) continue;                                 // below the waterline, or above the tallest fir on the highest bank
        float px = D * 2.0 * uFov / uResolution.y * 0.7;
        // where the land is: the nearer two ranks end in a tip, thinning out
        float reach = i == 0 ? 1.0 : smoothstep(i == 1 ? 0.3 : -0.4, i == 1 ? -0.05 : -0.58, sx);
        if (reach < 0.002) continue;
        float H = (i == 0 ? 40.0 : i == 1 ? 46.0 : 58.0) * (0.55 + 0.45 * reach);
        float ground = (i == 0 ? 14.0 : 5.0) * vnoise(vec2(X * (i == 0 ? 0.0016 : 0.006) + fi * 9.0, 1.0)) * reach;
        float v, bl;
        float cov = firRank(X, Y - ground, i == 2 ? 11.0 : 7.5, H, fi, px, v, bl);
        if (i < 2) { float v2, b2; float c2 = firRank(X + 3.3, Y - ground, 6.1, H * 0.8, fi + 4.0, px, v2, b2); if (c2 > cov) { cov = c2; v = v2 * 0.8; bl = b2; } }
        // undergrowth, bank and stones under the firs
        float under = ground + H * (0.035 + 0.07 * vnoise(vec2(X * 0.05, fi * 5.0)) + 0.02 * vnoise(vec2(X * 0.4, fi)));
        float mass = smoothstep(px, -px, Y - under);
        if (mass > cov) { cov = mass; v = 0.0; bl = 0.6; }
        cov *= smoothstep(-px, px, Y) * reach;
        if (cov < 0.003) continue;
        // light: nearly a silhouette. Sky light on the tops of the boughs, a rim from the key light, snow when it has settled
        vec3 alb = vec3(0.018, 0.03, 0.022) * (0.75 + 0.5 * vnoise(vec2(X * 0.4, Y * 0.6 + fi)));
        float top = bl * (0.35 + 0.65 * v);
        vec3 lit = alb * (uAmbient * (0.5 + 1.6 * top) + uKeyColor * (0.06 + 0.5 * top) * (0.6 + 0.4 * uKeyDir.y));
        float snow = uSnowCover * smoothstep(0.35, 0.8, bl + 0.25 * vnoise(vec2(X * 0.8, Y * 0.8)));
        lit = mix(lit, vec3(0.5, 0.55, 0.62) * (uAmbient * 1.1 + uKeyColor * 0.3), snow * 0.75);
        lit = mix(lit, fogC, haze(D, 0.00036) * (1.0 - 0.72 * uNight * (1.0 - uFog)));
        acc.rgb = acc.rgb * (1.0 - cov) + lit * cov;
        acc.a = acc.a * (1.0 - cov) + cov;
    }
    return acc;
}

// ---- mist, and the one light ------------------------------------------------------------------
// Mist lies on the far water: thin on any calm evening, a wall in fog. Amount along a view direction.
float mist(vec3 rd) {
    float h = rd.y / rd.z * 900.0;                                          // metres above the water, far out
    float body = (0.1 + 0.22 * uNight + 0.5 * uFog + 0.3 * uSnow + 0.2 * uRain) * (1.0 - 0.7 * length(uWind));
    float wisp = fbm(vec2(rd.x / rd.z * 5.0 + uTime * 0.004, h * 0.03 - uTime * 0.002), 4);
    float top = (7.0 + 30.0 * uFog) * (0.4 + 1.2 * wisp);
    return clamp(body * smoothstep(top, 0.0, abs(h)) * (0.6 + 0.8 * wisp), 0.0, 0.96);
}
vec3 mistColor(vec3 rd) { return fogColor(rd) * (1.0 + 0.12 * (1.0 - uFog)) + uKeyColor * 0.04 * (1.0 - uFog); }
// The window: one warm light at the tip of the middle point of land. Where it is, as a direction.
vec3 windowAt() { float k = mix(0.5, 1.0, smoothstep(0.6, 1.5, uAspect)); return vec3(0.12 * uAspect * uFov * 800.0 * k, 3.4, 800.0 * k); }
vec3 windowGlow(vec3 rd) {
    vec3 w = normalize(windowAt() - vec3(0.0, EYE, 0.0));
    float d = length(rd - w) / (2.0 * uFov / uResolution.y);                 // pixels from the light
    float on = smoothstep(0.15, 0.6, uNight) * (1.0 - 0.85 * uFog);
    return W_GOLD * on * (1.6 * exp(-d * d / 2.2) + 0.1 / (1.0 + d * d * 0.05));
}

// Everything above the water in direction rd: the true sky, the shore over it, mist over both.
vec3 above(vec3 rd) {
    vec4 s = shore(rd);
    vec3 c = skyDir(rd) * (1.0 - s.a) + s.rgb;
    c = mix(c, mistColor(rd), mist(rd));
    return c + windowGlow(rd);
}

// ---- water ------------------------------------------------------------------------------------
// The surface's slope at p (metres), filtered so that nothing finer than a pixel survives.
vec2 ripples(vec2 p, float foot, float t) {
    vec2 w = normalize(uWind + vec2(0.3, 0.1)), drift = w * uTime;
    float wind = length(uWind);
    vec2 s = vec2(0.0), p0 = p;
    float amp = (0.006 + 0.06 * wind + 0.02 * uRain) / (1.0 + t * 0.004), f = 0.16;
    int n = octaves(5);
    for (int i = 0; i < 5; i++) {
        if (i >= n) break;
        float keep = smoothstep(2.5, 0.6, foot * f);                         // wavelength against footprint
        vec2 q = p * f + drift * (0.12 + 0.05 * float(i)) * sqrt(f) * 3.0;
        s += amp * keep * vec2(gnoise(q + vec2(0.0, 7.3)), gnoise(q.yx * vec2(1.0, 0.72) + vec2(13.1, 0.0)));
        p = mat2(0.8, 0.6, -0.6, 0.8) * p; f *= 2.3; amp *= 0.66;
    }
    // rain: rings that open where drops land, near the eye where they can be seen
    if (uRain > 0.01 && t < 90.0 && uTier > 0.5) {
        vec2 g = p0 / 0.8, id = floor(g);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y)), h = hash22(c);
            float age = fract(uTime * (0.35 + 0.3 * h.x) + h.y * 7.0);
            if (hash12(c + 3.0) > uRain * 0.6) continue;
            vec2 d = g - c - 0.2 - 0.6 * hash22(c + 11.0);
            float r = length(d), ring = r - age * 1.1;
            s += normalize(d + 1e-5) * sin(ring * 26.0) * exp(-ring * ring * 40.0) * (1.0 - age) * 0.1 * smoothstep(90.0, 20.0, t);
        }
    }
    return s;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    if (rd.y >= 0.0) {                                                        // above the horizon: shore, mist, the light
        vec4 s = shore(rd);
        float m = mist(rd);
        vec3 c = mix(s.rgb, mistColor(rd), m);
        float a = s.a + (1.0 - s.a) * m;
        vec3 g = windowGlow(rd);
        a = clamp(a + luma(g) * 2.0, 0.0, 1.0);
        return finish(a > 0.0 ? (c + g) / a : vec3(0.0), a, uv);
    }
    float t = EYE / -rd.y;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float foot = t * t * 2.0 * uFov / (uResolution.y * EYE);                 // metres of water under one pixel, along the view
    vec2 slope = ripples(P.xz, foot, t);
    // the mirror: a few facets per pixel, tilted along the view, so reflections smear downward as on real water
    int taps = uTier > 1.5 ? 4 : uTier > 0.5 ? 2 : 1;
    float jitter = ign(uv * uResolution), rough = 0.0012 + 0.012 * length(uWind) + 0.008 * uRain;
    vec3 refl = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        if (i >= taps) break;
        float k = taps == 1 ? 0.0 : ((float(i) + jitter) / float(taps) - 0.5) * 2.0;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y - k * rough));
        vec3 R = reflect(rd, n);
        R.y = abs(R.y) + 0.0004;
        refl += above(normalize(R));
    }
    refl /= float(taps);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    float F = mix(fresnel(dot(-rd, n), 0.02), 1.0, 0.2);
    vec3 deep = vec3(0.012, 0.03, 0.036) * (uAmbient * 1.6 + uKeyColor * 0.12);
    vec3 col = mix(deep, refl * (1.0 - 0.25 * uSnowCover), F);
    // the road of light on the water: facets that happen to face the sun, the Moon, the window
    vec3 m = normalize(uKeyDir - rd);
    vec2 need = -m.xz / max(m.y, 0.05);
    float glint = exp(-dot(slope - need, slope - need) / 0.0007) + 0.2 * exp(-dot(need, need) / 0.01);
    col += uKeyColor * glint * 0.5 * step(0.0, uKeyDir.y);
    vec3 toW = normalize(windowAt() - P);
    m = normalize(toW - rd); need = -m.xz / max(m.y, 0.02);
    float wg = exp(-dot(slope - need, slope - need) / 0.00012) + 0.25 * exp(-dot(need, need) / 0.0006);
    col += W_GOLD * wg * 0.6 * smoothstep(0.15, 0.6, uNight) * (1.0 - 0.85 * uFog) * smoothstep(40.0, 500.0, t);
    col = aerial(col, rd, t, 0.0004);
    col = mix(col, mistColor(rd), mist(vec3(rd.x, -rd.y, rd.z)) * 0.8);
    return finish(col, 1.0, uv);
}
