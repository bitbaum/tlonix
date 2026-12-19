// Biomechanical cathedral. A nave of vertebral ribs, open to the real sky.
// Everything is one signed distance field: a rib module repeated down the axis and mirrored across
// it, a ridge spine of vertebrae with a keel under each, two ringed conduits where the ribs take
// root, sinews slung from rib to rib. The floor is still black water that holds the true sky.
// The only colour of its own is one lamp, lit after dark.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float NEAR = 0.3;   // inside this distance of a group's bound, the group is evaluated in full
const float SHELL = 1.5;        // the ribs live within this distance of their arc
const float S = 5.0;            // metres from rib to rib
const float NR = 24.0;          // ribs
const float Z0 = 4.0;           // the first rib
const float EYE = 1.7;          // metres above the water

// The nave's section: each rib is an arc of radius gR about (-gA, gY0), mirrored in x.
// We stand outside its mouth and to one side, and the nave bends away as it goes: the picture is a
// view of something grown, not a kaleidoscope, and a third of the frame is left to the sky.
float gW, gA, gR, gY0, gYA, gXF, gZE, gOX, gOZ, gBR, gBend, gBroken;
mat2 gYaw;
void setup() {
    float ka = smoothstep(0.6, 1.5, uAspect);                  // 0 in a tall frame, 1 in a wide one
    float k = mix(0.6, 1.0, ka);                               // a tall frame gets a narrower, steeper nave
    gW = 6.4 * k; gA = 5.2; gR = gW + gA; gY0 = 4.6;
    gYA = gY0 + sqrt(gR * gR - gA * gA);                       // the ridge
    gXF = -gA + sqrt(gR * gR - gY0 * gY0);                     // where a rib meets the water
    gZE = Z0 + (NR - 1.0) * S + 0.4;                           // the far end
    gBR = 9.4;                                                   // radius of the flying ribs
    gOX = mix(-0.3, -3.5, ka); gOZ = mix(16.0, 19.0, ka);
    gYaw = rot(mix(0.0, 0.15, ka));
    gBend = 0.00012 + 0.00008 * hash11(uSeed * 91.0 + 3.0);    // the nave is not straight: it was grown
    gBroken = 1.0 + floor(hash11(uSeed * 57.0 + 9.0) * 2.0);   // one rib near the mouth has broken
}
// (the bend is a shear of x by z squared: distances stay true to a part in a thousand)
vec3 toNave(vec3 p) { p.xz = gYaw * p.xz; p.x += gOX; p.z -= gOZ; p.x -= gBend * p.z * p.z; return p; }
vec3 fromNave(vec3 q) { q.x += gBend * q.z * q.z; q.z += gOZ; q.x -= gOX; q.xz = transpose(gYaw) * q.xz; return q; }

// x: distance, y: material (0 bone, 1 chrome)
// Three groups, each behind a cheap lower bound, so a ray in open air pays for almost nothing:
// the ribs (a shell around the arch), the ridge (a tube), the flying ribs (their own shell).
// `fine` is everything a shadow or an occlusion sample cannot tell apart: the vertebrae's joints,
// the processes, the chrome.
vec2 mapM(vec3 pw, bool fine) {
    vec3 p = toNave(pw);
    float x = abs(p.x), side = p.x < 0.0 ? 1.0 : 0.0;
    float zc = clamp(floor((p.z - Z0) / S + 0.5), 0.0, NR - 1.0);
    float z = p.z - Z0 - zc * S;
    vec2 v = vec2(x + gA, p.y - gY0);
    float rad = length(v) - gR;
    float pier = clamp(floor((p.z - Z0) / (4.0 * S) + 0.5), 0.0, floor((NR - 1.0) / 4.0));
    float zp = p.z - Z0 - pier * 4.0 * S;
    vec2 bc = vec2(gXF + 6.4 - gBR, 0.0), bv = vec2(x, p.y) - bc;
    float brad = length(bv) - gBR;
    float bRib = length(max(abs(vec2(rad, z)) - vec2(SHELL, 0.45), 0.0));
    float bRidge = length(vec2(p.x, p.y - gYA + 1.4)) - 2.6;
    // a flying rib that never grew, or fell: the first on the left (it would cross the open sky),
    // and one in five of the rest. Where one is gone the bound is the way to the next pier's.
    bool gone = pier < 0.5 ? side > 0.5 : hash11(pier * 7.3 + side * 3.1 + uSeed * 29.0 + 2.0) < 0.2;
    float bFly = gone ? min(4.0 * S - 0.5 - zp, pier > 0.5 ? 4.0 * S - 0.5 + zp : 1e3) : length(max(abs(vec2(brad, zp)) - vec2(0.6, 0.5), 0.0));
    float far = min(min(bRib, bRidge), bFly);
    if (far > NEAR) return vec2(far, 0.0);

    float end = p.z - gZE;
    float hv = hash11(zc * 3.7 + 1.0 + uSeed * 17.0);
    float major = 1.0 - step(0.5, mod(zc, 4.0));                             // every fourth rib is a pier
    float bone = 1e3, chrome = 1e3;
    // a group that is skipped still counts, by its bound
    float skipped = min(min(bRib < NEAR ? 1e3 : bRib, bRidge < NEAR ? 1e3 : bRidge), bFly < NEAR ? 1e3 : bFly);

    if (bRib < NEAR) {
        // the rib: a slender blade of bone, deep at the root and the crown, waisted between,
        // made of vertebrae: flared end-plates, a hairline joint, a process on the back of each
        float ang = atan(v.y, v.x), arc = ang * gR;                          // arc: metres along the rib
        float crown = smoothstep(0.45, 1.2, ang), root = smoothstep(0.12, -0.42, ang);
        // no two alike, nor a rib like its twin across the nave: each swells or draws in at mid
        // height and leans a little out of its plane (both gone by the crown, where the two meet)
        vec2 hs = hash22(vec2(zc * 5.1 + 4.0, side * 9.7 + uSeed * 13.0));
        float mid = smoothstep(-0.25, 0.3, ang) * smoothstep(1.0, 0.5, ang);
        float r2 = rad + 0.1 * crown + (hs.x - 0.5) * 0.44 * mid;
        float z2 = z + (hs.y - 0.5) * 0.3 * mid;
        float tr = (0.2 + 0.28 * crown + 0.2 * root * root) * (1.0 + 0.4 * major) + 0.04 * hv;
        float tz = (0.15 + 0.03 * root) * (1.0 + 0.4 * major);
        // (an ellipse's distance to first order, so a ray passing a blade's edge is not held up by its thinness)
        vec2 q = vec2(r2 / tr, z2 / tz);
        float k0 = length(q);
        float rib = k0 * (k0 - 1.0) / max(length(q / vec2(tr, tz)), 1e-3);
        float lod = smoothstep(80.0, 38.0, p.z);                             // far down the nave the fine work would only shimmer
        // the root: where a rib goes into the water it swells
        float socket = length(vec3(x - gXF - 0.02, p.y * 1.6, z)) - (0.27 + 0.12 * major);
        if (fine) {
            float ul = fract(arc / 0.66 + hv) - 0.5, jn = abs(ul) * 2.0;     // one vertebra: jn 0 at its waist .. 1 at the joint
            rib += (0.016 * smoothstep(0.84, 1.0, jn) - 0.02 * smoothstep(0.35, 0.84, jn)) * lod;
            float sv = hash11(floor(arc / 0.66 + hv) * 5.3 + zc + side * 2.9);   // no two processes alike
            float sl = (0.2 + 0.2 * major + 0.3 * sv * sv) * smoothstep(-0.2, 0.15, ang) * smoothstep(1.3, 0.9, ang);
            vec2 sa = vec2(r2 - tr * 0.4, ul * 0.66), sb = vec2(tr * 0.6 + sl, 0.16 * sl + 0.06);
            float st = clamp(dot(sa, sb) / dot(sb, sb), 0.0, 1.0);
            float spike = length(vec3(sa - sb * st, z2)) - mix(0.075, 0.018, st);
            bone = smin(rib, spike, 0.09);
            // chrome: a cord along the rib's inner edge; on the piers a band of it at every joint
            chrome = length(vec2(r2 + tr * 0.95 + 0.03, z2)) - (0.06 + 0.025 * major);
            chrome = min(chrome, max(rib - 0.03, (1.0 - jn) * 0.33 - 0.045) + (1.0 - major) * 10.0 + (1.0 - lod) * 0.1);
        } else bone = rib;
        // the broken one: a length of it is gone, the stump below and the remnant above end in splinters
        if (zc == gBroken && side > 0.5) {
            float gap = min(ang - 0.3, 0.8 - ang) * gR;
            if (fine) gap += 0.5 * vnoise(vec2(r2 * 7.0, z2 * 11.0)) + 0.25 * vnoise(vec2(r2 * 23.0 + 5.0, z2 * 31.0)) - 0.3;
            bone = max(bone, gap); chrome = max(chrome, gap + 0.1);
        }
        bone = smin(bone, socket, 0.5);
    }
    if (bRidge < NEAR) {
        // the ridge: vertebrae, swollen where a rib arrives, a groove between; a keel under each, raked
        // toward the far end; twin chrome pipes threaded under them
        float fz = fract((p.z - Z0) / S + 0.5) - 0.5;
        float spine = length(vec2(p.x * 0.8, p.y - gYA - 0.15)) - (0.36 + 0.2 * cos(fz * 6.2832) * (1.0 + 0.3 * major));
        spine += 0.06 * smoothstep(0.36, 0.5, abs(fz));
        vec3 pa = vec3(p.x * 2.2, p.y - (gYA - 0.3), z), ba = vec3(0.0, -1.5 - 0.5 * hv - 1.5 * major, 0.7 + 0.5 * major);
        float kt = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float keel = (length(pa - ba * kt) - mix(0.3, 0.035, sqrt(kt))) * 0.45;
        bone = smin(smin(bone, max(spine, end), 0.7), keel, 0.25);
        if (fine) chrome = min(chrome, max(length(vec2(x - 0.34, p.y - gYA + 0.42)) - 0.085, end));
    }
    if (bFly < NEAR) {
        // the piers are braced from outside: a flying rib from the shoulder out and down to the water
        float bw = 0.13 + 0.17 * smoothstep(0.0, 8.0, p.y);                  // slender at the water, stout at the shoulder
        float fly = max((length(vec2(brad / (bw * 1.5), zp / bw)) - 1.0) * bw, -rad - 0.05);
        float foot = length(vec3(x - bc.x - gBR, p.y * 1.5, zp)) - 0.28;
        bone = smin(bone, smin(fly, foot, 0.4), 0.3);
    }
    bone = min(bone, skipped);
    return chrome < bone ? vec2(chrome, 1.0) : vec2(bone, 0.0);
}
float mapLo(vec3 p) { return mapM(p, false).x; }
float map(vec3 p) { return mapM(p, true).x; }
#include <march>

// Sphere tracing with a pixel cone: a hit when the surface fills half the pixel; for a miss, how much
// of the pixel the nearest surface covered (gCov) and where (gCovT), so silhouettes are anti-aliased.
float gCov, gCovT;
// Between one rib's slab and the next the nave is empty, except under the ridge: there a ray may
// jump straight to the next slab. It halves the steps of the rays that run down the nave along a wall.
float gapJump(vec3 pw, float rdz) {
    vec3 q = toNave(pw);
    float zl = q.z - Z0, zc = clamp(floor(zl / S + 0.5), 0.0, NR - 1.0), z = zl - zc * S;
    if (abs(z) < 0.6 || abs(rdz) < 1e-4) return 0.0;
    float dt;
    if (z > 0.0) dt = rdz > 0.0 ? (zc > NR - 1.5 ? 1e4 : (S - 0.6 - z) / rdz) : (0.6 - z) / rdz;
    else dt = rdz > 0.0 ? (-0.6 - z) / rdz : (zc < 0.5 ? 1e4 : (0.6 - S - z) / rdz);
    return min(dt, length(vec2(q.x, q.y - gYA + 1.4)) - 2.6);
}
// Before any of that: inside the nave there is nothing until the wall. In section the clear space is
// a lens (the two arcs, less the shell the ribs live in) with the ridge's tube let into its top, and
// a point's clearance in section, divided by the ray's speed in section, is a step that needs no
// distance field at all. A ray down the middle of the nave reaches the far end in two of them.
float trace(vec3 ro, vec3 rd, float tmin, float tmax, float cone, int n) {
    float t = tmin, best = 1e9; gCov = 0.0; gCovT = tmin;
    // the whole of it stands in a box: from the first rib to the last, up to the ridge, out to the
    // flying ribs' feet (and the bend's reach). A ray is marched only while it is inside.
    vec3 o = ro, dn = rd;
    o.xz = gYaw * o.xz; o.x += gOX; o.z -= gOZ; dn.xz = gYaw * dn.xz;       // (the nave's frame, without the bend)
    float rdz = dn.z, xm = gXF + 10.5;
    if (rdz > 1e-4) { tmax = min(tmax, (gZE + 1.0 - o.z) / rdz); t = max(t, (Z0 - 0.8 - o.z) / rdz); }
    else if (o.z < Z0 - 0.8) return -1.0;
    if (rd.y > 1e-4) tmax = min(tmax, (gYA + 1.2 - ro.y) / rd.y);
    if (abs(dn.x) > 1e-4) tmax = min(tmax, ((dn.x > 0.0 ? xm : -xm) - o.x) / dn.x);
    if (t > tmax) return -1.0;
    float sp = length(dn.xy) + 2.0 * abs(gBend) * (gZE + 1.0) * abs(rdz) + 1e-3;
    for (int i = 0; i < 8; i++) {
        vec3 q = toNave(ro + rd * t);
        float c = min(gR - SHELL - length(vec2(abs(q.x) + gA, q.y - gY0)), length(vec2(q.x, q.y - gYA + 1.4)) - 2.6);
        if (c < 0.1) break;
        t += c / sp;
        if (t > tmax) return -1.0;
    }
    for (int i = 0; i < 128; i++) {
        if (i >= n) break;
        float d = map(ro + rd * t), pc = cone * t;
        if (d < pc * 0.5) return t;
        float r = d / pc;
        if (r < best) { best = r; gCovT = t; }
        t += max(d, gapJump(ro + rd * t, rdz));
        if (t > tmax) break;
    }
    gCov = smoothstep(1.5, 0.5, best);
    return -1.0;
}
// occlusion at four scales: creases, the rib's own bulk, its neighbours, the nave's gloom.
// x: how open (0 buried .. 1), y: how deep in a crease (0 .. 1)
vec2 occl(vec3 p, vec3 n) {
    float c = 0.12 - mapLo(p + n * 0.12);
    float o = c * 2.2 + (0.45 - mapLo(p + n * 0.45)) * 0.9;
    if (uTier > 1.5) o += (1.4 - mapLo(p + n * 1.4)) * 0.3 + (3.2 - mapLo(p + n * 3.2)) * 0.1;
    else o *= 1.25;
    return vec2(clamp(1.0 - o, 0.0, 1.0), clamp(c * 9.0, 0.0, 1.0));
}
// a shadow that reaches far enough for a low sun
float shadow(vec3 ro, vec3 rd, int n) {
    float res = 1.0, t = 0.1;
    for (int i = 0; i < 24; i++) {
        if (i >= n) break;
        float d = mapLo(ro + rd * t);
        res = min(res, 9.0 * d / t);
        t += clamp(d, 0.1, 3.0);
        if (res < 0.01 || t > 70.0) break;
    }
    return clamp(res, 0.0, 1.0);
}

// ---- the lamp ---------------------------------------------------------------------------------
// One sanctuary lamp hangs far down the nave. Unlit by day.
// It breathes: a swell of a twentieth over a quarter of a minute, and never anything quicker.
vec3 lampAt() { return fromNave(vec3(0.0, 4.4 + 0.03 * sin(uTime * 0.11), Z0 + 8.0 * S + 1.3)); }
float lampOn() { return smoothstep(0.2, 0.7, uNight) * (0.95 + 0.05 * sin(uTime * 0.4)); }
// its glow along a ray that runs for t metres
vec3 lampGlow(vec3 ro, vec3 rd, float t, float cone) {
    vec3 L = lampAt() - ro;
    float tl = dot(L, rd);
    if (tl < 0.0 || tl > t) return vec3(0.0);
    float d = length(L - rd * tl) / (cone * tl);                            // pixels from the flame
    return W_GOLD * lampOn() * (2.6 * exp(-d * d / 3.5) + 0.3 / (1.0 + d * d * 0.012)) * (1.0 - 0.4 * uFog);
}

// ---- matter -----------------------------------------------------------------------------------
// Bone that is graphite where it is hidden and ivory where it is worn: pale and matte on the backs
// of the ribs, dark and polished on their inner faces, in the joints and in every crease, rubbed
// bright again on the edges and the points. Thin bone lets the light through, warm.
vec3 shade(vec3 p, vec3 rd, float t, float cone, bool full) {
    vec2 m = mapM(p, true);
    vec3 n = wNormal(p, max(0.004, cone * t * 0.8));
    vec2 oc = full || uTier > 1.5 ? occl(p, n) : vec2(0.7, 0.3);
    float ao = oc.x;
    float sh = full && uTier > 0.5 ? shadow(p + n * 0.05, uKeyDir, uTier > 1.5 ? 18 : 6) : 0.35 + 0.65 * ao;
    float ndv = max(dot(n, -rd), 0.0);
    vec3 R = reflect(rd, n);
    vec3 env = R.y > 0.0 ? skyDir(R) : skyColor(vec3(R.x, -R.y, R.z)) * 0.4;
    vec3 Ll = lampAt() - p;
    // (the lamp reaches three bays either way, and no further)
    vec3 lamp = W_GOLD * lampOn() * 2.2 * wrapDiffuse(n, normalize(Ll), 0.5) / (1.0 + dot(Ll, Ll) * 0.035) * smoothstep(30.0, 12.0, length(Ll));
    vec3 col;
    if (m.y > 0.5 && full) {
        // chrome: dark, and all sky (in the water's mirror it is only dark and polished: a thread of
        // chrome there is thinner than a pixel, and would sparkle as the water moves)
        col = env * (1.0 + 2.0 * uNight) * fresnel(ndv, 0.55) * (0.2 + 0.8 * ao) + uKeyColor * (specular(n, -rd, uKeyDir, 0.16) * 1.5 + specular(n, -rd, uKeyDir, 0.5) * 0.8) * sh;
        col += vec3(0.04) * lamp;
    } else {
        vec3 q = toNave(p);
        float rad = length(vec2(abs(q.x) + gA, q.y - gY0)) - gR;
        float arc = atan(q.y - gY0, abs(q.x) + gA) * gR;
        float fine = smoothstep(0.06, 0.008, cone * t);                     // detail only where a pixel can hold it
        if (fine > 0.0 && uTier > 1.5) {
            vec3 pit = vec3(vnoise(p * 27.0), vnoise(p * 27.0 + 17.0), vnoise(p * 27.0 + 31.0)) - 0.5;
            n = normalize(n + pit * 0.2 * fine);
        }
        float fibre = vnoise(vec2(arc * 1.1, q.z * 16.0 + abs(q.x) * 9.0));
        float stain = vnoise(vec2(arc * 0.35 + q.z, q.z * 0.6));
        float drip = smoothstep(0.5, 0.8, vnoise(vec2(q.z * 3.1 + abs(q.x) * 2.3, q.y * 0.3)));   // what the rain has run down
        float tide = smoothstep(1.6, 0.1, q.y + 0.5 * stain);                 // the water has been higher: a dark band at the roots
        // how thin the bone is here (edges, points, the processes): one sample behind the surface
        float thin = full && uTier > 0.5 ? smoothstep(-0.07, 0.0, map(p - n * 0.1)) : 0.1;
        float dark = max(m.y, clamp(0.8 * smoothstep(-0.05, -0.42, rad + 0.3 * (stain - 0.5)) + 0.7 * oc.y, 0.0, 1.0) * (1.0 - 0.6 * thin));
        vec3 alb = mix(vec3(0.5, 0.455, 0.375), vec3(0.075, 0.08, 0.09), dark);
        alb *= (0.8 + 0.3 * fibre * fine + 0.3 * stain) * (0.45 + 0.55 * ao) * (1.0 - 0.45 * tide) * (1.0 - 0.3 * drip * (1.0 - dark)) * (1.0 + 0.25 * thin);
        // snow lies on what faces up, and the wind has plastered rime on the side that faces it
        float snow = 0.0;
        if (uSnowCover > 0.01) {
            float sn = vnoise(p * 2.0) + 0.5 * vnoise(p * 9.0);
            snow = uSnowCover * clamp(smoothstep(0.1, 0.6, n.y + 0.25 * sn) + 0.75 * smoothstep(0.35, 0.95, dot(n, vec3(-0.42, 0.3, -0.86)) + 0.3 * sn), 0.0, 1.0);
        }
        alb = mix(alb * (1.0 - 0.42 * uWet), vec3(0.74, 0.77, 0.82), snow);
        float dif = wrapDiffuse(n, uKeyDir, 0.25 + 0.4 * uNight) * sh;
        vec3 sky = skyLight(n) * (0.8 + 0.5 * uNight);
        // after sunset the glow on the horizon is a light of its own, low and from the sun's side
        vec3 glowDir = normalize(vec3(uSunDir.x, 0.12, uSunDir.z));
        sky += uSunGlow * 0.9 * wrapDiffuse(n, glowDir, 0.6);
        col = alb * (uKeyColor * dif * (1.25 + 3.2 * uNight) + sky * ao + uAmbient * 0.25 * ao * max(-n.y, 0.0) + lamp);
        // light let through: at the thin edges when we look toward it, and a little through the whole
        // blade when the light stands behind it. Warm by the sun, cold by the Moon.
        vec3 wax = mix(vec3(1.0, 0.74, 0.56), vec3(0.72, 0.86, 1.0), uNight) * vec3(0.5, 0.455, 0.375) * (1.0 - snow) * (full ? 1.0 : 0.5);
        float back = max(dot(rd, uKeyDir), 0.0), backG = max(dot(rd, glowDir), 0.0);
        float rim = pow(1.0 - ndv, 3.0);
        col += wax * uKeyColor * (rim * back * (1.0 + 3.0 * uNight) + thin * back * back * back * 0.8 + 0.1 * max(dot(-n, uKeyDir), 0.0)) * (0.25 + 0.75 * sh);
        col += wax * uSunGlow * (thin * backG * backG * 0.55 + 0.1 * wrapDiffuse(-n, glowDir, 0.3));
        // sheen: ivory is soft, graphite is polished and holds the sky; what is rubbed is bright
        float gloss = mix(mix(0.42, 0.17, max(dark, 0.7 * thin)), 0.2, uWet) + 0.4 * snow;
        col += uKeyColor * specular(n, -rd, uKeyDir, gloss) * sh * (0.5 + 0.6 * uWet + 1.0 * uNight + 0.5 * thin);
        col += env * fresnel(ndv, mix(0.045, 0.14, dark)) * ao * (0.55 + 0.4 * uWet + 0.5 * dark) * (1.0 - snow);
    }
    return col;
}

// mist lies on the water and thickens down the nave
float mistAmount(vec3 ro, vec3 rd, float t) {
    float dens = 0.0016 + 0.016 * uNight * (1.0 - uFog) + 0.004 * smoothstep(8.0, -2.0, uSunElev) + 0.05 * uFog + 0.012 * uRain + 0.02 * uSnow;
    return lowMist(ro, rd, min(t, 260.0), dens, 0.7);
}
// (after dark the mist toward the Moon holds its light, and the ribs stand against it)
vec3 mistColor(vec3 rd) {
    return fogColor(rd) * 1.05 + uKeyColor * uNight * (0.04 + 0.9 * pow(max(dot(rd, uKeyDir), 0.0), 5.0));
}
vec3 veil(vec3 col, vec3 ro, vec3 rd, float t) {
    col = mix(col, fogColor(rd), haze(t, 0.003 + 0.004 * uNight));
    return mix(col, mistColor(rd), mistAmount(ro, rd, t));
}

// rain on the water: rings where drops land. Slow ones: a ring takes four or five seconds to spread
// and fade. It is born with no height (or its centre would be a spark) and is not drawn at all
// where a pixel covers more water than a ring is wide.
vec2 rings(vec2 p, float foot) {
    vec2 s = vec2(0.0);
    float near = smoothstep(0.16, 0.05, foot);
    if (uRain < 0.01 || near <= 0.0 || uTier < 0.5) return s;
    vec2 g = p / 0.7, id = floor(g);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = id + vec2(float(x), float(y)), h = hash22(c);
        if (hash12(c + 3.0) > uRain * 0.6) continue;
        // eight to twelve seconds a ring, a whole number of lives in the hour; one crest each
        float age = fract(uTime * (300.0 + floor(160.0 * h.x)) / 3600.0 + h.y * 7.0);
        vec2 d = g - c - 0.2 - 0.6 * hash22(c + 11.0);
        float l = length(d), ring = l - age * 1.1;
        s += d / max(l, 1e-3) * (-ring / 0.11 * exp(-ring * ring / (2.0 * 0.11 * 0.11)) * 1.5) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.2, age) * smoothstep(0.02, 0.14, l) * 0.03 * near;
    }
    return s;
}

vec4 world(vec2 uv) {
    setup();
    vec3 ro = vec3(0.0, EYE, 0.0), rd = camRay(uv);
    float cone = 2.0 * uFov / uResolution.y;
    float tf = rd.y < -1e-4 ? EYE / -rd.y : 1e5;                             // the water
    float t = trace(ro, rd, 0.5, min(tf, 240.0), cone, uTier > 1.5 ? 96 : 56);
    float cov = gCov, covT = gCovT;

    vec3 col = vec3(0.0);
    float alpha = 0.0;
    if (t > 0.0) {
        col = veil(shade(ro + rd * t, rd, t, cone, true), ro, rd, t) + lampGlow(ro, rd, t, cone);
        alpha = 1.0;
    } else {
        vec3 back = vec3(0.0);
        float backA = 0.0;
        if (tf < 1e4) {
            // the water: a mirror with a little dark stone under it
            vec3 P = ro + rd * tf;
            float foot = tf * tf * cone / EYE;
            vec2 sl = rings(P.xz, foot);
            float calm = smoothstep(1.5, 0.3, foot);                                  // (no ripple where a pixel spans a wave)
            sl += (0.003 + 0.005 * uRain + 0.016 * length(uWind)) * calm * vec2(gnoise(P.xz * 0.4 + uTime * 0.03), gnoise(P.zx * 0.4 - uTime * 0.024 + 9.0));
            vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
            vec3 R = reflect(rd, n); R.y = abs(R.y) + 0.001; R = normalize(R);
            // (traced from the eye's mirror image under the water, so that the pixel's cone is as wide as it truly is)
            float tr = trace(P - R * tf, R, tf + 0.05, tf + 200.0, cone * (uTier > 1.5 ? 1.25 : 3.0), uTier > 1.5 ? 66 : uTier > 0.5 ? 36 : 27);
            float rcov = tr > 0.0 ? 1.0 : gCov, rt = (tr > 0.0 ? tr : gCovT) - tf;
            // (the sky's image moves a third as far as the ribs': the Moon and the stars are points, and
            // a point in broken water is a scatter of single bright pixels)
            vec3 Rs = reflect(rd, normalize(vec3(-sl.x * 0.3, 1.0, -sl.y * 0.3))); Rs.y = abs(Rs.y) + 0.001;
            vec3 refl = skyDir(normalize(Rs));
            if (rcov > (uTier > 1.5 ? 0.01 : 0.5)) refl = mix(refl, mix(shade(P + R * rt, R, tf + rt, cone, false), fogColor(R), haze(rt, 0.003 + 0.004 * uNight)), rcov);
            // (the lamp's image is taken from the still mirror: on moving water a point of light breaks into sparks)
            refl += lampGlow(P, vec3(rd.x, -rd.y, rd.z), tr > 0.0 ? rt : 1e4, cone * 1.5);
            float F = mix(fresnel(dot(-rd, n), 0.03), 1.0, 0.3);
            vec3 Ll = lampAt() - P;
            vec3 stone = vec3(0.035, 0.037, 0.042) * (uKeyColor * max(uKeyDir.y, 0.0) + uAmbient + W_GOLD * lampOn() * 5.0 / (1.0 + dot(Ll, Ll) * 0.3));
            back = mix(stone, refl * (1.0 - 0.3 * uSnowCover), F);
            // the light's own glint lies where its mirror image is: what stands in the mirror there, hides it
            if (uTier > 0.5) back += uKeyColor * specular(normalize(vec3(-sl.x * 0.4, 1.0, -sl.y * 0.4)), -rd, uKeyDir, 0.2 + 0.2 * uRain) * (1.0 - rcov) * 0.35 * (1.0 - 0.8 * uCloud);
            back = veil(back, ro, rd, tf) + lampGlow(ro, rd, tf, cone);
            backA = 1.0;
        } else {
            backA = mistAmount(ro, rd, 260.0);                               // open sky: the mist veils it,
            // and in weather the same haze the far ribs dissolve into (or the nave's end would look like a dark door)
            float wv = (1.0 - exp(-0.78 * (14.0 * uFog + 2.5 * uRain + 3.5 * uSnow))) * exp(-max(rd.y, 0.0) * 6.0);
            backA = 1.0 - (1.0 - backA) * (1.0 - wv);
            vec3 g = lampGlow(ro, rd, 1e4, cone);
            back = mistColor(rd) * backA + g;
            backA = clamp(backA + luma(g) * 2.0, 0.0, 1.0);
        }
        // a silhouette that covered part of this pixel; `back` is premultiplied
        if (cov > 0.01) {
            // (below the top tier a silhouette's fringe is not worth a second shading: it takes the gloom's colour)
            vec3 e = veil(uTier > 1.5 ? shade(ro + rd * covT, rd, covT, cone, false) : vec3(0.1, 0.095, 0.085) * (uAmbient + uKeyColor * 0.1), ro, rd, covT);
            back = back * (1.0 - cov) + e * cov;
            backA = backA * (1.0 - cov) + cov;
        }
        alpha = backA;
        col = alpha > 1e-4 ? back / alpha : vec3(0.0);
    }
    return finish(col, alpha, uv);
}
