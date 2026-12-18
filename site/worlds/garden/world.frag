// Molecule garden. One great lattice of smoked glass stands on a short stem in black water and is
// mirrored whole; two smaller ones stand further off, and behind them a low meadow of seed-heads
// thins into the haze. Each lattice is a true three-dimensional cage of rods: a geodesic sphere, a
// honeycomb cage, cut open into a chalice, one nested in another.
// None is looped over strut by strut. The point of the sphere under a pixel is folded by the
// icosahedron's mirrors into one small triangle, where the whole lattice is a line pattern on a flat
// face; so a dome of a thousand struts costs the same as one. The near and the far side of each shell
// are drawn separately, the far side dimmer, seen through the near one.
// Nothing glows by day. After dark the great one holds a gold seed that lights its cage from inside.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float EYE = 0.15;                                    // metres above the water: the eye is almost on it, so the water is all mirror

// coverage of a stroke of half-width r by a pixel of half-width e at distance d: exact for a box
// filter, so a rod thinner than a pixel fades instead of breaking up
float stroke(float d, float r, float e) { return clamp((min(d + e, r) - max(d - e, -r)) / (2.0 * e), 0.0, 1.0); }
vec4 over(vec4 front, vec4 back) { return front + back * (1.0 - front.a); }

// ---- lattices ---------------------------------------------------------------------------------
// The icosahedron's mirrors (after knighty's folding): the planes x = 0, y = 0 and ICO_N. Folding a
// point across them until it stops moving lands it in one of 120 identical triangles, whose corners
// are a 2-fold axis E, a 5-fold axis V and a 3-fold axis F (the middle of a face).
const vec3 ICO_N = vec3(-0.5, -0.809017, 0.309017);
const vec3 ICO_E = vec3(0.0, 0.0, 1.0), ICO_V = vec3(0.525731, 0.0, 0.850651), ICO_F = vec3(0.0, 0.356822, 0.934172);
const vec3 C60_P = vec3(0.201774, 0.0, 0.979432), C60_Q = vec3(0.302661, 0.163238, 0.917081);
const float FACE_IN = 0.381966, FACE_OUT = 0.763932, FACE_EDGE = 1.323169;   // the flat face: inradius, circumradius, edge
vec3 icoFold(vec3 p) {
    for (int i = 0; i < 5; i++) { p.xy = abs(p.xy); p -= 2.0 * min(0.0, dot(p, ICO_N)) * ICO_N; }
    return p;
}
float seg3(vec3 p, vec3 a, vec3 b) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// For a point on the unit sphere: x the distance to the nearest strut, y to the nearest node.
// kind 0: a geodesic sphere, each face of the icosahedron divided nu times into triangles.
// kind 1: a honeycomb cage (hexagons, and a pentagon at each of the twelve poles), frequency nu.
// kind 2: the icosahedron's fifteen great circles.  kind 3: the cage of twenty hexagons and twelve pentagons.
vec2 lattice(vec3 p, float kind, float nu) {
    p = icoFold(p);
    if (kind > 2.5) return vec2(min(seg3(p, C60_P, ICO_E), seg3(p, C60_P, C60_Q)), length(p - C60_P));
    if (kind > 1.5) return vec2(min(min(p.x, p.y), dot(p, ICO_N)), min(length(p - ICO_V), min(length(p - ICO_E), length(p - ICO_F))));
    float k = dot(p, ICO_F);
    vec3 g3 = p / k;                                                        // onto the flat face
    vec2 x = vec2(dot(g3, vec3(0.0, -0.934172, 0.356822)), g3.x);           // face coordinates, first axis toward the edge's middle
    float back = k * (0.5 + 0.5 * k);                                       // flat distance back to the sphere, near enough
    if (kind < 0.5) {
        float step_ = 3.0 * FACE_IN / nu;
        vec3 s = (FACE_IN - vec3(x.x, dot(x, vec2(-0.5, 0.866025)), dot(x, vec2(-0.5, -0.866025)))) / step_;
        vec3 d = abs(s - floor(s + 0.5)) * step_;
        float lo = min(d.x, min(d.y, d.z)), hi = max(d.x, max(d.y, d.z));
        return vec2(lo, d.x + d.y + d.z - lo - hi) * back;                  // at a node all three lines meet
    }
    float L = FACE_EDGE / nu;
    vec2 g = vec2(x.y, x.x + FACE_OUT) / L;
    const vec2 r = vec2(1.0, 1.7320508);
    vec2 a = mod(g, r) - 0.5 * r, b = mod(g - 0.5 * r, r) - 0.5 * r;
    vec2 c = abs(dot(a, a) < dot(b, b) ? a : b);
    float edge = 0.5 - max(dot(c, vec2(0.5, 0.8660254)), c.x);
    float node = min(length(c - vec2(0.5, 0.288675)), length(c - vec2(0.0, 0.57735)));
    return vec2(edge, node) * L * back;
}

// ---- glass ------------------------------------------------------------------------------------
vec3 deepTone() { return vec3(0.004, 0.006, 0.009) * (uAmbient * 2.0 + uKeyColor * 0.1); }
vec3 mirrorOf(vec3 r) { return skyColor(vec3(r.x, abs(r.y) + 0.001, r.z)) * (r.y > 0.0 ? 1.0 : 0.6); }
// A rod of smoked glass against `behind`. It lets almost nothing through except down its clear
// middle (core 0..1), so against a bright sky it is a silhouette; its skin mirrors a little sky,
// and the side of the lattice that faces the key light carries a thin bright edge.
// face: the skin toward the eye; out_: the lattice's outward normal there (both x right, y up, z away).
vec3 glass(vec3 face, vec3 out_, vec3 rd, vec3 behind, float core, float frost) {
    float fr = fresnel(dot(-rd, face), 0.0);
    vec3 col = behind * (0.035 + 0.5 * core) + mirrorOf(reflect(rd, face)) * (0.02 + 0.14 * fr) * (1.0 - core);
    float ck = max(dot(rd, uKeyDir), 0.0), lit = max(dot(out_, uKeyDir) * 0.5 + 0.5, 0.0);
    col += uKeyColor * (1.0 + 0.8 * uNight) * (0.2 * lit * lit * lit + 1.6 * specular(face, -rd, uKeyDir, 0.28) + 0.2 * pow(ck, 10.0)) * (1.0 - 0.6 * core);
    col += uAmbient * 0.045 * (0.4 + 0.6 * smoothstep(-0.5, 0.9, out_.y));
    vec3 snow = uSkyHorizon * 1.15 + uAmbient * 0.4 + uKeyColor * 0.4 * wrapDiffuse(out_, uKeyDir, 0.4);
    return mix(col, snow, frost);
}

// distance to a quadratic Bezier (after Inigo Quilez); y is the parameter of the nearest point
vec2 bezier(vec2 pos, vec2 A, vec2 B, vec2 C) {
    vec2 a = B - A, b = A - 2.0 * B + C, c = a * 2.0, d = A - pos;
    float kk = 1.0 / max(dot(b, b), 1e-8), kx = kk * dot(a, b), ky = kk * (2.0 * dot(a, a) + dot(d, b)) / 3.0, kz = kk * dot(d, a);
    float p = ky - kx * kx, q = kx * (2.0 * kx * kx - 3.0 * ky) + kz, h = q * q + 4.0 * p * p * p;
    float t;
    if (h >= 0.0) {
        h = sqrt(h);
        vec2 x = (vec2(h, -h) - q) / 2.0, v = sign(x) * pow(abs(x), vec2(1.0 / 3.0));
        t = clamp(v.x + v.y - kx, 0.0, 1.0);
    } else {
        float z = sqrt(-p), v = acos(clamp(q / (p * z * 2.0), -1.0, 1.0)) / 3.0, m = cos(v), n = sin(v) * 1.732050808;
        vec2 tt = clamp(vec2(m + m, -n - m) * z - kx, 0.0, 1.0);
        vec2 e0 = d + (c + b * tt.x) * tt.x, e1 = d + (c + b * tt.y) * tt.y;
        t = dot(e0, e0) < dot(e1, e1) ? tt.x : tt.y;
    }
    vec2 e = d + (c + b * t) * t;
    return vec2(length(e), t);
}

// ---- one lattice on its stem ---------------------------------------------------------------------
// p: the point on the plant's plane (metres; x across, y above the water). The stem rises from
// (x0, 0) to height H, leaning by `lean`; the lattice of radius R sits on its tip.
// rho: a strut's half-width in radii. form: x lattice kind, y frequency, z where the sphere is cut
// (2: whole; else a cup below that latitude, measured from the stem), w the inner shell's radius.
// gold: 0..1, the seed inside after dark. px: one pixel in metres; soft: extra blur in pixels.
vec4 plant(vec2 p, float x0, float H, float lean, float R, float rho, vec4 form, float id, float gold, float px, float soft, vec3 rd, vec2 uv, vec3 water) {
    float e = px * (0.5 + soft);
    if (abs(p.x - x0) > 1.25 * R + abs(lean) * H + 0.1 || p.y > H + 2.2 * R) return vec4(0.0);
    float sway = (0.002 + 0.03 * length(uWind)) * (H + R) * sin(uTime * 0.4 + id * 1.7);      // the head moves, the foot does not
    vec2 A = vec2(x0, -0.02), C = vec2(x0 + lean * H + sway, H);
    vec2 B = vec2(x0 + 0.15 * lean * H + 0.4 * sway, 0.55 * H);
    vec2 tang = normalize(C - B);
    // the lattice's frame: its pole on the stem, leaning a little toward the eye, turning about the stem
    float nod = 0.22 + 0.25 * hash11(id + 5.0);
    vec3 Y = normalize(vec3(tang * cos(nod), sin(nod)));
    vec3 X0 = normalize(cross(Y, vec3(0.0, 0.0, 1.0))), Z0 = cross(X0, Y);
    float spin = uTime * 0.035 * (0.6 + 0.8 * hash11(id + 3.0)) + 6.283 * hash11(id + 4.0);
    mat3 M = mat3(X0 * cos(spin) + Z0 * sin(spin), Y, Z0 * cos(spin) - X0 * sin(spin));       // local -> view (z toward the eye)
    vec2 c = C + R * Y.xy;
    vec3 behind = vec3(-1.0);
    vec4 acc = vec4(0.0);
    float frost = uSnowCover * 0.4;

    vec2 q = (p - c) / R;
    if (dot(q, q) < 1.2) {
        mat3 toL = transpose(M);
        vec3 o = toL * vec3(q, 0.0), dr = toL * vec3(0.0, 0.0, -1.0);
        float qb = dot(o, dr), eu = e / R;
        const mat3 POLE = mat3(0.0, 1.0, 0.0, 0.525731, 0.0, 0.850651, 0.850651, 0.0, -0.525731);   // a 5-fold axis on the stem
        for (int s = 0; s < 4; s++) {                                       // far outer, far inner, near inner, near outer
            bool inner = s == 1 || s == 2, far = s < 2;
            float rad = inner ? form.w : 1.0;
            if (rad < 0.01) continue;
            float disc = qb * qb - (dot(o, o) - rad * rad), rr = rho / rad * (inner ? 0.75 : 1.0);
            float over_ = length(q) / rad - 1.0;                            // how far outside this shell's outline
            if (disc <= 0.0 && (far || over_ > 0.4 * rr + eu / rad)) continue;
            // outside the outline a strut still shows half its thickness: take the lattice at the limb
            vec3 ps = disc > 0.0 ? (o + dr * (-qb + (far ? 1.0 : -1.0) * sqrt(disc))) / rad : toL * vec3(normalize(q), 0.0);
            over_ = disc > 0.0 ? 0.0 : over_;
            float cut = inner ? 2.0 : form.z;
            if (ps.y > cut + 0.004) continue;
            vec3 nv = M * ps;
            float nz = max(abs(nv.z), 0.3);                                 // toward the limb struts crowd: denser, never dashed
            vec2 d = lattice(POLE * ps, inner ? 0.0 : form.x, inner ? 2.0 : form.y);
            float rim = cut < 1.5 ? abs(ps.y - cut) / sqrt(max(1.0 - cut * cut, 0.05)) : 9.0;
            float ef = eu / rad / nz;
            float sd = length(vec2(min(d.x, rim * 0.6), 2.5 * over_)), bead = over_ > 0.0 ? 0.0 : stroke(d.y, rr * (1.3 + 0.5 * uWet), ef);
            float deep = far ? smoothstep(0.0, 0.6, abs(nv.z)) : 0.0;             // 0 at the outline, where far and near struts meet
            float cov = min(max(stroke(sd, rr, ef), bead) / sqrt(nz), 1.0) * (1.0 - 0.3 * deep);
            if (cov > 0.003) {
                if (behind.x < 0.0) behind = uv.y < uHorizon ? water : skyAt(uv);
                vec3 out_ = vec3(nv.xy, -nv.z), face = far ? -out_ : out_;
                float core = (1.0 - smoothstep(0.1, 0.5, sd / rr)) * clamp(rr / ef * 0.6 - 0.7, 0.0, 1.0) * (1.0 - bead);
                vec3 col = glass(face, out_, rd, behind, core * 0.8, frost * smoothstep(0.35, 0.9, nv.y));
                col += uKeyColor * bead * specular(face, -rd, uKeyDir, 0.12) * (4.0 + 6.0 * uWet);
                col = mix(col, behind, 0.22 * deep);                        // the air inside
                // the seed lights the cage from within: the far half shows its lit inner faces, the near half only its edges
                col += W_GOLD * gold * mix(0.03 * (1.0 - core), 0.24, far ? deep : 0.0) / (0.3 + rad * rad) * (0.75 + 0.5 * bead);
                acc = over(vec4(col, 1.0) * cov, acc);
            }
        }
        if (gold > 0.0) {
            float g = length(q);
            acc = over(acc, vec4(W_GOLD * 1.25, 1.0) * stroke(g, 0.022, eu) * gold);
            float halo = exp(-g * g * 260.0) * 0.35 * gold;
            acc.rgb += W_GOLD * halo;
            acc.a = clamp(acc.a + halo * 0.6, 0.0, 1.0);
        }
    }

    // the stem: drawn glass, a little thicker at the foot, a small collar under the lattice
    if (p.y < H + 0.05 && abs(p.x - x0 - 0.5 * lean * H) < 0.5 * abs(lean) * H + 0.08 * H + 0.05 + 2.0 * e) {
        vec2 bz = bezier(p, A, B, C);
        float rr = rho * R * mix(1.5, 0.9, bz.y) * (1.0 + 0.8 * exp(-pow((1.0 - bz.y) * H / (5.0 * rho * R), 2.0)));
        float cov = stroke(bz.x, rr, e);
        if (cov > 0.003) {
            if (behind.x < 0.0) behind = uv.y < uHorizon ? water : skyAt(uv);
            vec2 tg = normalize(mix(B - A, C - B, bz.y));
            vec2 pos = mix(mix(A, B, bz.y), mix(B, C, bz.y), bz.y);
            float sx = clamp(dot(p - pos, vec2(tg.y, -tg.x)) / rr, -1.0, 1.0);
            vec3 n = normalize(vec3(vec2(tg.y, -tg.x) * sx, -sqrt(max(1.0 - sx * sx, 0.0)) - 0.05));
            float core = (1.0 - smoothstep(0.1, 0.5, abs(sx + 0.12))) * clamp(rr / e * 0.6 - 0.7, 0.0, 1.0);
            vec3 col = glass(n, n, rd, behind, core * 0.8, frost * 0.3);
            col += W_GOLD * gold * 0.05 * exp(-(H - p.y) / R * 3.0);
            acc = over(acc, vec4(col, 1.0) * cov);
        }
    }
    return acc;
}

// ---- the three that are named -------------------------------------------------------------------
// k: 0 the great one, 1 and 2 its companions, each on its own plane. u: the frame's height in
// metres at that plane; everything is placed in fractions of the frame so the picture is composed.
vec4 named(int k, vec2 p, float u, float px, vec3 rd, vec2 uv, vec3 water) {
    float day = floor(uSeed * 977.0), half_ = 0.5 * u * uAspect;
    float tall = 1.0 - smoothstep(0.6, 1.3, uAspect);                        // 1 in a tall frame
    vec3 h = hash31(day + 17.0 * float(k) + 1.0);
    bool comb = hash11(day + 3.0) < 0.55;                                    // the great one: honeycomb or geodesic; its companion takes the other
    float sx, stem, R, lean, rho, soft;
    vec4 form;
    if (k == 0) {
        sx = mix(0.40, 0.05, tall) + (h.x - 0.5) * 0.04; stem = mix(0.04, 0.06, tall); R = mix(0.165, 0.11, tall); lean = 0.0;
        rho = 0.0125; soft = 0.0; form = vec4(comb ? 1.0 : 0.0, comb ? 4.0 : 3.0, 2.0, 0.36);
    } else if (k == 1) {
        sx = mix(-0.26, -0.74, tall) + (h.x - 0.5) * 0.06; stem = mix(0.12, 0.05, tall) + 0.03 * h.y; R = mix(0.072, 0.04, tall); lean = 0.1 * (h.z - 0.3);
        rho = 0.021; soft = 0.35; form = vec4(comb ? 0.0 : 1.0, 2.0, 0.4 + 0.2 * h.z, 0.0);
    } else {
        sx = mix(-0.64, 0.72, tall) + (h.x - 0.5) * 0.06; stem = 0.06 + 0.03 * h.y; R = mix(0.03, 0.02, tall) + 0.008 * h.z; lean = 0.12 * (h.z - 0.5);
        rho = 0.034; soft = 0.9; form = vec4(3.0, 1.0, 2.0, 0.0);
    }
    float gold = k == 0 ? smoothstep(0.2, 0.75, uNight) : 0.0;
    return plant(p, sx * half_, stem * u, lean, R * u, rho, form, day + 17.0 * float(k), gold, px, soft, rd, uv, water);
}

// ---- the meadow -----------------------------------------------------------------------------------
// Many small seed-heads on hair stems, in drifts with gaps between: texture, not objects. Each head
// is drawn as what a small lattice becomes at this size, a dim shell denser toward its edge.
vec4 meadow(int m, vec2 p, float px, float soft, vec3 rd, vec2 uv, vec3 water) {
    if (p.y > 1.3 || p.y < -0.03) return vec4(0.0);
    float fm = float(m), day = floor(uSeed * 977.0), e = px * (0.5 + soft);
    const float cw = 0.22;
    float cell = floor(p.x / cw);
    vec4 acc = vec4(0.0);
    vec3 behind = vec3(-1.0);
    for (int k = -1; k <= 1; k++) {
        float cc = cell + float(k), id = cc * 13.7 + fm * 71.0 + day * 0.37;
        float drift = vnoise(vec2(cc * cw * 0.33 + fm * 9.0, uSeed * 31.0 + fm));
        // after dark a very few heads hold a seed of their own: one in each stretch of the nearest drift
        float lamp = m == 0 && mod(cc, 30.0) == floor(hash11(floor(cc / 30.0) + day) * 30.0) ? smoothstep(0.2, 0.75, uNight) : 0.0;
        if (lamp == 0.0 && hash11(id + 9.0) > smoothstep(0.46, 0.6, drift)) continue;
        vec3 h = hash31(id);
        float hgt = mix(0.07 + 0.75 * h.x * h.x * smoothstep(0.44, 0.72, drift + 0.2 * h.z), 0.62, lamp), r = mix(hash11(id + 6.0) < 0.45 ? 0.004 : 0.012 + 0.045 * h.y * h.y * h.y, 0.05, lamp);   // nearly half are bare blades
        float x0 = (cc + 0.5 + (h.z - 0.5) * 0.9) * cw, lean = (hash11(id + 2.0) - 0.5) * 0.5 * hgt + 0.02 * length(uWind) * hgt * sin(uTime * 0.5 + id);
        vec2 c = vec2(x0 + lean, hgt);
        vec2 pa = p - vec2(x0, 0.0), ba = c - vec2(x0, 0.0);
        float ds = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
        vec2 q = (p - c) / r;
        float g2 = dot(q, q);
        float nz = sqrt(max(1.0 - g2, 0.0));
        float cov = max(stroke(ds, 0.003, e), (0.42 + 0.5 * (1.0 - nz)) * clamp((r - sqrt(g2) * r) / (2.0 * e) + 0.5, 0.0, 1.0));
        if (cov > 0.004) {
            if (behind.x < 0.0) behind = uv.y < uHorizon ? water : skyAt(uv);
            vec3 n = normalize(vec3(q, -0.6));
            vec3 col = glass(n, n, rd, behind, 0.0, uSnowCover * 0.5 * smoothstep(0.0, 0.6, q.y));
            col += W_GOLD * lamp * (0.25 * exp(-g2 * 2.0) + 0.9 * exp(-g2 * 40.0));
            acc = over(acc, vec4(col, 1.0) * min(cov, 1.0));
        }
    }
    return acc;
}

// ---- water ------------------------------------------------------------------------------------
vec2 ripples(vec2 p, float foot, float t) {
    p *= 3.0;                                                              // the eye is low: the water's detail is small
    vec2 s = vec2(0.0), p0 = p;
    float amp = (0.002 + 0.02 * length(uWind) + 0.008 * uRain) / (1.0 + t * 0.02), f = 0.5;
    int n = octaves(4);
    for (int i = 0; i < 4; i++) {
        if (i >= n) break;
        float keep = smoothstep(2.5, 0.6, foot * f);
        vec2 q = p * f + uWind * uTime * 0.15 * sqrt(f) + uTime * 0.02;
        s += amp * keep * vec2(gnoise(q + vec2(0.0, 7.3)), gnoise(q.yx * vec2(1.0, 0.72) + vec2(13.1, 0.0)));
        p = mat2(0.8, 0.6, -0.6, 0.8) * p; f *= 2.3; amp *= 0.66;
    }
    if (uRain > 0.01 && t < 40.0 && uTier > 0.5) {
        vec2 g = p0 / 0.45, id = floor(g);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y)), h = hash22(c);
            if (hash12(c + 3.0) > uRain * 0.6) continue;
            float age = fract(uTime * (0.35 + 0.3 * h.x) + h.y * 7.0);
            vec2 d = g - c - 0.2 - 0.6 * hash22(c + 11.0);
            float ring = length(d) - age * 1.1;
            s += normalize(d + 1e-5) * sin(ring * 26.0) * exp(-ring * ring * 40.0) * (1.0 - age) * 0.1 * smoothstep(40.0, 8.0, t);
        }
    }
    return s;
}

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv);
    bool sky = rd.y >= 0.0;
    vec3 P = vec3(0.0), R = vec3(0.0, 1.0, 0.0), n = vec3(0.0, 1.0, 0.0), water = vec3(0.0);
    float t = 0.0, zw = 1e9, F = 0.0;
    if (!sky) {
        t = EYE / -rd.y; P = vec3(0.0, EYE, 0.0) + rd * t; zw = P.z;
        float foot = t * t * 2.0 * uFov / (uResolution.y * EYE);
        vec2 sl = ripples(P.xz, foot, t);
        n = normalize(vec3(-sl.x, 1.0, -sl.y));
        R = reflect(rd, n); R.y = abs(R.y) + 0.0005; R = normalize(R);
        // black water: a mirror wherever the eye skims it, darker only at one's feet
        F = (0.42 + 0.56 * pow(1.0 - clamp(dot(-rd, n), 0.0, 1.0), 3.0)) * (1.0 - 0.2 * uSnowCover);
        water = mix(deepTone(), skyDir(R), F);
    }
    vec4 direct = vec4(0.0), refl = vec4(0.0);
    vec3 fogC = fogColor(rd);
    float K = 0.42 / uFov;                                                   // the garden keeps its proportions at any field of view
    // seven layers, far to near: meadow, meadow, meadow, a companion, meadow, a companion, the great one
    for (int j = 0; j < 7; j++) {
        int i = 6 - j;
        if ((i == 6 || i == 4) && uTier < 0.5) continue;
        float D = (i == 0 ? 6.0 : i == 1 ? 10.0 : i == 2 ? 13.0 : i == 3 ? 17.0 : i == 4 ? 19.0 : i == 5 ? 27.0 : 40.0) * K;
        bool grass = i == 2 || i >= 4;
        int m = i == 2 ? 0 : i - 3;
        float u = D * 2.0 * uFov, px = u / uResolution.y;
        float hz = haze(D, grass ? 0.02 : 0.006);
        vec4 c;
        if (sky || D < zw) {
            vec2 p = vec2(rd.x / rd.z * D, rd.y / rd.z * D + EYE);
            c = grass ? meadow(m, p, px, 0.3 + 0.4 * float(m), rd, uv, water) : named(i == 3 ? 2 : i, p, u, px, rd, uv, water);
            c.rgb = mix(c.rgb, fogC * c.a, hz);
            direct = over(c, direct);
        } else {
            vec3 h = P + R * ((D - P.z) / R.z);
            vec3 rv = normalize(vec3(h.x, h.y - EYE, D));
            vec2 ruv = camProject(rv).xy;
            c = grass ? meadow(m, h.xy, px, 0.3 + 0.4 * float(m), rv, ruv, water) : named(i == 3 ? 2 : i, h.xy, u, px, rv, ruv, water);
            c.rgb = mix(c.rgb, fogC * c.a, hz);
            refl = over(c, refl);
        }
    }
    // a little mist lies on the far water and softens the line where it meets the sky
    float yv = uv.y - uHorizon;
    float mistA = (0.07 + 0.08 * uNight + 0.7 * uFog + 0.25 * uSnow + 0.2 * uRain) * (yv > 0.0 ? exp(-yv / (0.018 + 0.05 * uFog)) : exp(yv / (0.018 + 0.1 * uFog)));
    mistA = clamp(mistA * (0.75 + 0.5 * fbm(vec2(uv.x * uAspect * 5.0 + uTime * 0.004, uv.y * 30.0), 3)), 0.0, 0.97);
    vec3 mistC = fogC * (1.0 + 0.1 * (1.0 - uFog));
    if (sky) {
        vec3 c = direct.rgb * (1.0 - mistA * 0.6) + mistC * mistA * (1.0 - direct.a * 0.4);
        float a = direct.a + (1.0 - direct.a) * mistA;
        return finish(a > 0.0 ? c / a : vec3(0.0), a, uv);
    }
    vec3 mirror = refl.rgb + skyDir(R) * (1.0 - refl.a);
    vec3 col = mix(deepTone(), mirror, F);
    // snow lies on the film where it has frozen
    float sn = uSnowCover * smoothstep(0.28, 0.62, fbm(P.xz * 2.5, 4) + 0.3 * uSnowCover);
    col = mix(col, fogC * 1.04 + uAmbient * 0.12 + uKeyColor * 0.2 * max(uKeyDir.y, 0.0), sn * 0.8);
    // the light's road on the water
    vec3 mm = normalize(uKeyDir - rd);
    vec2 need = -mm.xz / max(mm.y, 0.05), slp = -n.xz / n.y;
    col += uKeyColor * (exp(-dot(slp - need, slp - need) / 0.0006) + 0.2 * exp(-dot(need, need) / 0.008)) * 0.4 * step(0.0, uKeyDir.y) * (1.0 - sn);
    col = aerial(col, rd, t, 0.004);
    col = mix(col, mistC, mistA);
    col = direct.rgb + col * (1.0 - direct.a);
    return finish(col, 1.0, uv);
}
