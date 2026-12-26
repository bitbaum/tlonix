// The seahorse coast. A sea that holds the real sky, and a shore that spirals.
// The land is the Mandelbrot set over its seahorse valley, built in cut basalt by two laws only.
// Outside the set, a reef: three low ledges at level lines of the distance to it, so every filament
// becomes a causeway and every spiral a harbour. Inside it, domes: each component rises in equal
// steps along level lines of its depth, by the square root, so every bud is a stepped dome, a small
// one for a small bud and a mountain for the great disc. Nothing is noise: every edge is a fact of
// the set. bake.frag holds the two distances.
#include <noise>
#include <light>
#include <post>

// ---- KEEP IN STEP with bake.frag ---------------------------------------------------------------
const vec2 EYE_C = vec2(-0.77903, 0.14525);
const float HEADING = -0.50;
const float SCALE = 0.0075;
const float PHI = 0.95;
const float R0 = 1.2, R1 = 320.0;
const float CUT = 0.010, CUT_ABS = 0.04;
// -------------------------------------------------------------------------------------------------

const float NR = 3.0;                   // ledges of the reef
const float D0 = 0.048;                 // how far the reef reaches out from the set (the eye stands 1 above the sea)
const float RR = 0.02;                  // rise of a reef ledge
const float HR = NR * RR;               // the reef's top: the level the domes stand on
const float DA = 0.63;                  // a dome's height is DA * sqrt(depth) ...
const float RB = 0.03, SG = 0.2;        // ... cut into steps, each higher than the one below: step j tops out at RB * j * (1 + SG * j)
const float HMAX = 3.8;                 // above the great disc's crown
const float SEA_M = 30.0;               // metres to a world unit, for the water's ripples

// how many whole steps fit under height h; and the height of the top of step j (both above the reef)
float stepOf(float h) { return floor((sqrt(1.0 + 4.0 * SG * max(h, 0.0) / RB) - 1.0) / (2.0 * SG) + 1e-4); }
float stepTop(float j) { return RB * j * (1.0 + SG * j); }

float gYaw;                             // the window turns a little with the frame's shape and the seed
const float RD = 0.25 / SCALE;           // the great disc's radius
vec2 gDisc;                             // and its centre, on the sea plane

// The map at a point of the sea plane: x how far outside the set, y how deep inside (world units).
vec2 mapUv(vec2 xz, out float r) {
    r = length(xz);
    float phi = atan(xz.x, xz.y) + gYaw;
    return vec2(phi / PHI * 0.5 + 0.5, max(log(r / R0) / log(R1 / R0), 0.0));      // nearer than the map's first row: that row
}
vec2 setAt(vec2 xz, float lod) {
    float r; vec2 uv = mapUv(xz, r);
    if (abs(uv.x - 0.5) > 0.5 || uv.y < 0.0 || uv.y > 1.0) return vec2(r, 0.0);     // beyond the map: open sea
    vec2 b = wBakeLod(uv, lod).rg;
    return b * b * r;
}
// Which mip of the map a sample deserves. The map is far finer than the screen along the view and
// about as fine across it; the mips are square, so this leans toward the view's side.
float lodAt(float t, float rr, float sinDip) {
    float along = t * 2.0 * uFov / uResolution.y / (max(sinDip, 0.02) * rr);
    return clamp(0.75 * log2(along / 0.00273), 1.6, 4.0);
}

// The land under a point, for a ray travelling level along dir (zero: in no direction). yy: the
// height below which nothing matters to the ray. want: the stride the ray hopes for. T: the land's
// height. Dn: how far the ray may go before it could meet a wall that rises above yy. Ds: how far
// away any land is. id: x the kind (0 sea, 1 reef, 2 dome, 3 the great disc), y the step.
void terrain(vec2 xz, vec2 dir, float yy, float want, float lod, out float T, out float Dn, out float Ds, out vec2 id) {
    float r; vec2 uv = mapUv(xz, r);
    bool inMap = abs(uv.x - 0.5) <= 0.5 && uv.y >= 0.0 && uv.y <= 1.0;
    vec2 s = vec2(r, 0.0);
    if (inMap) { vec2 b = wBakeLod(uv, lod).rg; s = b * b * r; }
    float k = -1.0, j = stepOf(DA * sqrt(s.y));
    T = 0.0; id = vec2(0.0); Ds = s.x - D0;
    if (j >= 1.0) { T = HR + stepTop(j); id = vec2(2.0, j); }
    else if (Ds < 0.0) { k = min(floor(-Ds / (D0 / NR)), NR - 1.0); T = RR * (k + 1.0); id = vec2(1.0, k); }
    float kn = max(k + 1.0, floor(yy / RR)), jy = stepOf(yy - HR) + 1.0;
    if (j < 1.0 && kn < NR) Dn = s.x - D0 * (1.0 - kn / NR);
    else {
        float th = stepTop(max(j + 1.0, jy)) / DA;
        // The depth changes at most twice as fast as the ground. The bake builds no bud shallower
        // than CUT of its distance from the eye (or CUT_ABS), nor, so, narrower than twice that: where there is
        // none the depth may be anything up to that, and a stride shorter than a bud cannot step
        // over one. A coarse mip of the map's third channel knows whether any dome stands within a
        // longer stride: if none does, the ray may take it.
        float cut = max(CUT * r, CUT_ABS);
        Dn = s.x + 0.5 * (th * th - max(s.y, cut));
        if (s.y < 0.5 * cut) {
            Dn = max(Dn, 1.5 * cut);
            if (inMap && Dn < want) {
                float L = clamp(ceil(log2(2.2 * want / (0.00093 * r))), 3.0, 7.0);
                if (wBakeLod(uv, L).b < 0.002) Dn = max(Dn, 0.45 * exp2(L) * 0.00093 * r);
                else if (wBakeLod(uv, L - 2.0).b < 0.002) Dn = max(Dn, 0.45 * exp2(L - 2.0) * 0.00093 * r);
            }
        }
    }
    // the great disc, exactly: its steps are circles, and a ray meets a circle where it meets it
    vec2 q = xz - gDisc;
    float rho2 = dot(q, q), jd = rho2 < RD * RD ? stepOf(DA * sqrt(RD - rho2 / RD)) : 0.0;
    if (jd >= 1.0 && HR + stepTop(jd) > T) { T = HR + stepTop(jd); id = vec2(3.0, jd); }
    float th = stepTop(max(jd + 1.0, jy)) / DA, rj2 = RD * (RD - th * th);
    if (rj2 > 0.0 && rho2 > rj2) {
        float b = dot(q, dir), disc = b * b - (rho2 - rj2);
        if (dot(dir, dir) < 0.5) Dn = min(Dn, sqrt(rho2) - sqrt(rj2));
        else if (b < 0.0 && disc > 0.0) Dn = min(Dn, -b - sqrt(disc));
    }
}
float heightAt(vec2 xz, float lod) {
    vec2 s = setAt(xz, lod), q = xz - gDisc;
    float j = stepOf(DA * sqrt(s.y)), rho2 = dot(q, q);
    if (rho2 < RD * RD) j = max(j, stepOf(DA * sqrt(RD - rho2 / RD)));
    if (j >= 1.0) return HR + stepTop(j);
    return s.x < D0 ? RR * (min(floor((D0 - s.x) / (D0 / NR)), NR - 1.0) + 1.0) : 0.0;
}

struct Hit {
    float t;        // distance to the land that was hit, or -1
    float kind;     // 0 the top of a step, 1 its wall
    vec2 id;
    float yRel;     // on a wall: 0 at its foot .. 1 at its top
    float foot;     // on a wall: the height of its foot
    float cov;      // 1 on a hit; on a miss, how much of the pixel a rim just under the ray covers
    float tNear; vec2 idNear;
    bool sea;       // the ray ended on the water
};

// A ray against the stacked ledges. They are prisms, so the walk is exact: step by the distance to
// the next wall that is tall enough to matter, and fall by no more than the margin that was allowed.
// tBase: distance already travelled (for the pixel's footprint when this is a reflected ray).
Hit march(vec3 ro, vec3 rd, float tStart, float tBase, int steps) {
    Hit h; h.t = -1.0; h.kind = 0.0; h.id = vec2(0.0); h.yRel = 0.0; h.foot = 0.0; h.cov = 0.0; h.tNear = -1.0; h.idNear = vec2(0.0); h.sea = false;
    float hLen = max(length(rd.xz), 1e-4), dip = -rd.y / hLen, sinDip = abs(rd.y);
    vec2 dir = rd.xz / hLen;
    // a mirrored ray that passes the great disc by has nothing taller than the domes to meet
    float bd = dot(ro.xz - gDisc, dir);
    float top = tBase > 0.0 && (bd > 0.0 || dot(ro.xz - gDisc, ro.xz - gDisc) - bd * bd > RD * RD) ? 1.3 : HMAX;
    float bias = tBase > 0.0 ? 1.0 : 0.0;
    float t = tStart, tPrev = tStart, T = 0.0, TPrev = 0.0, Dn, Ds; vec2 id, idPrev = vec2(0.0);
    bool hit = false;
    for (int i = 0; i < 80; i++) {
        if (i >= steps) break;
        vec3 p = ro + rd * t;
        float rr = length(p.xz);
        if (rr > R1 * 0.97 || p.y > top) break;
        float pix = pixelCone(tBase + t);
        float m = dip > 0.0 ? 0.35 * p.y + 0.004 : 2.0 * pix;
        float want = dip > 0.0 ? min(m, p.y + 1e-3) / dip : 0.08 * rr;
        terrain(p.xz, dir, p.y - m, want, lodAt(tBase + t, rr, sinDip) + bias, T, Dn, Ds, id);
        if (p.y < T) { hit = true; break; }
        if (p.y <= 0.0) { h.sea = true; break; }
        TPrev = T; idPrev = id;
        // a rim just under a level ray covers part of the pixel (a ray that looks down finds its edges by itself)
        if (T > 0.0 && dip < 0.2) { float c1 = (1.0 - smoothstep(0.0, 1.5 * pix, p.y - T)) * smoothstep(0.2, 0.08, dip); if (c1 > h.cov) { h.cov = c1; h.tNear = t; h.idNear = id; } }
        if (dip > 0.0 && p.y / dip <= Ds * 0.85) { h.sea = true; break; }           // nothing between here and the water
        // toward the next wall by most of the way; once it is a hair away, step across its line
        float eps = max(0.5 * pix, 0.001 * rr);
        float s = Dn * 0.8 > 3.0 * eps ? Dn * 0.8 : max(Dn, 0.0) + eps;
        if (dip > 0.0) s = min(s, want);
        s = max(s, Ds * 0.8);                                                         // over open water there is nothing to meet
        tPrev = t; t += s / hLen;
    }
    if (!hit) {
        // out of steps over land, going down: the ray lands on the level it was last over, or on
        // the one below where that has ended
        if (!h.sea && rd.y < 0.0 && T > 0.0) {
            for (int i = 0; i < 3; i++) {
                float tl = (T - ro.y) / rd.y; vec3 pl = ro + rd * tl;
                float Tl = heightAt(pl.xz, lodAt(tBase + tl, length(pl.xz), sinDip));
                if (Tl > T - 1e-4) { h.t = tl; h.kind = 0.0; h.id = vec2(T > HR + 1e-4 ? 2.0 : 1.0, 1.0); h.cov = 1.0; return h; }
                T = Tl;
                if (T <= 0.0) break;
            }
        }
        if (!h.sea && rd.y < 0.0) h.sea = true;
        return h;
    }
    // close in on the surface, then tell a top from a wall
    float a = tPrev, b = t, Ta = TPrev; vec2 ida = idPrev;
    for (int i = 0; i < 6; i++) {
        float mid = 0.5 * (a + b); vec3 p = ro + rd * mid;
        terrain(p.xz, dir, p.y, 0.0, lodAt(tBase + mid, length(p.xz), sinDip) + bias, T, Dn, Ds, id);
        if (p.y < T) b = mid; else { a = mid; Ta = T; ida = id; }
    }
    vec3 pb = ro + rd * b;
    terrain(pb.xz, dir, pb.y, 0.0, lodAt(tBase + b, length(pb.xz), sinDip) + bias, T, Dn, Ds, id);
    h.id = id; h.cov = 1.0;
    if (rd.y < 0.0 && T - pb.y <= (b - a) * sinDip * 1.5 + 1e-5) { h.kind = 0.0; h.t = (T - ro.y) / rd.y; }
    else { h.kind = 1.0; h.t = b; h.foot = Ta; h.yRel = clamp((pb.y - Ta) / max(T - Ta, 1e-4), 0.0, 1.0); }
    return h;
}

// ---- the land's surface ---------------------------------------------------------------------------
// Mist lies in the bays: thin over open water, thick where land is near on every side. How much of
// it a ray crosses on its way down to height y at the point p.
float bayMist(vec3 p, vec3 rd, float t) {
    float top = 0.07 + 0.06 * uFog + 0.05 * uNight;
    float near = setAt(p.xz, 5.0).x;                                               // how far the land is, over a wide patch
    float shelter = exp(-near / (0.35 + 0.5 * uFog));
    float path = min(max(top - p.y, 0.0) / max(abs(rd.y), 0.02), 0.25 * t);
    float low = smoothstep(14.0, 0.0, abs(uSunElev));                               // the hour around sunrise and sunset
    float dens = (0.04 + 0.22 * low + 0.25 * uNight + 0.5 * uFog + 0.3 * uSnow + 0.2 * uRain) * (1.0 - 0.6 * length(uWind));
    return 1.0 - exp(-dens * path * shelter);
}
vec3 mistColor(vec3 rd) { return fogColor(rd) * (1.0 + 0.1 * (1.0 - uFog)); }

// Basalt: columns, cut level at each step. Their tops pave the ledges, their sides stripe the walls.
vec3 shadeLand(vec3 p, vec3 rd, float t, float kind, vec2 id, float yRel, float foot, bool full) {
    float rr = length(p.xz), pix = pixelCone(t), lod = lodAt(t, rr, abs(rd.y));
    float rise = id.x < 1.5 ? RR : stepTop(id.y) - stepTop(id.y - 1.0);
    // far away a step is thinner than a pixel: there the top and the wall are one surface
    float blend = smoothstep(0.35, 1.0, pix / rise);
    float wall = mix(kind, 0.62, blend);
    // and where a dome's rim is steep, its treads are slivers between walls: there it is a wall
    if (id.x > 1.5) {
        float ta = stepTop(id.y) / DA, tb = stepTop(id.y + 1.0) / DA;
        wall = mix(wall, 1.0, smoothstep(2.5, 0.8, 0.5 * (tb * tb - ta * ta) * max(abs(rd.y), 0.02) / pix) * (1.0 - blend));
    }
    vec3 nW = vec3(0.0, 0.0, -1.0);
    float up = 1.0;                                                                // on a top: how far the next wall up is
    if (wall > 0.01) {
        if (id.x > 2.5) { vec2 q = p.xz - gDisc; nW = normalize(vec3(q.x, 0.0, q.y)); }
        else {
            float e = max(1.5 * pix, 0.004 * rr * exp2(lod));
            vec2 s0 = setAt(p.xz, lod), sx = setAt(p.xz + vec2(e, 0.0), lod), sz = setAt(p.xz + vec2(0.0, e), lod);
            vec2 g = vec2((sx.x - sx.y) - (s0.x - s0.y), (sz.x - sz.y) - (s0.x - s0.y));
            nW = normalize(vec3(g.x, 0.0, g.y) + vec3(0.0, 0.0, -1e-6));
        }
    }
    if (wall < 0.99) {
        float T, Dn, Ds; vec2 i2;
        terrain(p.xz, vec2(0.0), p.y + 1e-4, 0.0, lod, T, Dn, Ds, i2);
        up = smoothstep(0.0, 1.2 * rise, Dn);
    }
    // the columns: their heads pave the tops, their sides stripe the walls; each size is kept only
    // while it is wider than a pixel
    float k1 = smoothstep(0.3, 0.08, pix * 15.0), k2 = smoothstep(0.22, 0.07, pix * 46.0) * wall, k3 = smoothstep(0.3, 0.08, pix * 4.0);
    float joint = 1.0, tone = 1.0;
    if (full) {
        if (k1 > 0.0) { vec3 c = cells(p.xz * 15.0); joint = 1.0 - k1 * 0.6 * smoothstep(0.09, 0.02, c.y - c.x); tone = joint * mix(1.0, 0.78 + 0.44 * c.z, k1); }
        if (k2 > 0.0 && uTier > 0.5) tone *= mix(1.0, 0.85 + 0.3 * cells(p.xz * 46.0 + 5.0).z, k2);
        if (k3 > 0.0 && uTier > 1.5) tone *= mix(1.0, 0.82 + 0.36 * cells(p.xz * 4.0 + 17.0).z, k3 * 0.7);
    }
    vec3 alb = vec3(0.027, 0.0285, 0.032) * tone;
    // light: the key on tops and on walls that face it, the sky on everything, less in the corners
    float sh = 1.0, el = uKeyDir.y / max(length(uKeyDir.xz), 1e-3);
    if (full && uTier > 0.5 && uKeyDir.y > 0.0) {
        vec2 lh = normalize(uKeyDir.xz + 1e-5);
        float s = 0.03;
        int n6 = uTier > 1.5 ? 7 : 4;
        float grow = uTier > 1.5 ? 2.6 : 3.4;
        for (int i = 0; i < 7; i++) {
            if (i >= n6) break;
            float Ts = heightAt(p.xz + lh * s, lod);
            sh *= 1.0 - smoothstep(0.0, 0.01 + 0.15 * s * el, Ts - (p.y + s * el));
            s *= grow;
        }
    }
    // by night the eye has opened: stone under the Moon and the stars is lifted, so the land still reads
    float lift = 1.0 + 3.0 * uNight;
    vec3 key = uKeyColor * sh * step(0.0, uKeyDir.y) * (1.0 + 1.5 * uNight);
    vec3 litTop = key * max(uKeyDir.y, 0.0) + skyLight(vec3(0.0, 1.0, 0.0)) * (0.45 + 0.55 * up) * lift;
    vec3 litWall = key * max(dot(nW, uKeyDir), 0.0) + skyLight(nW) * (0.3 + 0.5 * mix(yRel, 0.6, blend)) * lift;
    vec3 col = alb * mix(litTop * 1.15, litWall * 0.85, wall);
    // the paving is worn smooth: toward a low sun or the Moon it takes a sheen
    col += key * specular(vec3(0.0, 1.0, 0.0), -rd, uKeyDir, 0.42 - 0.2 * uWet) * (1.0 - wall) * joint * (0.04 + 0.1 * uWet) * (1.0 - uFog) * (1.0 - 0.5 * uCloud);
    // wet stone answers the sky: always at the waterline, everywhere in rain
    float tide = smoothstep(0.022, 0.004, p.y) * step(foot, 0.001);
    float wet = max(uWet, tide);
    vec3 n = normalize(mix(vec3(0.0, 1.0, 0.0), nW, wall));
    vec3 R = reflect(rd, n); R.y = abs(R.y);
    col = mix(col * (1.0 - 0.45 * wet), fogColor(R) * 0.55, fresnel(dot(-rd, n), 0.03) * (0.025 + 0.7 * wet));   // the sky without its discs: stone is no mirror
    // snow lies on what is level, deepest in the corners
    float snow = uSnowCover * (1.0 - wall) * smoothstep(0.012, 0.03, p.y) * (0.85 + 0.15 * joint);
    col = mix(col, vec3(0.6, 0.64, 0.7) * (key * max(uKeyDir.y, 0.0) + skyLight(vec3(0.0, 1.0, 0.0)) * (0.7 + 0.3 * up)), snow);
    // the one thing that glows: at night a hair of gold where the stone meets the sea
    float hair = step(foot, 0.001) * kind * smoothstep(1.6 * pix, 0.5 * pix, p.y) * smoothstep(0.25, 0.7, uNight) * (1.0 - 0.8 * uFog);
    float breath = 0.72 + 0.28 * sin(uTime * 0.21 + 0.6 * p.x + 0.4 * p.z);
    col += W_GOLD * hair * breath * 0.22 / (1.0 + t * 0.06);
    col = aerial(col, rd, t, 0.006);
    return mix(col, mistColor(rd), bayMist(p, rd, t));
}

// ---- water ------------------------------------------------------------------------------------------
// The surface's slope at p (metres), filtered so that nothing finer than a pixel survives.
vec2 ripples(vec2 p, float foot, float t) {
    vec2 w = normalize(uWind + vec2(0.3, 0.1)), drift = w * uTime;
    float wind = length(uWind);
    vec2 s = vec2(0.0), p0 = p;
    float amp = (0.006 + 0.06 * wind + 0.02 * uRain) / (1.0 + t * 0.004), f = 0.16;
    int n = octaves(5);
    for (int i = 0; i < 5; i++) {
        if (i >= n) break;
        float keep = smoothstep(2.5, 0.6, foot * f);
        vec2 q = p * f + drift * (0.12 + 0.05 * float(i)) * sqrt(f) * 3.0;
        s += amp * keep * vec2(gnoise(q + vec2(0.0, 7.3)), gnoise(q.yx * vec2(1.0, 0.72) + vec2(13.1, 0.0)));
        p = mat2(0.8, 0.6, -0.6, 0.8) * p; f *= 2.3; amp *= 0.66;
    }
    // rain: rings that open where drops land, near the eye where they can be seen
    if (uRain > 0.01 && t < 140.0 && uTier > 0.5) {
        vec2 g = p0 / 1.6, id = floor(g);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y)), h = hash22(c);
            float age = fract(uTime * (0.35 + 0.3 * h.x) + h.y * 7.0);
            if (hash12(c + 3.0) > uRain * 0.6) continue;
            vec2 d = g - c - 0.2 - 0.6 * hash22(c + 11.0);
            float r = length(d), ring = r - age * 1.1;
            s += normalize(d + 1e-5) * sin(ring * 26.0) * exp(-ring * ring * 40.0) * (1.0 - age) * 0.1 * smoothstep(140.0, 40.0, t);
        }
    }
    return s;
}

vec4 world(vec2 uv) {
    gYaw = mix(-0.24, 0.0, smoothstep(0.7, 1.4, uAspect)) + (fract(uSeed * 7.31 + 0.5) - 0.5) * 0.05;
    {
        vec2 f = vec2(sin(HEADING), cos(HEADING)), v = (vec2(-1.0, 0.0) - EYE_C) / SCALE;
        vec2 m = vec2(dot(v, vec2(f.y, -f.x)), dot(v, f));                           // the disc's centre as the map has it
        float cy = cos(gYaw), sy = sin(gYaw);
        gDisc = vec2(cy * m.x - sy * m.y, sy * m.x + cy * m.y);
    }
    vec3 rd = camRay(uv), ro = vec3(0.0, 1.0, 0.0);
    // nothing on this coast stands higher than nine degrees above the horizon: the rest is sky
    if (rd.y > 0.16 * length(rd.xz)) return finish(vec3(0.0), 0.0, uv);
    int steps = uTier > 1.5 ? 80 : uTier > 0.5 ? 48 : 36;
    Hit h = march(ro, rd, 1.02 * R0 / max(length(rd.xz), 0.2), 0.0, steps);
    if (h.t > 0.0) {
        vec3 p = ro + rd * h.t;
        return finish(shadeLand(p, rd, h.t, h.kind, h.id, h.yRel, h.foot, true), 1.0, uv);
    }
    vec3 near = vec3(0.0);
    if (h.cov > 0.0) { vec3 p = ro + rd * h.tNear; p.y = heightAt(p.xz, 0.0); near = shadeLand(p, rd, h.tNear, 0.0, h.idNear, 0.0, 1.0, false); }
    if (!h.sea) return finish(near, h.cov, uv);

    // the sea
    float t = 1.0 / -rd.y;
    vec3 P = ro + rd * t;
    float foot = t * t * 2.0 * uFov / uResolution.y * SEA_M;
    vec2 slope = ripples(P.xz * SEA_M, foot, t * SEA_M);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 R = reflect(rd, n);
    R.y = abs(R.y) + 0.0004; R = normalize(R);
    vec3 refl = skyDir(R);
    float shore = setAt(P.xz, lodAt(t, length(P.xz), -rd.y)).x - D0;               // how far the land is from here
    // the land in the mirror: looked for only where the mirrored ray could reach any before it has risen above it
    Hit hr; hr.t = -1.0; hr.cov = 0.0;
    vec2 qd = P.xz - gDisc; float bq = dot(qd, normalize(R.xz));
    if (shore * R.y < 1.3 * length(R.xz) || (bq < 0.0 && dot(qd, qd) - bq * bq < RD * RD))
        hr = march(P + vec3(0.0, 1e-3, 0.0), R, 0.0, t, uTier > 1.5 ? 28 : uTier > 0.5 ? 12 : 8);
    if (hr.t > 0.0) { vec3 q = P + R * hr.t; refl = shadeLand(q, R, t + hr.t, hr.kind, hr.id, hr.yRel, hr.foot, false); }
    else if (hr.cov > 0.0) { vec3 q = P + R * hr.tNear; refl = mix(refl, shadeLand(q, R, t + hr.tNear, 0.0, hr.idNear, 0.0, 1.0, false), hr.cov); }
    float F = mix(fresnel(dot(-rd, n), 0.02), 1.0, 0.2);
    // under the surface: deep water, and by the shore one more ledge, drowned
    vec3 deep = vec3(0.012, 0.03, 0.036) * (uAmbient * 1.6 + uKeyColor * 0.12);
    float shelf = smoothstep(D0 * 0.9, 0.0, shore);
    deep = mix(deep, vec3(0.03, 0.05, 0.05) * (uAmbient * 1.5 + uKeyColor * 0.35 * max(uKeyDir.y, 0.0)), shelf * 0.8);
    vec3 col = mix(deep, refl * (1.0 - 0.25 * uSnowCover), F);
    // the road of light: facets that happen to face the sun or the Moon
    vec3 mm = normalize(wSeenLight() - rd);
    vec2 need = -mm.xz / max(mm.y, 0.05);
    float glint = exp(-dot(slope - need, slope - need) / 0.0007) + 0.2 * exp(-dot(need, need) / 0.01);
    col += uKeyColor * glint * 0.5 * step(0.0, uKeyDir.y) * (hr.t > 0.0 ? 0.0 : 1.0 - hr.cov);
    col = aerial(col, rd, t, 0.006);
    col = mix(col, mistColor(rd), bayMist(P, rd, t));
    col = mix(col, near, h.cov);
    return finish(col, 1.0, uv);
}
