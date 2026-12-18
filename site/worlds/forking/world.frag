// The garden of forking paths. One pale path leaves our feet and forks; each branch forks again,
// and again, generation after generation, until the forks crowd against the horizon.
// The whole network is one function of the ground: in the coordinates (u, s), where u is the
// bearing from the eye (x / z, which is also the place across the frame) and s the logarithm of
// the distance, generation g fills the band g <= s < g + 1 and holds 2^g forks, so the picture is
// the same at every scale. The lawn is mown in bands that follow the paths; a cypress stands in
// the bed behind each fork; after dusk a lantern burns in every crotch, and the lit forks draw a
// tree of lights under the real stars.
#include <noise>
#include <sdf>
#include <light>
#include <post>

float EYE;                              // metres above the gravel; set once per pixel by frame()
const float LNR = 0.482426;             // each generation is 1.62 times farther; this is ln 1.62
const float HW0 = 0.85;                 // half-width of the first path, metres
const float LAMP = 0.45;                // how far into its generation a fork's lantern stands

// A wide frame holds the whole garden from a standing height on a low terrace. A tall frame cannot:
// there the garden spills past both edges and we stand higher, so the same garden is seen from a
// tower: its middle, composed, instead of a sliver of it.
float spanU() { return max(0.9 * uAspect * uFov, 0.4); } // the garden's half-width as a bearing
void frame() { EYE = 2.8 * pow(0.672 / spanU(), 0.85); }
float firstFork() { return EYE / (0.3 * 2.0 * uFov); }  // metres to the first fork: it sits low in the frame
float SEED() { return floor(uSeed * 997.0); }

// ---- the network --------------------------------------------------------------------------------
// The forks of one generation do not stand in a row: their distance wanders with the bearing.
// (Three sines, not noise: this is asked for hundreds of times a pixel.)
float wanderS(float u) {
    float a = u / spanU(), p = SEED();
    return 0.19 * sin(a * 4.7 + p * 1.3) + 0.12 * sin(a * 13.1 + p * 2.1) + 0.07 * sin(a * 31.0 + p * 0.7);
}
// the bearing of fork k of generation g (k = 0 .. 2^g - 1), a little off its place in the regular tree
// the first generations keep close to the axis; the garden opens as it recedes
float spread(float g) { return 1.0 - 0.4 * exp(-0.75 * max(g - 1.0, 0.0)); }
float forkU(float g, float k) {
    float n = exp2(g);
    float j = g < 0.5 ? 0.0 : (hash12(vec2(k + 0.5, g * 17.0 + SEED())) - 0.5) * (g < 1.5 ? 0.3 : 0.66) / n;
    return spanU() * spread(g) * ((2.0 * k + 1.0) / n - 1.0 + j);
}
// Which fork of generation g a bearing belongs to, f of the way through that generation: the whole
// part is the fork's number; the fraction says which neighbour is the nearer one.
float cellPos(float u, float g, float f) {
    return (u / (spanU() * mix(spread(g), spread(g + 1.0), f)) + 1.0) * exp2(g) * 0.5;
}
float cellOf(float u, float g, float f) { return clamp(floor(cellPos(u, g, f)), 0.0, exp2(g) - 1.0); }
float nearerSide(float x) { return fract(x) < 0.5 ? -1.0 : 1.0; }
// where fork (g, k) itself is on the ground
vec2 forkAt(float g, float k) {
    float u = forkU(g, k), z = firstFork() * exp((g - wanderS(u)) * LNR);
    return vec2(u * z, z);
}
// a branch swings from its fork to the next: mostly straight (a Y, not a candelabra), eased at both ends
float ease(float f) { return mix(f, f * f * (3.0 - 2.0 * f), 0.45); }
float easeD(float f) { return mix(1.0, 6.0 * f * (1.0 - f), 0.45); }
float logDepth(float z, float u) { return log(z / firstFork()) / LNR + wanderS(u); }
float halfWidth(float s) { return HW0 * exp(-0.2231 * max(s, -0.5)); }
// a place in the bed between the two branches of fork (g, k), f of the way through its generation
vec2 bedAt(float g, float k, float f) {
    float pu = forkU(g, k), mid = 0.5 * (forkU(g + 1.0, 2.0 * k) + forkU(g + 1.0, 2.0 * k + 1.0));
    float u = mix(pu, mid, ease(f)), z = firstFork() * exp((g + f - wanderS(u)) * LNR);
    return vec2(u * z, z);
}

// The ground at p (x, z in metres). Returns the signed distance across to the nearest path's centre
// line; hw: that path's half-width; aa: one pixel as a distance across that path; fill: the share
// of ground that is path hereabouts (for generations finer than a pixel); nrm: the unit vector
// across the path (the way the signed distance grows); fk: metres to the nearer fork of that path.
float paths(vec2 p, float gmax, out float hw, out float aa, out float fill, out vec2 nrm, out float fk) {
    float z = p.y, u = p.x / z, s = logDepth(z, u);
    float lat = z * 2.0 * uFov / uResolution.y, dep = z * lat / EYE;        // a pixel's footprint: across, and along the view
    hw = halfWidth(s); aa = lat; fill = 0.0; nrm = vec2(1.0, 0.0);
    if (s < 0.0) {                                                           // before the first fork: one path, swinging in from the left, and the fork's rounded heel
        float up = -0.055 * s * s * spanU(), m = up - 0.11 * s * spanU() / LNR, inv = inversesqrt(1.0 + m * m);
        nrm = vec2(1.0, -m) * inv;
        float d0 = (u - up) * z * inv, dn = length(p - forkAt(0.0, 0.0));
        fk = dn;
        if (dn < abs(d0)) { nrm = normalize(p - forkAt(0.0, 0.0)); return dn; }
        return d0;
    }
    float g = min(floor(s), gmax), f = s - floor(s), n = exp2(g);
    float e = ease(f), de = easeD(f);
    float xc = cellPos(u, g, e), k0 = clamp(floor(xc), 0.0, n - 1.0), side = nearerSide(xc);
    float best = 1e9, bk = k0, bc = 2.0 * k0;
    for (int i = 0; i < 2; i++) {                                            // this fork's branches, and the nearer neighbour's
        float k = k0 + float(i) * side;
        if (k < 0.0 || k > n - 0.5) continue;
        float pu = forkU(g, k), relP = 0.0;                                  // the slope the path arrived with: a branch leaves its fork along it
        if (g > 0.5) relP = (pu - forkU(g - 1.0, floor(k * 0.5))) * (0.55 + (hash12(vec2(k, (g - 1.0) * 5.0 + SEED() + 31.0)) - 0.5) * 0.3 * 6.2832) / LNR;
        if (f < 0.45) {                                                      // this fork's rounded heel
            vec2 q = p - forkAt(g, k);
            float dn = length(q);
            if (dn < abs(best)) { best = dn; nrm = q / max(dn, 1e-4); aa = mix(lat, dep, 0.5 * abs(nrm.y)); bk = k; bc = 2.0 * k; }
        }
        for (int c = 0; c < 2; c++) {
            float kc = 2.0 * k + float(c), cu = forkU(g + 1.0, kc);
            float sw = (hash12(vec2(kc, g * 5.0 + SEED() + 31.0)) - 0.5) * 0.3;  // each branch wanders a little
            float up = mix(pu, cu, e) + (cu - pu) * sw * sin(6.2832 * f);
            float rel = (cu - pu) * (de + sw * 6.2832 * cos(6.2832 * f)) / LNR;   // the path's slope against the line of sight
            rel = mix(relP, rel, smoothstep(0.0, 0.3, f));
            float m = up + rel, inv = inversesqrt(1.0 + m * m);
            float d = (u - up) * z * inv;
            if (abs(d) < abs(best)) {
                best = d; nrm = vec2(1.0, -m) * inv; bk = k; bc = kc;
                float r = abs(rel) * inversesqrt(1.0 + rel * rel);
                aa = lat * (1.0 - 0.5 * r) + dep * r;
            }
            if (f > 0.55) {                                                    // the next fork's rounded heel
                vec2 q = p - forkAt(g + 1.0, kc);
                float dn = length(q);
                if (dn < abs(best)) { best = dn; nrm = q / max(dn, 1e-4); aa = mix(lat, dep, 0.5 * abs(nrm.y)); }
            }
        }
    }
    fk = min(length(p - forkAt(g, bk)), length(p - forkAt(g + 1.0, bc)));
    float gap = spanU() / n * z * mix(1.0, 0.5, e);                          // metres between neighbouring paths here
    fill = clamp(2.0 * hw / gap, 0.0, 1.0);
    return best;
}

// ---- air ----------------------------------------------------------------------------------------
// Mist lies low in the garden: how much of it is between the eye and a point `dist` away at height y.
float lowAir(float dist, float y) {
    float damp = 0.25 + 0.75 * smoothstep(9.0, -3.0, uSunElev);              // evenings and nights are damp
    float k = (0.0009 + 0.0022 * damp) * (1.0 + 14.0 * uFog + 2.5 * uRain + 3.5 * uSnow + uCloud) * exp(-max(y, 0.0) / (5.0 + 14.0 * uFog));
    return (1.0 - exp(-dist * k)) * (1.0 - 0.5 * uNight * (1.0 - uFog));
}
// it lies in patches: thicker here, thinner there, drifting very slowly
float patches(vec2 p) { return uTier < 0.5 ? 1.0 : 0.45 + 1.1 * fbm(p * 0.035 + vec2(uTime * 0.004, SEED() * 0.1), 3); }

// ---- cypresses ----------------------------------------------------------------------------------
// One cypress as coverage: q.x across and q.y up, in units of its height (0 at the foot, 1 at the
// tip); px is one pixel in the same units. y returns how near the edge we are (0 heart, 1 rim).
vec2 cypress(vec2 q, float id, float px) {
    float v = clamp((q.y - 0.05) / 0.95, 0.0, 1.0);
    float W = 0.042 + 0.02 * hash11(id + 1.0);
    float body = 1.92 * pow(v, 0.42) * pow(1.0 - v, 0.7 + 0.25 * hash11(id + 7.0));   // a flame: widest a third of the way up
    float x = q.x - (hash11(id + 2.0) - 0.5) * 0.06 * q.y * q.y;                       // a slight lean
    float side = x < 0.0 ? 3.3 : 0.0;
    float lump = vnoise(vec2(q.y * 7.0 + id * 3.0, side + id));                        // the column is lumpy,
    float tuft = vnoise(vec2(q.y * 34.0 - abs(x) * 60.0 + id, side + 5.0));            // tufted,
    float fuzz = vnoise(vec2(q.y * 150.0 - abs(x) * 260.0, x * 300.0 + id));           // and soft at the edge
    float w = W * body * (0.8 + 0.26 * lump + 0.12 * tuft) + W * 0.1 * fuzz * smoothstep(0.0, 0.1, body);
    w = max(w, 0.0035 * step(q.y, 0.07));                                              // the trunk shows at the foot
    float c = smoothstep(px, -px, abs(x) - w) * step(0.0, q.y) * step(q.y, 1.0);
    return vec2(c, clamp(abs(x) / max(w, 1e-4), 0.0, 1.0));
}
float cypressHeight(float g, float id) { return (g < 1.5 ? 7.0 : 6.0) + (g < 1.5 ? 6.0 : 7.0) * hash11(id + 6.0); }
float cypressPlace(float id) { return 0.72 + 0.22 * hash11(id + 4.0); }   // how far into its bed it stands
bool cypressGrows(float g, float id) { return g > 0.5 && (g < 1.5 || hash11(id + 9.0) > 0.2); }
float forkId(float g, float k) { return k * 3.17 + g * 71.3 + SEED(); }

// ---- everything that stands: cypresses, lanterns, the far end of the garden ---------------------
// Seen from an eye at height eyeY along rd (eyeY = -EYE gives the picture a wet path mirrors).
// Premultiplied colour and coverage.
vec4 standing(vec3 rd, float eyeY, float gTrees, float gLamps) {
    vec4 acc = vec4(0.0);
    float u = rd.x / rd.z, slope = rd.y / rd.z;
    vec3 fogC = fogColor(rd);
    float night = smoothstep(-1.0, -7.0, uSunElev);
    float sunSide = uKeyDir.x >= 0.0 ? 1.0 : -1.0;
    float pxAng = 2.0 * uFov / uResolution.y;
    // the far end: ranks of small cypresses and a clipped wall, where the last forks are lost
    if (slope * 900.0 + eyeY < 30.0 && slope * 1700.0 + eyeY > -1.0) for (int i = 0; i < 2; i++) {
        float D = i == 0 ? 1700.0 : 900.0, fi = float(i);
        float X = u * D + fi * 331.0, Y = slope * D + eyeY, px = D * pxAng;
        float cov = smoothstep(px, -px, Y - 3.0 - 2.5 * vnoise(vec2(X * 0.01, fi)));   // the wall
        float cell = floor(X / 11.0);
        for (int j = -1; j <= 1; j++) {
            float c = cell + float(j), id = c * 7.31 + fi * 51.0;
            if (hash11(id) < 0.45) continue;
            float H = 12.0 + 16.0 * hash11(id + 3.0) * hash11(id + 4.0);
            vec2 q = vec2(X - (c + 0.2 + 0.6 * hash11(id + 5.0)) * 11.0, Y) / H;
            if (abs(q.x) < 0.12 && q.y < 1.0) cov = max(cov, cypress(q, id, px / H).x);
        }
        cov *= step(0.0, Y);
        vec3 col = vec3(0.012, 0.02, 0.016) * (uAmbient * 1.2 + uKeyColor * 0.12);
        col = mix(col, fogC, max(haze(D, 0.0009) * (1.0 - 0.55 * uNight * (1.0 - uFog)), lowAir(D, Y)));
        acc = vec4(col, 1.0) * cov + acc * (1.0 - cov);
    }
    // the forks, far to near: a cypress in the bed, a lantern in the crotch before it
    float haloR = 0.4 + 2.0 * uFog + 0.5 * uRain;                              // metres a lantern's halo can reach
    for (int gi = 9; gi >= 0; gi--) {
        float g = float(gi), n = exp2(g);
        if (g > gLamps) continue;
        // how high the sight line stands where this generation begins and ends: most generations are skipped here
        float yA = slope * firstFork() * exp((g + 0.05) * LNR) + eyeY, yB = slope * firstFork() * exp((g + 1.35) * LNR) + eyeY;
        float yHi = max(yA, yB), yLo = min(yA, yB);
        bool trees = g > 0.5 && g <= gTrees && yHi > 0.0 && yLo < 13.2;
        bool lamps = night > 0.01 && yHi > -haloR && yLo < 0.6 + haloR;
        if (!trees && !lamps) continue;
        float xc = cellPos(u, g, 0.6), k0 = clamp(floor(xc), 0.0, n - 1.0), side = nearerSide(xc);
        for (int i = 1; i >= 0; i--) {
            float k = k0 + float(i) * side;
            if (k < 0.0 || k > n - 0.5) continue;
            float id = forkId(g, k);
            if (trees && cypressGrows(g, id)) {
                vec2 T = bedAt(g, k, cypressPlace(id));
                float H = cypressHeight(g, id);
                vec2 q = vec2(u * T.y - T.x, slope * T.y + eyeY) / H;
                if (abs(q.x) < 0.1 && q.y > 0.0 && q.y < 1.0) {
                    vec2 c = cypress(q, id, T.y * pxAng / H);
                    if (c.x > 0.002) {
                        float tex = 0.6 + 0.5 * vnoise(vec2(q.x * 260.0 + id, q.y * 70.0)) + 0.3 * vnoise(vec2(q.x * 60.0, q.y * 9.0 + id));
                        vec3 alb = vec3(0.013, 0.023, 0.016) * tex;
                        // the far side is lit (the light is before us): a thin bright edge, stronger toward the light
                        float rim = pow(c.y, 4.0) * (0.3 + 0.7 * smoothstep(-0.5, 1.0, q.x * sunSide / 0.05));
                        vec3 col = alb * (uAmbient * (0.8 + 0.9 * q.y) + uKeyColor * (0.1 + 1.6 * rim));
                        col = mix(col, vec3(0.5, 0.55, 0.62) * (uAmbient + uKeyColor * 0.3), uSnowCover * 0.5 * smoothstep(0.5, 0.9, tex * 0.55 + 0.25 * c.y));
                        col = mix(col, fogC, max(haze(T.y, 0.0009) * (1.0 - 0.55 * uNight * (1.0 - uFog)), min(lowAir(T.y, q.y * H) * patches(T), 1.0)));
                        acc = vec4(col, 1.0) * c.x + acc * (1.0 - c.x);
                    }
                }
            }
            // the lantern: a small paper light near the ground; fog gives it a halo
            if (lamps) {
                vec2 Lp = bedAt(g, k, LAMP);
                float size = exp(-0.14 * g), h = 0.42 * size;
                vec2 d = vec2(u * Lp.y - Lp.x, slope * Lp.y + eyeY - h);
                float px = Lp.y * pxAng, r = 0.062 * size, rr = max(r, 0.7 * px);
                float dist = length(d * vec2(1.0, 0.72)), round = dot(d, d);
                float thru = exp(-Lp.y * 0.0011 * (1.0 + 14.0 * uFog + 2.5 * uRain + 3.5 * uSnow));
                float core = smoothstep(rr, rr * 0.35, dist) * (r * r) / (rr * rr) * thru;
                float hr = r * (2.2 + 9.0 * uFog + 2.0 * uRain);
                float halo = (0.1 + 0.5 * uFog) * exp(-round / (hr * hr)) * min(1.0, (hr * hr) / (px * px)) * mix(thru, 1.0, 0.12);
                vec3 glow = W_GOLD * night * (2.8 * core + halo) + vec3(1.0, 0.85, 0.6) * night * core * 0.45;
                float a = clamp(luma(glow) * 1.4, 0.0, 1.0);
                acc = vec4(acc.rgb * (1.0 - a * 0.6) + glow, max(acc.a, a));
            }
        }
    }
    return acc;
}

// ---- light on the ground ------------------------------------------------------------------------
// The lanterns near a point of the ground: the light of their pools.
float pools(vec3 P, float s, float u, float gLamps) {
    float sum = 0.0;
    float g0 = clamp(floor(s - LAMP + 0.5), 0.0, gLamps);
    for (int j = -1; j <= 0; j++) {
        float g = g0 + float(j);
        if (g < 0.0) continue;
        float n = exp2(g), xc = cellPos(u, g, LAMP), k0 = clamp(floor(xc), 0.0, n - 1.0), side = nearerSide(xc);
        for (int i = 0; i < 2; i++) {
            float k = k0 + float(i) * side;
            if (k < 0.0 || k > n - 0.5) continue;
            vec2 Lp = bedAt(g, k, LAMP);
            float size = exp(-0.14 * g), h = 0.42 * size;
            vec2 d = P.xz - Lp;
            float r2 = dot(d, d) + h * h;
            sum += size * size * (0.9 * size * h / (r2 * sqrt(r2)) + 0.05 / (r2 + 0.3)) * exp(-sqrt(r2) / (9.0 * size)) * 2.2;   // a small lamp close to the ground
        }
    }
    return sum;
}
// The shadows the cypresses throw, along the key light. 1 lit .. 0 shadowed.
// The light is always before us (the host keeps the sun and the Moon in the picture), so the ray
// from a point of ground to the light crosses each generation of cypresses once: we find which
// fork it passes there and test that cypress and its nearer neighbour, not all sixty-two.
float cypressShade(vec3 P, vec2 dir, float tanE, float g, float k) {
    float id = forkId(g, k);
    if (!cypressGrows(g, id)) return 1.0;
    vec2 T = bedAt(g, k, cypressPlace(id));
    float H = cypressHeight(g, id);
    vec2 rel = T - P.xz;
    float along = dot(rel, dir);                                          // metres toward the light until we pass the trunk
    float y = along * tanE / H;                                           // how high up the tree the ray passes
    if (along <= 0.0 || y >= 1.0) return 1.0;
    float miss = abs(rel.x * dir.y - rel.y * dir.x);
    float v = clamp((y - 0.05) / 0.95, 0.0, 1.0);
    float w = H * (0.042 + 0.02 * hash11(id + 1.0)) * 1.92 * pow(v, 0.42) * pow(1.0 - v, 0.8) + 0.04;
    float soft = 0.04 + along * 0.018;                                    // the penumbra opens with distance
    return 1.0 - 0.85 * smoothstep(w + soft, w - soft, miss) * smoothstep(1.0, 0.85, y);
}
float treeShadow(vec3 P, float gTrees) {
    vec3 L = uKeyDir;
    float hl = max(length(L.xz), 1e-3), lit = 1.0;
    vec2 dir = L.xz / hl;
    if (dir.y < 0.25 || L.y <= 0.0) return 1.0;
    float tanE = L.y / hl;
    for (int gi = 1; gi <= 5; gi++) {
        float g = float(gi), n = exp2(g);
        if (g > gTrees) break;
        float zg = firstFork() * exp((g + 0.83) * LNR);
        if (zg * 1.3 < P.z || (zg * 0.75 - P.z) * tanE / dir.y > 13.2) continue;   // behind the point, or too far for any shadow to reach
        vec2 Q = P.xz + dir * ((zg - P.z) / dir.y);
        float k = cellOf(Q.x / max(Q.y, 1.0), g, 0.83);
        vec2 T = bedAt(g, k, cypressPlace(forkId(g, k)));                 // refine: by the distance of the cypress found there
        Q = P.xz + dir * ((T.y - P.z) / dir.y);
        float xc = cellPos(Q.x / max(Q.y, 1.0), g, 0.83), k0 = clamp(floor(xc), 0.0, n - 1.0), side = nearerSide(xc);
        lit *= cypressShade(P, dir, tanE, g, k0);
        float k1 = k0 + side;
        if (k1 >= 0.0 && k1 < n - 0.5) lit *= cypressShade(P, dir, tanE, g, k1);
    }
    return lit;
}

vec4 world(vec2 uv) {
    frame();
    vec3 rd = camRay(uv);
    float gmax = uTier > 1.5 ? 9.0 : uTier > 0.5 ? 8.0 : 7.0;
    float gTrees = uTier > 0.5 ? 5.0 : 4.0;
    vec4 st = standing(rd, EYE, gTrees, gmax);
    if (rd.y >= 0.0) return finish(st.a > 0.0 ? st.rgb / st.a : vec3(0.0), st.a, uv);

    float t = EYE / -rd.y;
    vec3 P = vec3(0.0, EYE, 0.0) + rd * t;
    float u = P.x / P.z, s = logDepth(P.z, u);
    float hw, aa, fill, fk; vec2 nrm;
    float c = paths(P.xz, gmax, hw, aa, fill, nrm, fk);
    float d = abs(c), edge = d - hw, scale = hw / HW0;
    float sharp = clamp(-edge / (2.0 * aa) + 0.5, 0.0, 1.0);
    float far = smoothstep(0.35, 1.2, aa / hw) * step(0.0, s);
    float cov = mix(sharp, fill, far) * (1.0 - smoothstep(gmax + 0.6, gmax + 1.0, s));
    float near = 1.0 - far;

    // ---- what the ground is made of
    // gravel with a pale stone kerb
    float fine = smoothstep(0.05, 0.006, aa), finer = smoothstep(0.012, 0.003, aa);
    vec3 gravel = vec3(0.4, 0.385, 0.35) * (0.86 + 0.16 * fine * vnoise(P.xz * 34.0) + 0.16 * finer * vnoise(P.xz * 150.0) + 0.12 * vnoise(P.xz * 1.3));
    gravel *= 1.0 + 0.02 * fine * sin(c * 44.0);                               // the rake's lines
    gravel = mix(gravel, vec3(0.47, 0.46, 0.43), smoothstep(-0.14 * scale - aa, -0.14 * scale + aa, edge) * near);
    // lawn, mown in bands that follow the paths
    float BW = 0.3 * scale, BH = 0.22 * scale, SW = 0.62 * scale;
    float band = (edge - BW) / SW;
    float tri = abs(fract(band * 0.5) - 0.5) * 4.0 - 1.0;
    float stripe = clamp(tri / max(4.0 * aa / SW, 0.04), -1.0, 1.0) * smoothstep(1.0, 0.3, aa / SW);
    float blades = fine * vnoise(P.xz * vec2(46.0, 17.0)) + finer * vnoise(P.xz * vec2(190.0, 60.0));
    vec3 lawn = vec3(0.034, 0.044, 0.029) * (0.8 + 0.3 * vnoise(P.xz * vec2(0.9, 0.6)) + 0.26 * blades) * (1.0 + 0.04 * stripe);
    gravel *= 1.0 - 0.5 * uWet * (1.0 - 0.5 * uSnowCover); lawn *= 1.0 - 0.25 * uWet;   // wet gravel is dark
    // snow lies on the lawn, and creeps in from the paths' edges
    vec3 snow = vec3(0.6, 0.64, 0.7);
    float snowLawn = uSnowCover * smoothstep(0.15, 0.55, vnoise(P.xz * 0.6) * 0.5 + uSnowCover * 0.6);
    float snowPath = uSnowCover * mix(0.22, 0.92, smoothstep(0.4, 1.0, d / hw + 0.25 * (vnoise(P.xz * 1.7) - 0.5)));   // trodden thin along the middle, drifted in at the edges

    // ---- how it is lit
    vec3 L = uKeyDir;
    float keyGround = 0.28 + 0.72 * max(L.y, 0.0);                                // low light still grazes the gravel
    float tsh = treeShadow(P, uTier > 0.5 ? gTrees : 3.0);
    vec3 amb = skyLight(vec3(0.0, 1.0, 0.0));
    float keyLawn = 0.85 + 0.15 * max(L.y, 0.0);                                // grass stands up into low light, and lets it through
    vec3 key = uKeyColor * tsh;
    float night = smoothstep(-1.0, -7.0, uSunElev);
    vec3 pool = W_GOLD * pools(P, s, u, gmax) * night * 0.9;

    // ---- the box border: a clipped hedge, ankle-high, along every path. Its edge is straight
    // enough hereabouts that the sight line's meeting with it has a closed form: no marching.
    vec2 N = nrm * (c < 0.0 ? -1.0 : 1.0), v = normalize(P.xz);
    float a = dot(v, N), kUp = EYE / length(P.xz);                                // height the sight line gains per metre back toward the eye
    float open = near * smoothstep(1.5, 3.6, fk / hw);                            // toward every fork the hedge is clipped down to nothing: there its edge is no straight line
    float bh = BH * open, bw = BW * (0.35 + 0.65 * open), there = smoothstep(0.0, 0.08, open);
    float e1 = edge - a * bh / kUp;                                               // where the sight line is when it stands at the hedge's height
    float top = smoothstep(-aa, aa, e1) * smoothstep(aa, -aa, e1 - bw) * there;
    float seen = smoothstep(0.02, 0.14, abs(a)) * there;                          // a face seen edge-on is no face
    float faceIn = a > 0.0 ? smoothstep(-aa, aa, edge) * smoothstep(aa, -aa, e1) * seen : 0.0;             // the face toward the path
    float faceOut = a < 0.0 ? smoothstep(aa, -aa, edge - bw) * smoothstep(-aa, aa, e1 - bw) * seen : 0.0;  // the face toward the lawn
    float yFace = clamp(kUp * (a > 0.0 ? edge : edge - bw) / (abs(a) + 1e-4) / max(bh, 1e-3), 0.0, 1.0);   // how high on the face
    // it shades a strip of gravel on the light's side of each path, of lawn on the other
    float lx = dot(normalize(L.xz + 1e-5), nrm), reach = min(bh * length(L.xz) / max(L.y, 0.03), 0.85 * hw) * abs(lx);
    float cs = c * sign(lx);
    float bsh = 1.0 - 0.75 * there * (smoothstep(hw - reach - aa, hw - reach + aa, cs) * step(cs, hw) + smoothstep(-(hw + bw) - reach - aa, -(hw + bw) - reach + aa, cs) * step(cs, -(hw + bw)));

    vec3 warm = mix(vec3(1.5, 1.25, 0.6), vec3(1.0), max(snowLawn, smoothstep(0.0, 0.5, L.y)));
    vec3 colPath = mix(gravel, snow, snowPath) * (amb + key * keyGround * bsh + pool);
    vec3 colLawn = mix(lawn, snow, snowLawn) * (amb + key * mix(keyLawn, keyGround, snowLawn) * bsh * warm) + mix(lawn, vec3(luma(lawn)), 0.7) * pool * 0.8;
    vec3 col = mix(colLawn, colPath, cov);
    vec3 box = vec3(0.022, 0.04, 0.021) * (0.75 + 0.5 * fine * vnoise(P.xz * 60.0) + 0.4 * finer * vnoise(P.xz * 210.0)) * (1.0 - 0.25 * uWet);
    vec3 nF = vec3(N.x, 0.0, N.y) * (a > 0.0 ? -1.0 : 1.0);
    vec3 colTop = mix(box, snow, uSnowCover * 0.9) * (amb + key * (0.55 + 0.45 * max(L.y, 0.0)) * warm + pool * 0.5);
    vec3 colFace = mix(box, snow, 0.6 * uSnowCover * (0.3 + 0.7 * yFace)) * (0.4 + 0.6 * yFace) * (amb * 0.75 + key * max(dot(nF, L), 0.0) + pool * 0.7);
    col = mix(col, colFace, max(faceIn, faceOut));
    col = mix(col, colTop, top);

    // rain: the gravel holds water, and the water holds the sky, the cypresses and the lanterns
    if (uWet > 0.01) {
        vec2 rip = 0.01 * vec2(gnoise(P.xz * 3.0 + uTime * 0.2), gnoise(P.zx * 3.0 - uTime * 0.17)) * uRain;
        vec3 nw = normalize(vec3(rip.x, 1.0, rip.y));
        vec3 R = reflect(rd, nw); R.y = abs(R.y) + 1e-3; R = normalize(R);
        vec3 refl = skyDir(R);
        // puddles near to; far off, where a puddle would be one pixel deep and a stripe across the path, an even sheen
        float puddle = mix(smoothstep(0.3, 0.7, vnoise(P.xz * 0.5 + 7.0)), 0.6, smoothstep(9.0, 26.0, t));
        float F = fresnel(dot(-rd, nw), 0.03) * uWet * (0.4 + 0.6 * puddle) * cov * (1.0 - 0.85 * uSnowCover);
        if (uTier > 0.5 && F > 0.02) { vec4 m = standing(R, -EYE, gTrees, gmax); refl = refl * (1.0 - m.a) + m.rgb; }
        col = mix(col, refl, F);
    }
    col = mix(col, fogColor(rd), max(haze(t, 0.0009), min(lowAir(t, 0.0) * patches(P.xz), 1.0)));
    col = col * (1.0 - st.a) + st.rgb;
    return finish(col, 1.0, uv);
}
