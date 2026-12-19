// Uqbar. A dry lake bed, flat to the horizon, under the real sky; on it a geodesic dome of fine
// struts, and nothing else; after sunset one fire in the dome.
// Nothing is marched: the ground is a plane, the dome is a sphere whose lattice is found by folding
// a direction into the icosahedron (exact great-circle struts at any frequency, constant cost), and
// the same lattice, asked along the ray to the sun, the Moon or the fire, draws its shadow on the dust.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float EYE = 1.7;            // metres above the playa
const float FREQ = 5.0;           // geodesic frequency: struts per icosahedron edge
const float RS = 0.07;            // strut radius, metres
const float HUB = 0.19;           // hub radius at the nodes
const vec3 EMBER = vec3(1.0, 0.5, 0.16);

float gHub;                        // set by shell(): 1 on a hub, 0 on a strut
float gGap = 0.0;                  // for shell(): how far a ray that just misses the sphere passes outside it
vec3 gC, gFire;                   // dome centre, fire
float gR, gFireOn, gTurn, gLow;   // gLow: 1 while the sun stands just above the horizon, the raking hour

void place() {
    float wide = smoothstep(0.6, 1.5, uAspect);          // 0 in a tall frame .. 1 in a wide one
    float span = uAspect * uFov;                         // half the frame's width, as a tangent
    gR = 12.5;
    float z = mix(50.0, 52.0, wide);
    gC = vec3(mix(0.0, 0.3, wide) * span * z, gR * 0.24, z);
    gFire = vec3(gC.x, 0.0, gC.z);
    gFireOn = smoothstep(3.0, -3.0, uSunElev) * (1.0 - 0.7 * uRain);
    gTurn = 0.35 + uSeed * 1.2566;                       // the dome turns a little each day
    gLow = smoothstep(-0.2, 1.2, uSunElev) * smoothstep(11.0, 4.0, uSunElev) * (1.0 - max(uFog, uCloud * uCloud));
}

// ---- the geodesic lattice ------------------------------------------------------------------------
void top3(vec3 v, vec3 n, inout vec3 A, inout vec3 B, inout vec3 C, inout vec3 d) {
    float x = dot(v, n);
    if (x > d.x) { C = B; B = A; A = v; d = vec3(x, d.x, d.y); }
    else if (x > d.y) { C = B; B = v; d = vec3(d.x, x, d.y); }
    else if (x > d.z) { C = v; d.z = x; }
}
// For a unit direction n: x the angle to the nearest strut (a great circle of the subdivided
// icosahedron, vertex up), y the angle to the nearest node. m: unit vector across that strut, toward n.
vec2 geodesic(vec3 n, out vec3 m) {
    vec3 A = vec3(0.0), B = vec3(0.0), C = vec3(0.0), d = vec3(-2.0);
    top3(vec3(0.0, 1.0, 0.0), n, A, B, C, d);
    top3(vec3(0.8944272, 0.4472136, 0.0), n, A, B, C, d);
    top3(vec3(0.2763932, 0.4472136, 0.8506508), n, A, B, C, d);
    top3(vec3(-0.7236068, 0.4472136, 0.5257311), n, A, B, C, d);
    top3(vec3(-0.7236068, 0.4472136, -0.5257311), n, A, B, C, d);
    top3(vec3(0.2763932, 0.4472136, -0.8506508), n, A, B, C, d);
    top3(vec3(0.7236068, -0.4472136, 0.5257311), n, A, B, C, d);
    top3(vec3(-0.2763932, -0.4472136, 0.8506508), n, A, B, C, d);
    top3(vec3(-0.8944272, -0.4472136, 0.0), n, A, B, C, d);
    top3(vec3(-0.2763932, -0.4472136, -0.8506508), n, A, B, C, d);
    top3(vec3(0.7236068, -0.4472136, -0.5257311), n, A, B, C, d);
    top3(vec3(0.0, -1.0, 0.0), n, A, B, C, d);
    // the face's dual basis: barycentric coordinates of n in the face's plane
    vec3 Ad = cross(B, C), Bd = cross(C, A), Cd = cross(A, B);
    float det = dot(A, Ad);
    Ad /= det; Bd /= det; Cd /= det;
    vec3 S = Ad + Bd + Cd;
    vec3 bary = vec3(dot(n, Ad), dot(n, Bd), dot(n, Cd)) / dot(n, S);
    vec3 fam = vec3(9.0);
    float best = 9.0;
    m = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < 3; i++) {
        vec3 D = i == 0 ? Ad : i == 1 ? Bd : Cd;
        float b = i == 0 ? bary.x : i == 1 ? bary.y : bary.z;
        float k0 = floor(b * FREQ), f = 9.0;
        for (int j = 0; j < 2; j++) {
            float k = k0 + float(j);
            if (k > FREQ - 0.5) continue;
            vec3 mm = D - (k / FREQ) * S;                 // the plane of the line b_i = k / FREQ
            float dd = dot(n, mm) / length(mm), ad = abs(dd);
            f = min(f, ad);
            if (ad < best) { best = ad; m = normalize(mm) * (dd < 0.0 ? -1.0 : 1.0); }
        }
        if (i == 0) fam.x = f; else if (i == 1) fam.y = f; else fam.z = f;
    }
    float hi = max(fam.x, max(fam.y, fam.z));
    float lo = min(fam.x, min(fam.y, fam.z)), mid = fam.x + fam.y + fam.z - hi - lo;
    return vec2(best, sqrt((lo * lo + mid * mid + lo * mid) / 0.75));
}
// The dome's shell at a point X on its sphere, seen along `dir`: coverage of struts and hubs.
// soft: half the width of the blur, metres (a pixel for the eye, the penumbra for a shadow).
// across: -1..1 across the strut; mW: the direction across it, in world space.
float shell(vec3 X, vec3 dir, float soft, float hubs, out float across, out vec3 mW) {
    vec3 n = (X - gC) / gR;
    float c = cos(gTurn), s = sin(gTurn);
    vec3 nl = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z), ml;
    vec2 g = geodesic(nl, ml);
    mW = vec3(c * ml.x + s * ml.z, ml.y, -s * ml.x + c * ml.z);
    // the distance from the ray to the strut's axis (line to line), not the distance along the sphere:
    // at the limb a strut lying along the silhouette is wide on the sphere and still one tube wide to the eye
    vec3 q = normalize(n - mW * dot(mW, n));
    float gz = dot(dir, q), gm = dot(dir, mW);
    float proj = sqrt((gz * gz + 1e-6) / (gz * gz + gm * gm + 1e-6));
    float de = length(vec2(g.x * gR * proj, gGap));
    float rr = max(RS, 0.6 * soft);
    float cov = smoothstep(rr + soft, rr - soft, de) * min(1.0, RS / rr);
    across = clamp(de / RS, 0.0, 1.0);
    float hr = max(HUB, 0.6 * soft);
    float hc = hubs * smoothstep(hr + soft, hr - soft, length(vec2(g.y * gR, gGap * 2.5))) * min(1.0, HUB / hr);
    gHub = hc > cov ? 1.0 : 0.0;
    cov = max(cov, hc);
    float rg = max(RS * 1.6, 0.6 * soft);                               // the base ring, a tube lying on the ground
    cov = max(cov, smoothstep(rg + soft, rg - soft, abs(X.y - RS * 1.6)) * min(1.0, RS * 1.6 / rg));
    return cov * smoothstep(-soft, soft, X.y);
}
// where a ray meets the dome's sphere: near and far distances, or -1
vec2 sphereHit(vec3 ro, vec3 rd) {
    vec3 oc = ro - gC;
    float b = dot(oc, rd), h = b * b - dot(oc, oc) + gR * gR;
    if (h < 0.0) return vec2(-1.0);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
}
// how much light from direction L (a source `far` metres away, `size` its angular radius) reaches P past the dome
float domeLight(vec3 P, vec3 L, float far, float size, float foot) {
    vec2 t = sphereHit(P, L);
    float lit = 1.0, a; vec3 mW;
    if (t.y > 0.0) {
        if (t.x > 0.02 && t.x < far) lit *= 1.0 - shell(P + L * t.x, L, t.x * size + foot, 0.0, a, mW);
        if (t.y < far) lit *= 1.0 - shell(P + L * t.y, L, t.y * size + foot, 0.0, a, mW);
    }
    return lit;
}

// ---- the playa -----------------------------------------------------------------------------------
// distance to the nearest mud crack, in cells (0 on a crack)
float crackField(vec2 p) { vec3 c = cells(p); return c.y - c.x; }

// the fire's light at a point with normal n
vec3 fireLight(vec3 P, vec3 n, float rough) {
    vec3 toF = gFire + vec3(0.0, 1.25, 0.0) - P;
    float d2 = dot(toF, toF);
    float breath = 1.0 + 0.06 * sin(uTime * 0.47) + 0.035 * sin(uTime * 0.83 + 1.7);    // it breathes: a glow, not a flicker
    return EMBER * gFireOn * breath * 9.0 / (1.0 + d2 * 0.11) * mix(max(dot(n, toF) * inversesqrt(d2), 0.0), 1.0, rough);
}

vec3 playa(vec3 P, vec3 rd, float t) {
    float foot = t * t * 2.0 * uFov / (uResolution.y * EYE);            // metres of ground under a pixel, along the view
    vec2 p = P.xz + vec2(31.0, 17.0) * uSeed;
    // the plates: polygons of dried mud, warped a little so no two are alike
    vec2 q = warp(p * 0.35, 0.35) / 0.35;
    float sc = 5.0;
    float e = crackField(q * sc) / sc;                                   // metres to the nearest crack
    float seen = smoothstep(0.11, 0.025, foot);                            // cracks finer than a pixel become tone
    float w = 0.0035 + 0.6 * foot;
    float drift = smoothstep(0.3, 0.62, fbm(p * 0.22 + 7.0, 4));           // drifts of loose dust bury the cracks
    // the first cracks to open were few and long; they are wider, and the plates between them broke later
    vec2 q2 = warp(p * 0.11 + 5.0, 0.5) / 0.11;
    float e2 = crackField(q2 * 0.85) / 0.85, seen2 = smoothstep(0.5, 0.1, foot), w2 = 0.012 + 0.6 * foot;
    float old = smoothstep(w2, w2 * 0.3, e2) * seen2 * (0.45 + 0.55 * drift);
    float young = 0.3 + 0.7 * smoothstep(0.25, 0.6, vnoise(q2 * 0.85 * 0.9 + 3.0) + 0.5 * drift);   // some plates never broke further
    float crack = max(smoothstep(w, w * 0.3, e) * seen * (0.25 + 0.75 * drift) * young, old) * (1.0 - 0.9 * uSnowCover);
    // tone: pale alkali dust, with slow stains and a faint second crackle
    float tone = 0.9 + 0.16 * fbm(p * 0.04, 4) + 0.05 * vnoise(p * 6.0) * seen;
    vec3 alb = vec3(0.7, 0.68, 0.64) * tone;
    alb *= 1.0 - 0.4 * crack - 0.05 * (1.0 - seen);
    // the plates curl at their edges: a little relief for the low light to find
    vec3 n = vec3(0.0, 1.0, 0.0);
    if (uTier > 0.5 && seen > 0.02) {
        float h = 0.012;
        float ex = crackField((q + vec2(h, 0.0)) * sc) / sc, ez = crackField((q + vec2(0.0, h)) * sc) / sc;
        vec2 gE = vec2(ex - e, ez - e) / h;
        n = normalize(vec3(-gE.x, 1.0 / max(0.14 * exp(-e * 60.0) * seen * drift * young, 1e-4), -gE.y));
    }
    // snow lies on it; rain stands on it
    float snow = smoothstep(0.0, 0.5, uSnowCover) * smoothstep(0.15, 0.6, fbm(p * 0.3, 3) + uSnowCover * 0.6);
    alb = mix(alb, vec3(0.86, 0.89, 0.94), snow * 0.95);
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), snow));
    float wetAll = clamp(uWet, 0.0, 1.0), stand = smoothstep(0.35, 1.0, wetAll);          // damp is not yet standing water
    float pool = stand * smoothstep(0.66 - 0.75 * stand, 0.8 - 0.75 * stand, fbm(p * 0.06 + 3.0, 4)) * (1.0 - snow);
    alb *= 1.0 - 0.45 * wetAll * (1.0 - snow);

    // light: sky from above, the sun or Moon raking past the dome, the fire
    vec3 L = uKeyDir;
    // a sun on the horizon would throw the dome's shadow to infinity and blur it away: the shadow is
    // cast as from eight degrees up, and kept sharp, so the raking hour draws the web long across the dust
    vec3 Ls = normalize(vec3(L.x, max(L.y, 0.14), L.z));
    float rake = smoothstep(0.0, 0.03, L.y) * (0.28 + 0.72 * pow(max(dot(n, L), 0.0), 0.55) + 0.9 * gLow);
    float sh = 1.0;
    if (rake > 0.001) {
        float dull = max(uFog, uCloud * uCloud);                           // no hard shadows without a hard sun
        float size = 0.0022 * (1.0 - 0.72 * gLow) + 0.02 * dull;
        sh = domeLight(P, Ls, 1e6, size, 0.5 * foot * Ls.y);
        sh = mix(sh, 1.0, 0.8 * dull);
    }
    vec3 col = alb * (skyLight(n) * 1.45 + uKeyColor * rake * sh);        // a pale flat under the whole dome of the sky
    // the raking hour: each curled plate edge that faces the sun catches it, the far edge falls dark
    float edge = clamp(dot(n.xz, normalize(L.xz + vec2(1e-4, 0.0))) * 7.0, -1.0, 1.0);
    col *= 1.0 + gLow * sh * (edge > 0.0 ? 0.55 : 0.3) * edge;
    if (gFireOn > 0.01) {
        vec3 toF = gFire + vec3(0.0, 1.25, 0.0) - P;
        float dF = length(toF);
        col += alb * fireLight(P, n, 0.5) * 2.0 * domeLight(P, toF / dF, dF, 0.012, 0.5 * foot * 0.2);
    }
    // glare of the dust toward the light
    vec3 R = reflect(rd, n);
    col += uKeyColor * alb * 0.5 * pow(max(dot(R, L), 0.0), 10.0) * sh * smoothstep(0.0, 0.03, L.y);
    col += uKeyColor * alb * gLow * sh * (0.9 * pow(max(dot(R, L), 0.0), 40.0) + 0.35 * pow(max(dot(R, L), 0.0), 6.0));   // the raking hour: the dust shines toward the sun

    // standing water: the true sky, and the dome and the fire upside down in it
    if (pool > 0.002) {
        vec2 rip = (0.0006 + 0.0018 * uRain + 0.004 * length(uWind)) * (vec2(gnoise(p * 0.7 + uTime * 0.07), gnoise(p.yx * 0.9 - uTime * 0.06)) + 0.5 * vec2(gnoise(p * 2.9 - uTime * 0.1), gnoise(p.yx * 3.7 + uTime * 0.085)) * smoothstep(1.0, 0.2, foot * 3.0));
        vec3 nw = normalize(vec3(-rip.x, 1.0, -rip.y));
        vec3 Rw = reflect(rd, nw); Rw.y = abs(Rw.y) + 0.0005; Rw = normalize(Rw);
        vec3 refl = skyDir(Rw);
        vec2 ts = sphereHit(P, Rw);
        if (ts.y > 0.0 && uTier > 0.5) {
            float a; vec3 mW;
            float soft = pixelCone(t + ts.y) * 1.2 + 0.03;
            float cb = shell(P + Rw * ts.y, Rw, soft, 1.0, a, mW), cf = ts.x > 0.0 ? shell(P + Rw * ts.x, Rw, soft, 1.0, a, mW) : 0.0;
            vec3 strut = vec3(0.3) * (skyLight(vec3(0.0, 0.3, -1.0)) + uKeyColor * 0.15) + fireLight(gC, vec3(0.0, 1.0, 0.0), 1.0) * 0.02;
            refl = mix(refl, strut, 1.0 - (1.0 - cb) * (1.0 - cf));
        }
        vec3 toF = normalize(gFire + vec3(0.0, 0.7, 0.0) - P);
        vec3 hm = normalize(toF - rd);
        vec2 need = -hm.xz / max(hm.y, 0.02);
        refl += EMBER * gFireOn * 2.0 * exp(-dot(rip - need, rip - need) / 0.0004);
        float F = mix(fresnel(dot(-rd, nw), 0.03), 1.0, 0.3);
        col = mix(col, mix(col * 0.5, refl, F), pool);
    }
    return col;
}

// low dust near the ground: how much of it a ray of length t gathers
float dust(vec3 ro, vec3 rd, float t) {
    float wind = length(uWind);
    float d = lowMist(ro, rd, t, 0.0016 * (1.0 + 6.0 * wind + 34.0 * uFog), 0.16);
    float m = lowMist(ro, rd, t, 0.02 * gLow * (1.0 - 0.8 * wind), 0.85);    // the night's cold still lying a metre deep, burning off
    return 1.0 - (1.0 - d) * (1.0 - m);
}

vec4 world(vec2 uv) {
    place();
    vec3 ro = vec3(0.0, EYE, 0.0), rd = camRay(uv);
    vec3 fogC = fogColor(rd);
    if (uSkyTex > 0.5) {                                                // the true sky along the horizon, averaged sideways so no cloud draws a column
        vec3 h = vec3(0.0);
        for (int i = 0; i < 5; i++) h += skyAt(vec2(uv.x + (float(i) - 2.0) * 0.035, uHorizon + 0.005 + 0.004 * float(i)));
        fogC = mix(fogC, h * 0.2, mix(0.6, 1.0, max(uFog, max(uRain, uSnow))));    // in thick air the ground ends exactly in the sky
    }
    float DENS = 0.0011 * (1.0 + 2.0 * length(uWind));
    vec3 pm = vec3(0.0); float al = 0.0;                                 // premultiplied colour, coverage

    float tG = rd.y < -1e-5 ? EYE / -rd.y : 1e9;
    if (tG < 1e8) {
        vec3 P = ro + rd * tG;
        vec3 c = playa(P, rd, tG);
        // streamers of dust that the wind draws along the ground
        float wind = length(uWind);
        vec2 wd = normalize(uWind + vec2(1e-3, 0.0));
        vec2 sp = vec2(dot(P.xz, wd), dot(P.xz, vec2(-wd.y, wd.x)));
        float stream = fbm(vec2(sp.x * 0.05 - uTime * (0.15 + 0.5 * wind), sp.y * 0.5), 4);
        c = mix(c, fogC * 1.05, smoothstep(0.5, 0.85, stream) * (0.05 + 0.5 * wind) * smoothstep(3.0, 30.0, tG));
        c = mix(c, fogC, max(haze(tG, DENS), dust(ro, rd, tG)));
        pm = c; al = 1.0;
    }

    // above the horizon the dust is a thin veil that thickens toward the ground line
    if (tG > 1e8) {
        float v = dust(ro, rd, 4000.0) * 0.85;
        pm = pm * (1.0 - v) + fogC * v; al = al * (1.0 - v) + v;
    }
    // the dome: its far side, the fire, its near side
    vec2 ts = sphereHit(ro, rd);
    // a ray that passes just outside the sphere still crosses the outer half of the tubes on the silhouette
    vec3 oc = ro - gC;
    float tm = -dot(oc, rd), imp = sqrt(max(dot(oc, oc) - tm * tm, 0.0));
    bool limb = ts.y < 0.0 && tm > 0.0 && imp < gR + RS + 2.0 * pixelCone(tm);
    for (int side = 0; side < 2; side++) {
        float t = side == 0 ? ts.y : ts.x;
        if (limb && side == 1) t = tm;
        if (side == 1 && gFireOn > 0.01) {
            // the fire: a small flame and its glow, between the two halves of the lattice
            vec3 f = camProject(gFire + vec3(0.0, 0.0, 0.0) - ro);
            float unit = 1.0 / (gFire.z * 2.0 * uFov);                    // one metre at the fire, in frame heights
            vec2 d = (uv - f.xy) * vec2(uAspect, 1.0) / unit;             // metres from the fire's foot
            float y = d.y / 1.25;
            float sway = 0.1 * gnoise(vec2(y * 2.2 - uTime * 0.2, uTime * 0.07)) * y;       // one slow lick
            float wdt = 0.3 * sqrt(max(y, 0.0)) * pow(max(1.0 - y, 0.0), 0.7) + 0.02;
            float core = exp(-pow((d.x - sway) / wdt, 2.0)) * smoothstep(-0.03, 0.05, y) * smoothstep(1.02, 0.7, y);
            vec3 flame = mix(EMBER * 1.6, vec3(1.0, 0.86, 0.6) * 2.4, core * smoothstep(0.9, 0.1, y)) * core;
            float r2 = dot(d - vec2(0.0, 0.5), d - vec2(0.0, 0.5));
            vec3 glow = EMBER * (0.5 / (1.0 + r2 * 1.5) + 0.06 / (1.0 + r2 * 0.03)) * (1.0 + 2.5 * uFog);
            vec3 add = (flame + glow) * gFireOn * (1.0 - haze(gFire.z, DENS) * 0.8);
            if (tG < gFire.z - 2.0) add *= 0.0;
            pm += add; al = clamp(al + luma(add) * 1.5, 0.0, 1.0);
        }
        if (t <= 0.0 || t > tG) continue;
        vec3 X = ro + rd * t;
        if (limb) { X = gC + normalize(X - gC) * gR; gGap = imp - gR; }
        float across; vec3 mW;
        float cov = shell(X, rd, pixelCone(t), 1.0, across, mW);
        gGap = 0.0;
        if (cov < 0.002) continue;
        vec3 ns = (X - gC) / gR * (side == 0 ? -1.0 : 1.0);              // far side: we see the inside
        vec3 n = normalize(ns * sqrt(max(1.0 - across * across, 0.0)) + mW * across);
        // weathered tube: each great circle a slightly different grey, the hubs darker
        vec3 alb = vec3(0.4, 0.385, 0.36) * (0.82 + 0.36 * hash13(floor(mW * 3.99 + 4.0))) * (1.0 - 0.3 * gHub);
        alb = mix(alb, vec3(0.6, 0.58, 0.53), 0.5 * smoothstep(2.5, 0.0, X.y));                       // dust climbs the feet
        alb = mix(alb, vec3(0.78, 0.8, 0.84), uSnowCover * smoothstep(0.2, 0.7, n.y) * 0.9);
        alb *= 1.0 - 0.35 * uWet;
        float gh = gHub;
        float selfSh = uTier > 0.5 && uKeyDir.y > 0.0 ? domeLight(X + uKeyDir * 0.6, uKeyDir, 1e6, 0.004, pixelCone(t)) : 1.0;   // the lattice shades itself
        vec3 c = alb * (skyLight(n) + uKeyColor * selfSh * (wrapDiffuse(n, uKeyDir, 0.25) + (0.4 + 0.8 * uWet) * specular(n, -rd, uKeyDir, 0.4 - 0.2 * uWet)));
        float rim = pow(clamp((dot(n, uKeyDir) + 0.45) / 1.45, 0.0, 1.0), 2.5) * (0.4 + 0.6 * across);     // the raking hour: light wraps the tube from the sun's side,
        c += alb * gLow * (uKeyColor * selfSh * 2.6 * rim + uSkyZenith * 0.45 * max(-dot(n, uKeyDir), 0.0));  // and the side turned away takes the cold of the sky
        c += alb * fireLight(X, n, 0.04) * 0.7;
        c += skyAt(uv) * 0.3 * across * across * across * (1.0 - uNight * 0.6);     // the bright sky behind wraps the tube's edge
        if (side == 0) c = mix(c, fogC, 0.16);
        c = mix(c, fogC, max(haze(t, DENS), dust(ro, rd, t)));
        pm = pm * (1.0 - cov) + c * cov; al = al * (1.0 - cov) + cov;
    }

    return finish(al > 0.0005 ? pm / al : vec3(0.0), al, uv);
}
