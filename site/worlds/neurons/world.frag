// Neuron forest. Old trees whose crowns branch like dendrites; after dark, faint signals travel
// along them toward the soma at each foot. The trees are grown in bake.frag (a distance field with
// arc length and path identity per texel); here they are stood in ranks of depth, lit as round limbs
// by the real sun and Moon, wrapped in ground mist, and given their slow electricity.
#include <noise>
#include <light>
#include <post>

const float EYE = 1.5;
const float RANGE = 0.06, RMAX = 0.03, ARCMAX = 1.6;      // as in bake.frag
const float FOOT = 0.085;                                  // where a tree's foot sits in its quarter of the atlas

// One tree of the atlas at a point of its own unit square. sp: species 0..3. lod: mip level.
vec4 treeAt(vec2 q, float sp, float lod) {
    vec2 o = vec2(mod(sp, 2.0), floor(sp * 0.5));
    return wBakeLod((clamp(q, 0.004, 0.996) + o) * 0.5, lod);
}

struct Hit { float cov; float d; float rad; float arc; vec2 q; float sp; float S; float flip; float lod; float glow; };
Hit noHit() { Hit h; h.cov = 0.0; h.d = 1e3; h.rad = 0.0; h.arc = 0.0; h.q = vec2(0.0); h.sp = 0.0; h.S = 1.0; h.flip = 1.0; h.lod = 0.0; h.glow = 0.0; return h; }

// One tree standing at x0 (metres across, at its rank's distance). X, Y: the point, metres across and
// above the ground there; S: metres per unit square; mpp: metres per pixel. Keeps the better of `best` and itself.
void tree(inout Hit best, float X, float Y, float x0, float S, float sp, float flip, float phase, float mpp) {
    float sway = (0.004 + 0.03 * length(uWind)) * sin(uTime * 0.31 + phase) * max(Y / S, 0.0);
    vec2 q = vec2(0.5 + flip * ((X - x0) / S - sway * Y / S), FOOT + Y / S);
    // the soma's breath: a warm light low in the mist at the foot, after dark
    vec2 f = vec2(X - x0, Y - 0.03 * S) / S;
    best.glow += exp(-dot(f, f) / 0.0016) * (0.6 + 0.4 * sin(uTime * 0.21 + phase * 1.7));
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return;
    float texel = S / 1024.0;
    float lod = max(log2(mpp / texel), 0.0);
    vec4 b = treeAt(q, sp, lod);
    float d = b.r * RANGE * S, rad = max(b.g * RMAX * S, 0.6 * mpp);          // nothing thinner than a pixel
    float soft = max(mpp, texel * exp2(lod) * 0.6);
    float cov = smoothstep(soft * 0.6, -soft * 0.6, d - rad);
    if (d - rad < best.d - best.rad) { best.cov = max(cov, best.cov); best.d = d; best.rad = rad; best.arc = b.b * ARCMAX; best.q = q; best.sp = sp; best.S = S; best.flip = flip; best.lod = lod; }
}
// A rank of trees scattered by hash along its distance.
Hit rank(float X, float Y, float spacing, float H, float seed, float mpp) {
    Hit best = noHit();
    float cell = floor(X / spacing);
    for (int k = -1; k <= 1; k++) {
        float c = cell + float(k), h = hash11(c * 7.13 + seed * 31.7);
        if (h < 0.2) continue;                                                // a clearing
        float S = H * (0.75 + 0.5 * hash11(c * 3.71 + seed * 17.3)) / 0.88;
        float x0 = (c + 0.5 + (hash11(c * 9.37 + seed * 5.1) - 0.5) * 0.7) * spacing;
        tree(best, X, Y, x0, S, floor(hash11(c * 5.57 + seed * 3.3) * 4.0), hash11(c * 1.93 + seed) < 0.5 ? -1.0 : 1.0, c * 2.1 + seed, mpp);
    }
    return best;
}

// Ground mist: a layer that lies low, thickest at the floor, breathing slowly. Optical depth along
// the view ray from the eye out to distance t (an exponential atmosphere, integrated exactly).
float mistDepth(vec3 rd, float t) {
    float lowSun = 1.0 - smoothstep(4.0, 24.0, uSunElev);                     // mist gathers at dawn, dusk and night, and lifts by day
    float dens = 0.003 + 0.017 * lowSun + 0.03 * uFog + 0.012 * uSnow + 0.01 * uRain, fall = 0.32 / (1.0 + 1.2 * uFog);
    float a = dens * exp(-fall * EYE), b = fall * rd.y;
    return abs(b) < 1e-4 ? a * t : a * (1.0 - exp(-b * t)) / b;
}

// A signal on the path `id` at arc length `arc`: a small bright head moving toward the soma, a short
// tail behind it. Most paths are silent at any moment. `v`: arc per second, set by the caller so that a
// thought crosses the screen at a walking pace whatever the tree's size. Each path breathes: its
// thoughts swell and ebb over a minute, so one is born dim at a twig's end and never switches on.
float signal(float arc, float id, float v) {
    float lap = 1.6 + 2.6 * hash11(id * 113.0);                                // arc between signals on this path
    float ph = hash11(id * 37.0 + floor(uSeed * 97.0));
    float u = fract((arc + uTime * v) / lap + ph) * lap;
    float h = (u - 0.014) / 0.007;
    float breath = smoothstep(-0.35, 0.9, sin(uTime * 0.105 + fract(id * 7.0 + lap) * 6.2832));
    return (exp(-h * h) + step(0.014, u) * (0.3 * exp(-(u - 0.014) * 16.0) + 0.06 * exp(-u * 4.0))) * breath;   // a round head, a tail, and the path it took glowing a while
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    float tanY = rd.y / rd.z, tanX = rd.x / rd.z;
    float sxK = uAspect * uFov;                                               // tanX at the right edge of the frame
    float far = mix(0.78, 1.0, smoothstep(0.6, 1.5, uAspect));                 // a tall frame stands closer and looks up into the arbor
    vec3 fogC = fogColor(rd), behind = skyAt(uv);
    float toKey = max(dot(rd, uKeyDir), 0.0);
    vec3 mistC = fogC * 1.05 + uKeyColor * (0.045 + 0.3 * pow(toKey, 6.0)) + uMoonColor * 0.12;   // mist holds the light, most toward its source
    vec3 col = vec3(0.0); float alpha = 0.0;
    float night = smoothstep(0.25, 0.9, uNight) * (1.0 - 0.6 * uFog);
    float wisp = 0.55 + 0.9 * fbm(vec2(tanX * 9.0 + uTime * 0.004, tanY * 40.0 - uTime * 0.003), octaves(4));   // the mist is not even

    // the floor: dark earth; it hides every rank farther than its own distance
    float floorT = rd.y < -1e-4 ? EYE / -rd.y : 1e6, floorZ = floorT * rd.z;
    float lastT = 1e5;                                                         // how far the mist has been accounted for
    if (rd.y < 0.0) {
        vec3 P = vec3(rd.x * floorT, 0.0, floorZ);
        float litter = fbm(P.xz * vec2(0.8, 0.5), octaves(5));
        vec3 f = vec3(0.016, 0.017, 0.016) * (0.55 + 0.9 * litter) * (skyLight(vec3(0.0, 1.0, 0.0)) * 1.3 + uKeyColor * max(uKeyDir.y, 0.0) * 0.5);
        f = mix(f, vec3(0.5, 0.55, 0.62) * (uAmbient + uKeyColor * 0.3), uSnowCover * 0.85);
        // after dark the floor shows what joins the trees: threads lying on the earth, and now and then a signal along one
        if (night > 0.01 && uTier > 0.5) {
            vec2 g = P.xz * 0.16 + 2.5 * vec2(fbm(P.xz * 0.05, 3), fbm(P.xz * 0.05 + 7.3, 3));
            vec3 c = cells(g);
            float foot = pixelCone(floorT) / max(-rd.y, 0.02) * 0.16;          // one pixel on the floor, in the pattern's units
            float edge = c.y - c.x, w = 0.012 + foot;
            float thread = (1.0 - smoothstep(0.0, w, edge)) * min(1.0, 0.012 / w * 3.0);
            float pulse = smoothstep(0.62, 0.95, vnoise(g * 0.9 - uTime * 0.05 * vec2(0.6, 1.0)));
            f += W_GOLD * thread * night * (0.012 + 0.2 * pulse) * (1.0 - uSnowCover);
        }
        col = f; alpha = 1.0; lastT = floorT;
    }

    // ranks of trees, far to near: two scattered, two composed
    for (int i = 0; i < 4; i++) {
        if (i == 0 && uTier < 0.5) continue;                                  // tier 0 leaves out the farthest rank
        float fi = float(i);
        float D = (i == 0 ? 170.0 : i == 1 ? 100.0 : i == 2 ? 52.0 : 23.0) * far;
        if (D > floorZ) continue;
        float tD = D / rd.z;
        // the mist between what is behind and this rank
        float m = 1.0 - exp(-(mistDepth(rd, min(lastT, 400.0)) - mistDepth(rd, tD)) * wisp);
        col = mix(col, mistC, m); alpha = mix(alpha, 1.0, m);
        lastT = tD;
        float mpp = D * 2.0 * uFov / uResolution.y;
        float X = tanX * D, Y = tanY * D + EYE;
        Hit h;
        if (i < 2) h = rank(X + fi * 37.0 + uSeed * 50.0, Y, i == 0 ? 16.0 : 24.0, 26.0 + 3.0 * fi, fi + 1.0, mpp);
        else {
            h = noHit();
            float e = sxK * D;                                                // half the frame's width, in metres, at this rank
            float day = floor(uSeed * 4.0), odd = mod(day, 2.0);               // the two wide arbors trade places from day to day; the tall trees take turns in front
            if (i == 2) {
                tree(h, X, Y, mix(0.25, 0.44, smoothstep(0.6, 1.5, uAspect)) * e, 39.0, odd > 0.5 ? 3.0 : 1.0, 1.0, 1.0, mpp);   // the hero, right of centre
                tree(h, X, Y, -0.5 * e, 29.0, odd > 0.5 ? 1.0 : 3.0, -1.0, 4.0, mpp);
            } else {
                tree(h, X, Y, -0.88 * e, 36.0, day > 1.5 ? 0.0 : 2.0, 1.0, 7.0, mpp);        // a near trunk that frames the left
            }
        }
        float hz = haze(D, 0.0013);                                         // chosen so that full fog leaves the hero a ghost
        // the soma's breath warms the air at each foot after dark
        col += W_GOLD * h.glow * night * 0.07 * (1.0 - hz) * smoothstep(-1.0, 1.5, Y);
        alpha = clamp(alpha + h.glow * night * 0.12 * smoothstep(-1.0, 1.5, Y), 0.0, 1.0);
        if (h.cov > 0.003 || (night > 0.01 && h.d - h.rad < 0.012 * h.S)) {
            // a round limb: across its width the normal turns from one edge, through facing us, to the other
            vec2 e = vec2(1.5 / 1024.0, 0.0) * exp2(h.lod);
            vec2 g = vec2(0.0, 1.0);
            if (uTier > 0.5 || i >= 2)                                        // tier 0 shades only the composed ranks as round limbs
                g = vec2(treeAt(h.q + e.xy, h.sp, h.lod).r - treeAt(h.q - e.xy, h.sp, h.lod).r, treeAt(h.q + e.yx, h.sp, h.lod).r - treeAt(h.q - e.yx, h.sp, h.lod).r);
            g.x *= h.flip;
            g = normalize(g + 1e-6);
            float s = clamp(h.d / max(h.rad, 1e-5), 0.0, 1.0);
            vec3 n = normalize(vec3(g * s, -sqrt(max(1.0 - s * s, 0.0)) - 0.05));
            float thick = smoothstep(0.03, 0.45, h.rad);                      // 0 a twig .. 1 a trunk
            float wide = smoothstep(2.0, 9.0, h.rad / mpp);                    // wide enough on screen to carry bark
            // bark: fissures that run along the limb, on a silver-grey skin
            float around = s * (g.x + 0.35 * g.y > 0.0 ? 1.0 : -1.0);
            float grain = clamp(h.rad / mpp * 0.3, 3.0, 13.0), along = h.arc * h.S;            // fissures a few pixels wide, running the limb's length
            float fiss = 0.6 * vnoise(vec2(around * grain + 40.0 * h.sp, along * 0.22)) + 0.4 * vnoise(vec2(around * grain * 2.3 + 9.0, along * 0.6));
            vec3 bark = mix(vec3(0.03, 0.028, 0.03), vec3(0.15, 0.14, 0.135), thick) * mix(1.0, 0.3 + 1.4 * fiss, wide);
            float rim = pow(s, 3.0);
            vec3 lit = bark * (skyLight(n) * 0.5 + uKeyColor * (wrapDiffuse(n, uKeyDir, 0.1) * 1.5 + 0.35 * rim * rim) + uMoonColor * rim * 2.0);
            lit *= mix(0.55, 1.0, hz * 6.0 > 1.0 ? 1.0 : hz * 6.0);                // the near ranks stand darker: depth
            lit += behind * rim * (0.04 + 0.07 * thick);                       // the sky slides round the edge of a limb
            lit += uKeyColor * specular(n, vec3(0.0, 0.0, -1.0), uKeyDir, mix(0.5, 0.22, uWet)) * (0.5 + 1.5 * uWet) * thick;
            lit *= 1.0 - 0.3 * uWet;
            lit = mix(lit, vec3(0.5, 0.55, 0.62) * (uAmbient + uKeyColor * 0.3), uSnowCover * smoothstep(0.1, 0.55, g.y * s) * 0.85);
            lit = mix(lit, fogC, hz);
            col = mix(col, lit, h.cov); alpha = mix(alpha, 1.0, h.cov);
            if (night > 0.01) {
                vec2 qs = (floor(h.q * 1024.0) + 0.5) / 1024.0;               // the path's identity, unblended
                float sig = signal(h.arc, treeAt(qs, h.sp, 0.0).a, min(0.02, 0.008 * uResolution.y * mpp / h.S)) * night * (1.0 - hz * 0.7) * (i < 2 ? 0.45 : 1.0);
                sig *= mix(1.0, 0.0, smoothstep(3.5, 10.0, h.rad / mpp));   // thoughts are seen in the fine dendrites; a trunk keeps its own counsel
                float core = pow(1.0 - s * s, 2.0);                             // the light runs inside the limb, a thread at its heart
                float halo = exp(-max(h.d - h.rad, 0.0) / (0.003 * h.S + 1.5 * mpp)) * smoothstep(0.15, 0.7, sig);
                vec3 gl = W_GOLD * sig * (2.2 * core * h.cov + 0.5 * halo);
                col += gl; alpha = clamp(alpha + luma(gl) * 2.0, 0.0, 1.0);
            }
        }
    }
    // the mist between the nearest thing and the eye
    float m = 1.0 - exp(-mistDepth(rd, min(lastT, 400.0)) * wisp);
    col = mix(col, mistC, m); alpha = mix(alpha, 1.0, m);
    return finish(alpha > 0.0 ? col / alpha : vec3(0.0), alpha, uv);       // col was accumulated premultiplied
}
