// The cyclical night (after the title of Borges' poem "La noche ciclica"): Christmas night, come round
// again. A painting that moves: a masked, solemn figure in bronze goggles whose lenses hold stars; over
// its pointed headdress a pale gold disc, and before the disc a wrought-iron sun of spirals that turns
// once in ten minutes; a teal sphere drawn with the flower of life, a small ornament of red and blue
// waves, one pink candle, and a sea of orange cloud on which the iron's shadow turns too. At the edges, a
// carved wooden horse in a red hat before a lit window, and a hexagon of cracked gold leaf on scratched blocks.
// The night in this World never quite leaves: by day the real sky stands along the horizon and only
// thins the dark above; after sunset the real stars and the Moon are seen through it.
// Everything is drawn in the plane, in units of the frame's height. Every motion closes in an hour,
// so the clock's return to zero is not seen.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float TAU = 6.2831853;
const vec2 SUN = vec2(0.0, 0.705);            // the disc's centre
const float IRON = 0.285, DISC = 0.186;       // how far the iron's rays reach; the gold disc's radius
const vec2 FLAME = vec2(0.0, 0.178);          // the candle's flame
const vec3 PALE = vec3(0.86, 0.66, 0.34), TEAL = vec3(0.05, 0.42, 0.42), BRONZE = vec3(0.30, 0.145, 0.055), PINK = vec3(1.0, 0.36, 0.30);

float once(float turns) { return TAU * uTime * turns / 3600.0; }     // an angle that closes in an hour
float cover(float d, float w) { return smoothstep(w, -w, d); }
float candle() { return 0.86 + 0.09 * sin(once(1310.0)) * sin(once(467.0)) + 0.05 * sin(once(2903.0) + 1.3 * sin(once(811.0))); }

// One layer of small stars on a turning sheet. cell: stars' spacing; keep: the share of cells with one.
float sheet(vec2 p, float cell, float keep, float px) {
    vec2 g = p / cell, id = floor(g), h = hash22(id + 3.7);
    if (hash12(id) > keep) return 0.0;
    float big = pow(hash12(id + 9.1), 6.0), r = max((0.0007 + 0.0016 * big), 0.62 * px);
    float d = length(g - id - 0.2 - 0.6 * h) * cell;
    float tw = 0.82 + 0.18 * sin(once(200.0 + floor(500.0 * h.x)) + TAU * h.y);
    return (0.3 + 0.9 * big) * tw * exp(-d * d / (r * r)) + 0.10 * big * exp(-d / (2.2 * r)) * smoothstep(0.2 * cell, 0.08 * cell, d);
}
float stars(vec2 p, float px) {
    vec2 c = vec2(0.35, 1.25);                 // the pole they turn about is above the frame
    float s = sheet(rot(once(1.0)) * (p - c), 0.021, 0.42, px) * 0.55 + sheet(rot(once(2.0)) * (p - c) + 5.0, 0.044, 0.5, px);
    if (uTier > 0.5) s += sheet(rot(once(3.0)) * (p - c) + 11.0, 0.09, 0.4, px) * 1.3;
    return s;
}

// ---- the nebula: a river of lit gas across the whole sky, with dark lanes in it. It is folded by a slow
// noise that is itself carried round, so it curls and opens for as long as one looks. lit: how much gas is here.
vec3 nebula(vec2 p, out float lit) {
    float a = once(3.0), b = once(5.0);
    vec2 q = rot(-0.42) * (p - vec2(0.0, 0.62));
    vec2 k = q * vec2(1.5, 2.3);
    vec2 f = vec2(fbm(k + 1.3 * vec2(cos(a), sin(a)), octaves(3)), fbm(k + vec2(5.2, 1.3) + 1.1 * vec2(sin(b), cos(b)), octaves(3))) - 0.5;
    float gas = fbm(k * 1.5 + 2.6 * f + 0.5 * vec2(sin(a), cos(a)), octaves(6));
    float lane = ridged(k * 1.15 + 1.9 * f.yx + 7.0, octaves(4));
    float river = exp(-pow((q.y + 0.55 * f.x) / 0.30, 2.0));
    lit = smoothstep(0.34, 0.78, gas + 0.20 * river) * (0.30 + 0.70 * river);
    float core = lit * lit * smoothstep(0.55, 0.80, gas);
    vec3 c = mix(vec3(0.010, 0.034, 0.125), vec3(0.090, 0.020, 0.120), smoothstep(-0.13, 0.15, f.x));   // indigo to violet
    c = mix(c, vec3(0.008, 0.095, 0.110), smoothstep(0.02, 0.20, f.y) * 0.8);                             // teal, the halo's own
    c = c * lit * 1.15 + vec3(0.34, 0.105, 0.115) * core;                                                  // rose where it is thickest
    return c * (1.0 - 0.72 * smoothstep(0.42, 0.80, lane) * river);
}

// ---- the iron: distance to a line drawn with one pen. The rim is at radius 1. ------------------------
// an Archimedean spiral of the given pitch, wound from the middle out to radius R
float coil(vec2 p, float pitch, float R, float a0) {
    if (abs(p.y) < 1e-5) p.y = 1e-5;           // atan loses its half turn on the axis itself: a dashed line
    float r = length(p), k = r / pitch - (atan(p.y, p.x) + a0) / TAU;
    float d = abs(fract(k) - 0.5) * pitch;
    return max(d, r - R);
}
float iron(vec2 p) {
    float r = length(p);
    if (r > 1.12) return r - 1.05;
    float a = atan(p.y, p.x), d = min(abs(r - 0.225), min(abs(r - 0.40), abs(r - 0.655)));
    if (r < 0.225) return min(d, coil(p, 0.062, 0.225, 0.0));
    if (r < 0.40) {                            // curved spokes, swept
        float n = 14.0, b = a + 2.6 * (r - 0.225), f = (fract(b * n / TAU) - 0.5) * TAU / n;
        return min(d, abs(f) * r * 0.86);
    }
    float n = 12.0, w = TAU / n;
    if (r < 0.655) {                           // a ring of twelve small spirals
        float id = floor(a / w), f = a - (id + 0.5) * w;
        vec2 q = vec2(cos(f), sin(f)) * r - vec2(0.5275, 0.0);
        if (mod(id, 2.0) > 0.5) q.y = -q.y;
        return min(d, min(coil(q, 0.041, 0.112, 1.2), abs(length(q) - 0.112)));
    }
    // twelve long rays that wave and curl over at the tip, and twelve short ones between them
    float id = floor(a / w), f = a - (id + 0.5) * w;
    float s = f * r, u = clamp((r - 0.655) / 0.27, 0.0, 1.0);
    float wave = 0.030 * sin(u * TAU);
    float len = max(r - 0.915, 0.0);
    float ray = length(vec2((s - wave) * 0.86, len)) - 0.007 * (1.0 - u);
    vec2 q = vec2(cos(f), sin(f)) * r - vec2(0.915, 0.052);
    float curl = max(coil(q, 0.034, 0.055, 1.57), -0.0);
    d = min(d, min(ray, curl));
    float f2 = a / w - floor(a / w + 0.5), s2 = f2 * w * r, u2 = clamp((r - 0.655) / 0.16, 0.0, 1.0);
    return min(d, length(vec2((s2 - 0.018 * sin(u2 * 5.2)) * 0.9, max(r - 0.815, 0.0))) - 0.009 * (1.0 - u2));
}
float turnOf() { return once(6.0); }

// ---- the sea of cloud --------------------------------------------------------------------------------
// Heaped cloud: rounded lobes with creases between them, 0..1.
float heap(vec2 p, int oct) {
    float v = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < 5; i++) { if (i >= oct) break; v += a * min(abs(gnoise(p)) * 1.7, 1.0); n += a; p = W_OCT * p * 2.07 + 3.9; a *= 0.44; }
    return v / n;
}
// One bank: where its top edge runs, and the light in it. k 0 (far) .. 1 (near). glow: how much of the
// disc's light reaches this place.
vec4 bank(vec2 p, float k, float seed, float px, float shade, float glow, float thrown) {
    float f = mix(9.0, 2.7, k), amp = mix(0.020, 0.085, k), base = mix(0.345, 0.030, pow(k, 0.8));
    if (p.y > base + amp * 1.5) return vec4(0.0);
    float ph = once(1.0) + seed;
    vec2 drift = mix(11.0, 20.0, k) * vec2(cos(ph), sin(ph));
    vec2 q = vec2(p.x * f, (p.y - base) * f * 1.75) + seed * 7.1 + drift;
    float swell = gnoise(vec2(q.x * 0.33, seed * 3.0 + 0.12 * q.y)), n = heap(q, octaves(5));
    float d = p.y - base - amp * (0.55 * swell + 1.15 * (n - 0.38));
    float soft = mix(0.004, 0.016, k), c = smoothstep(soft + px, -soft, d);
    if (c < 0.004) return vec4(0.0);
    float up = clamp(0.5 + 1.9 * (n - heap(q + vec2(-0.05, 0.24), octaves(4))), 0.0, 1.0);      // which way the cloud faces
    float deep = smoothstep(0.0, mix(0.045, 0.17, k), -d);
    float band = 0.5 + 0.5 * sin((p.y + 0.012 * swell) * mix(260.0, 75.0, k) + 5.0 * n + seed);
    const vec3 plum = vec3(0.030, 0.006, 0.016), rust = vec3(0.190, 0.022, 0.008), orange = vec3(0.86, 0.165, 0.018), amber = vec3(1.0, 0.43, 0.080);
    float light = clamp(0.26 + 0.62 * up * mix(1.0, 0.62, deep) + 0.34 * (1.0 - deep) - 0.26 * deep + 0.14 * (band - 0.5) + 0.22 * (glow - 0.5), 0.0, 1.0) * (1.0 - 0.52 * thrown);
    vec3 col = mix(plum, rust, smoothstep(0.05, 0.36, light));
    col = mix(col, orange, smoothstep(0.30, 0.68, light));
    col = mix(col, amber, smoothstep(0.66, 1.0, light));
    col += vec3(1.0, 0.50, 0.16) * 0.40 * exp(-abs(d) / (soft * 1.5)) * smoothstep(0.35, 0.9, up) * glow * (1.0 - 0.7 * thrown);
    return vec4(col * shade * (0.45 + 0.75 * glow), c);
}
void lay(inout vec3 col, vec4 b) { col = mix(col, b.rgb, b.a); }

// ---- the flower of life, on a sphere: circles of radius one about every point of a triangular lattice -
float flower(vec2 p) {
    const vec2 A = vec2(1.0, 1.7320508);
    float d = 9.0;
    for (int k = 0; k < 2; k++) {
        vec2 o = float(k) * 0.5 * A, c = floor((p - o) / A + 0.5) * A + o;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) d = min(d, abs(length(p - c - vec2(float(x), float(y)) * A) - 1.0));
    }
    return d;
}

// ---- the horse: carved from one block of wood, in a red hat, in units of its own height ------------------
float crest(vec2 q) { float up = clamp((q.y + 0.60) / 0.80, 0.0, 1.0); return q.x + mix(0.600, 0.195, up * (1.55 - 0.55 * up)); }   // 0 along the back of the neck
float mane(vec2 q) { return abs(crest(q) + 0.012 * abs(sin(q.y * 19.0))) - 0.060; }
float horse(vec2 q) {
    float d = sdTaper(q, vec2(-0.30, -0.80), vec2(-0.17, -0.16), 0.33, 0.215);                    // neck, arched
    d = smin(d, sdTaper(q, vec2(-0.17, -0.16), vec2(-0.05, 0.17), 0.215, 0.140), 0.05);
    d = smin(d, sdTaper(q, vec2(0.00, 0.20), vec2(0.36, -0.165), 0.132, 0.066), 0.05);             // the long nose
    d = smin(d, length((q - vec2(0.045, 0.045)) * vec2(1.0, 0.93)) - 0.150, 0.03);                 // the cheek, a round of its own
    d = smin(d, length((q - vec2(0.385, -0.190)) * vec2(1.0, 1.10)) - 0.074, 0.035);               // lips
    return min(d, max(mane(q), max(q.y - 0.26, -0.80 - q.y)));
}
float ear(vec2 q) { return sdTaper(q, vec2(0.085, 0.31), vec2(0.115, 0.455), 0.040, 0.006); }
float hat(vec2 q) {
    float d = sdTaper(q, vec2(-0.03, 0.34), vec2(-0.13, 0.55), 0.140, 0.075);
    d = smin(d, sdTaper(q, vec2(-0.13, 0.55), vec2(-0.32, 0.56), 0.075, 0.034), 0.05);
    return smin(d, sdTaper(q, vec2(-0.32, 0.56), vec2(-0.40, 0.43), 0.034, 0.018), 0.03);
}
float fur(vec2 q) { return min(sdSegment(q, vec2(-0.175, 0.300), vec2(0.105, 0.345)) - 0.046, length(q - vec2(-0.41, 0.39)) - 0.056); }
// It stands before a lit window; blue and violet night on the wood, the lamp's warmth only along its edges.
void stable(inout vec3 col, vec2 q, float px, float flick, float hour) {
    if (abs(q.x) > 1.5 || abs(q.y) > 1.5) return;
    vec2 w = q - vec2(-0.02, 0.02);
    float arch = w.y > 0.36 ? length(w - vec2(0.0, 0.36)) - 0.46 : max(abs(w.x) - 0.46, -0.78 - w.y);
    float breath = 0.90 + 0.10 * sin(once(170.0) + 0.8 * sin(once(61.0)));
    vec3 warm = vec3(1.0, 0.40, 0.095) * breath;
    col += warm * 0.17 * exp(-max(arch, 0.0) * 5.5) * smoothstep(1.5, 0.6, length(q)) * step(0.0, arch + px);
    if (arch < 0.07) {
        float frost = fbm(w * 7.0, octaves(4));
        vec3 g = warm * (0.46 + 1.10 * exp(-dot(w - vec2(0.10, 0.10), w - vec2(0.10, 0.10)) * 3.6)) * (0.72 + 0.56 * frost);
        g = mix(g, vec3(0.20, 0.17, 0.36), smoothstep(-0.075, 0.0, arch + 0.12 * (frost - 0.5)) * 0.35);      // ice in the corners
        float bars = min(abs(w.x), min(abs(w.y - 0.36), abs(w.y + 0.14))) - 0.017;
        vec3 wood = vec3(0.020, 0.014, 0.026) + warm * 0.05;
        g = mix(g, wood, cover(bars, px));
        g = mix(g, wood * 1.5 + 0.012 * sin(arch * 260.0), cover(-arch, px));
        col = mix(col, g, cover(arch - 0.050, px));
    }
    float dh = horse(q), de = ear(q), dt = hat(q), df = fur(q) + 0.012 * (vnoise(q * 55.0) - 0.5), all = min(min(dh, de), min(dt, df));
    if (all > 0.03) return;
    vec2 e = vec2(0.012, 0.0);
    bool body = min(dh, de) < min(dt, df) || (de < 0.0 && df > 0.0);
    vec2 n = body ? vec2(min(horse(q + e), ear(q + e)) - min(horse(q - e), ear(q - e)), min(horse(q + e.yx), ear(q + e.yx)) - min(horse(q - e.yx), ear(q - e.yx)))
                  : vec2(min(hat(q + e), fur(q + e)) - min(hat(q - e), fur(q - e)), min(hat(q + e.yx), fur(q + e.yx)) - min(hat(q - e.yx), fur(q - e.yx)));
    n /= max(length(n), 1e-4);
    float depth = clamp(-(body ? min(dh, de) : min(dt, df)) / 0.105, 0.0, 1.0);
    vec2 cut = (hash22(floor(rot(0.6) * q * vec2(17.0, 9.0)) + 3.0) - 0.5) * (body ? 0.55 : 0.0);        // the marks of the chisel
    vec3 N = normalize(vec3(n * (1.0 - depth) + cut * (0.35 + 0.65 * depth), 0.30 + 0.9 * depth));
    float blue = max(dot(N, normalize(vec3(0.55, 0.62, 0.55))), 0.0), violet = max(dot(N, normalize(vec3(-0.75, -0.15, 0.55))), 0.0);
    vec3 night = vec3(0.022, 0.058, 0.185) * blue * (0.35 + 0.65 * blue) + vec3(0.088, 0.022, 0.150) * violet + vec3(0.005, 0.005, 0.014);
    // the grain runs down the neck and out along the nose, closing round a knot in the cheek
    vec2 k = q - vec2(0.045, 0.045);
    float along = mix(q.x * 7.0 + q.y * 1.6, (q.x + q.y) * 6.0, smoothstep(-0.10, 0.12, q.x + 0.4 * q.y)) + 2.4 * exp(-dot(k, k) * 30.0) + 0.5 * gnoise(q * vec2(4.0, 2.0));
    float grain = 0.5 + 0.5 * sin(along * 15.0 + 2.6 * vnoise(q * 9.0));
    vec3 c = night * (0.80 + 0.30 * grain) * vec3(1.10, 0.98, 0.92);
    c *= 1.0 - 0.55 * smoothstep(0.020, 0.0, abs(length(k * vec2(1.0, 0.93)) - 0.148)) * smoothstep(0.02, -0.06, k.y - 0.4 * k.x);     // the cheek's edge
    c *= 1.0 - 0.80 * smoothstep(0.013, 0.004, sdSegment(q, vec2(0.450, -0.222), vec2(0.300, -0.190)));  // the mouth, one cut
    c *= 1.0 - 0.85 * smoothstep(0.020, 0.010, length((q - vec2(0.398, -0.135)) * vec2(0.8, 1.3)));      // the nostril
    float lock = crest(q);
    c *= 1.0 - 0.60 * smoothstep(0.080, 0.050, lock) * smoothstep(0.30, 0.95, abs(sin(q.y * 19.0 + lock * 17.0))) * step(q.y, 0.27);
    vec2 y = rot(0.45) * (q - vec2(0.095, 0.165));
    float eye = max(length(y - vec2(0.0, -0.030)) - 0.052, length(y - vec2(0.0, 0.030)) - 0.052);
    c = mix(c, vec3(0.004, 0.004, 0.012), cover(eye - 0.007, px));
    c += vec3(0.65, 0.42, 0.30) * smoothstep(0.011, 0.003, length(y - vec2(0.008, 0.006)));              // the lamp, very small, in the eye
    c = mix(c, c * 0.45, cover(sdTaper(q, vec2(0.090, 0.335), vec2(0.112, 0.425), 0.018, 0.002), px));
    if (!body) {
        c = (night * 0.75 + vec3(0.034, 0.0, 0.004)) * vec3(2.5, 0.22, 0.34) * (0.82 + 0.3 * vnoise(q * 90.0));      // felt
        c = mix(c, (night * 1.5 + 0.035) * vec3(1.30, 1.20, 1.15) * (0.72 + 0.5 * vnoise(q * 48.0)), cover(df, 0.008 + px));       // fur
    }
    c += warm * 0.42 * pow(1.0 - depth, 3.5) * smoothstep(0.62, 0.30, abs(w.x)) * (0.55 + 0.45 * max(n.y, 0.0));
    col = mix(col, c * mix(0.92, 1.0, hour), cover(all, px * 1.3));
}

// ---- the hexagon: gold leaf, cracked, on scratched grey and black blocks with red thrown over them --------
float hexagon(vec2 q, float r) { q = abs(q); return max(q.x * 0.8660254 + q.y * 0.5, q.y) - r; }
float scratches(vec2 q) {                      // long thin marks in three directions, broken along their length
    float s = 0.0;
    for (int i = 0; i < 3; i++) {
        vec2 g = rot(0.35 + 1.15 * float(i)) * q * vec2(26.0, 1.0) + float(i) * 13.0;
        float id = floor(g.x), h = hash11(id + 57.0 * float(i));
        s += (0.35 + 0.65 * fract(h * 7.3)) * smoothstep(0.075, 0.01, abs(fract(g.x) - 0.2 - 0.6 * h + 0.10 * sin(q.y * 5.0 + 9.0 * h))) * step(0.50, h) * smoothstep(0.52, 0.72, vnoise(vec2(g.y * 2.6 + 31.0 * h, id)));
    }
    return min(s, 1.0);
}
void relic(inout vec3 col, vec2 q, float px, float hour) {
    if (abs(q.x) > 1.2 || abs(q.y) > 1.2) return;
    float rag = 0.030 * (vnoise(q * 14.0) - 0.5) + 0.016 * (vnoise(q * 47.0) - 0.5);
    float b1 = sdBox(q - vec2(-0.20, 0.13), vec2(0.36, 0.50)) + rag, b2 = sdBox(q - vec2(0.27, -0.05), vec2(0.30, 0.56)) + rag;
    float b3 = sdBox(q - vec2(-0.05, -0.38), vec2(0.42, 0.32)) + rag, b4 = sdBox(q - vec2(0.20, 0.50), vec2(0.21, 0.17)) + rag;
    float slab = min(min(b1, b2), min(b3, b4));
    col += vec3(0.60, 0.33, 0.08) * 0.10 * exp(-max(slab, 0.0) * 7.0) * step(0.0, slab + px) * smoothstep(1.2, 0.5, length(q));
    if (slab > 0.02) return;
    float grit = fbm(q * 11.0, octaves(4)), mark = scratches(q);
    vec3 c = vec3(0.105, 0.108, 0.120);                                                                 // the greys, then the blacks over them
    c = mix(c, vec3(0.012, 0.012, 0.016), cover(b2, px + 0.006));
    c = mix(c, vec3(0.210, 0.212, 0.222), cover(b4, px + 0.006));
    c = mix(c, vec3(0.045, 0.046, 0.054), cover(b3, px + 0.006));
    c *= 0.55 + 0.95 * grit;
    c = mix(c, vec3(0.30, 0.30, 0.32) * (0.5 + grit), mark * 0.42);
    // red, thrown: two bursts, what they shed, and what ran down
    vec2 r1 = q - vec2(0.36, 0.20), r2 = q - vec2(-0.38, -0.33);
    float a1 = atan(r1.y, r1.x), a2 = atan(r2.y, r2.x);
    float torn = 0.20 * (fbm(q * 8.0 + 5.0, octaves(4)) - 0.5);
    float burst = min(length(r1 * vec2(1.0, 0.8)) - 0.075 - 0.075 * vnoise(vec2(a1 * 2.2 + 20.0, 1.0)), length(r2 * vec2(0.8, 1.0)) - 0.065 - 0.070 * vnoise(vec2(a2 * 2.4 + 40.0, 6.0))) + torn;
    vec3 k = cells(q * 9.0 + 4.0);
    float near = exp(-3.4 * min(length(r1), length(r2)));
    burst = min(burst, (k.x - 0.42 * near * k.z) / 9.0);
    float run = abs(fract(q.x * 8.0 + 0.3) - 0.5) / 8.0 - 0.0065, rid = hash11(floor(q.x * 8.0 + 0.3) + 3.0);
    burst = min(burst, max(run, max(q.y - 0.18, 0.18 - (0.25 + 0.5 * rid) - q.y) + step(0.24, abs(q.x - 0.36)) + step(rid, 0.35)));
    c = mix(c, vec3(0.27, 0.010, 0.014) * (0.35 + 1.3 * grit) * (1.0 - 0.5 * mark), cover(burst, px + 0.004));
    // the leaf
    vec2 h = q - vec2(0.0, 0.02);
    float hx = hexagon(h, 0.40) + 0.012 * (vnoise(q * 22.0) - 0.5);
    c *= 1.0 - 0.65 * smoothstep(0.07, 0.0, hexagon(h - vec2(0.012, -0.030), 0.40)) * step(0.0, hx);       // its shadow
    if (hx < 0.02) {
        vec2 crooked = h + 0.055 * vec2(gnoise(h * 7.0), gnoise(h * 7.0 + 5.0));
        vec3 f = cells(crooked * 6.2 + 2.0), f2 = cells(crooked * 17.0 + 8.0);
        float crack = min((f.y - f.x) / 6.2, (f2.y - f2.x) / 17.0 + 0.006 + 0.014 * step(0.45, f.z));
        // every flake lies at its own tilt, so a slow light passes over them one by one
        float pass = dot(h, vec2(0.75, 0.55)) * 3.0 + 5.0 * f.z + 1.4 * f2.z;
        float shine = pow(0.5 + 0.5 * sin(once(150.0) + pass), 7.0) + 0.55 * pow(0.5 + 0.5 * sin(once(97.0) - pass * 1.7), 12.0);
        float leaf = fbm(h * 16.0 + 3.0, octaves(4));
        vec3 g = mix(vec3(0.34, 0.155, 0.028), vec3(0.74, 0.43, 0.115), leaf) * (0.62 + 0.30 * f.z);
        g += vec3(1.0, 0.70, 0.28) * 0.75 * shine * (0.6 + 0.8 * leaf);
        g *= 1.0 - 0.50 * scratches(rot(0.8) * h * 1.3 + 2.0);
        g = mix(g, vec3(0.030, 0.012, 0.010), smoothstep(0.0055 + px, 0.0015, crack));
        g += vec3(0.55, 0.32, 0.10) * smoothstep(0.012, 0.006, crack) * smoothstep(0.003, 0.007, crack) * 0.35;   // lifted edges
        float gone = smoothstep(0.02, -0.02, 0.41 - 0.5 * f2.z + 0.55 * (leaf - 0.5) - 0.9 * smoothstep(-0.13, 0.0, hx) * 0.42);
        g = mix(g, c * 0.8, gone * 0.85);
        c = mix(c, g, cover(hx, px));
    }
    c = c * vec3(0.80, 0.74, 0.86) + vec3(0.34, 0.085, 0.018) * (0.25 + grit) * 0.40 * smoothstep(0.05, -0.62, q.y);      // night from above, the clouds' orange from below
    col = mix(col, c * mix(0.85, 1.1, hour), cover(slab, px + 0.003));
}

vec4 world(vec2 uv) {
    float px = 1.0 / uResolution.y;
    vec2 at = vec2((uv.x - 0.5) * uAspect, uv.y);
    // on a narrow frame the whole picture is drawn smaller, about the edge of the sea
    float S = clamp(uAspect * 1.62, 0.5, 1.0);
    vec2 p = vec2(at.x, at.y - 0.30) / S + vec2(0.0, 0.30);
    px /= S;
    float day = 1.0 - uNight, flick = candle(), turn = turnOf();
    float hour = mix(0.62, 1.0, day);                             // the painting's own light, a little brighter by day
    vec2 fromSun = p - SUN; float rs = length(fromSun);

    // ---- the night, and the real sky seen through it
    float high = smoothstep(0.28, 0.95, uv.y);
    vec3 night = mix(vec3(0.0040, 0.0064, 0.0225), vec3(0.0008, 0.0017, 0.0078), high);
    float cloudy = 0.0;
    if (p.y > 0.26) night += nebula(p, cloudy) * smoothstep(0.26, 0.50, p.y) * (1.0 - 0.75 * uFog);
    vec3 col = night + vec3(0.92, 0.94, 1.0) * stars(p, px) * (0.80 + 0.55 * cloudy) * (1.0 - 0.75 * uFog);
    vec3 real = skyAt(uv);
    vec3 lit = max(real - mix(uSkyHorizon, uSkyZenith, high) * 1.2, 0.0);
    col += lit * smoothstep(0.004, 0.10, luma(lit)) * uNight * 0.9;       // the real stars and the Moon
    col = mix(col, real, day * mix(0.62, 0.10, smoothstep(0.30, 0.85, uv.y)));
    col += vec3(0.46, 0.115, 0.03) * exp(-max(p.y - 0.33, 0.0) * 19.0) * (0.42 + 0.58 * day) * (1.0 - 0.6 * uFog);

    // ---- the disc, its glow and its rays; the iron before it and the iron's shadow on it
    if (rs < 0.62) {
        float a = atan(fromSun.y, fromSun.x);
        float ir = rs / IRON, breathe = 1.0 + 0.05 * sin(once(90.0));
        vec2 ip = rot(turn) * fromSun / IRON;
        // the candle stands below, so the shadow falls up and outward, and trembles a hair with the flame
        vec2 sh = rot(turn) * (fromSun * 0.945 - vec2(0.004 + 0.003 * (flick - 0.86), 0.013 + 0.012 * (flick - 0.86))) / IRON;
        float shd = ir < 1.25 ? smoothstep(0.034, 0.004, iron(sh)) : 0.0;
        float glow = exp(-max(rs - DISC, 0.0) * 13.0);
        float fine = 0.55 + 0.45 * vnoise(vec2(a * 38.0, 3.0)) * vnoise(vec2(a * 91.0 + 9.0, 1.0)) * 2.0;
        float rays = pow(abs(cos(a * 36.0)), 22.0) * exp(-max(rs - DISC, 0.0) * 17.0);
        vec3 halo = (vec3(0.020, 0.33, 0.33) * glow * glow * 0.85 + vec3(0.004, 0.050, 0.066) * glow) * breathe;
        halo += PALE * (0.75 * exp(-max(rs - DISC, 0.0) * 46.0) * fine + 0.30 * rays * fine);
        halo *= 1.0 - 0.6 * shd;
        col += halo * hour * smoothstep(0.62, 0.3, rs) * (1.0 - 0.35 * day);
        float disc = cover(rs - DISC, px * 1.2);
        if (disc > 0.0) {                                          // old gilded plaster
            float e = rs / DISC;
            float grain = fbm(fromSun * 34.0 + 2.0, octaves(4)), fleck = vnoise(fromSun * 210.0);
            vec3 g = PALE * (0.80 + 0.42 * (grain - 0.5) + 0.12 * (fleck - 0.5)) * mix(1.12, 0.74, e * e);
            g = mix(g, g * vec3(1.05, 0.74, 0.55), smoothstep(0.35, 1.0, e) * 0.55);
            g += PINK * 0.10 * flick * smoothstep(0.1, -0.19, fromSun.y);
            g *= 1.0 - 0.10 * smoothstep(0.02, 0.0, abs(e - 0.955) - 0.008);
            g *= mix(vec3(1.0), vec3(0.34, 0.24, 0.24), shd);
            col = mix(col, g * mix(1.0, 1.25, day), disc);
        }
        if (ir < 1.15) {
            float w = 0.0125, d = iron(ip) - w, pw = px / IRON;
            float c = cover(d, pw * 1.1);
            if (c > 0.0) {                                         // forged: a dark round bar, lit warm from below and cold from the glow
                vec2 e = vec2(pw * 1.5, 0.0);
                vec2 n = vec2(iron(ip + e) - iron(ip - e), iron(ip + e.yx) - iron(ip - e.yx));
                n = transpose(rot(turn)) * (n / max(length(n), 1e-4)) * smoothstep(-w, 0.0, d);
                vec3 m = vec3(0.012, 0.010, 0.012) + 0.012 * vnoise(ip * 60.0);
                m += vec3(0.62, 0.25, 0.10) * pow(max(-n.y, 0.0), 2.0) * (0.35 + 0.35 * flick);
                m += vec3(0.05, 0.20, 0.22) * pow(max(n.y, 0.0), 2.0) * 0.7;
                col = mix(col, m, c);
            }
        }
    }

    // ---- two small worlds that float beside it
    float bob = 0.006 * sin(once(120.0));
    float reach = min(0.44, 0.5 * uAspect / S - 0.085), small = smoothstep(0.14, 0.34, reach) * 0.35 + 0.65;     // drawn smaller where there is less room
    vec2 o = p - vec2(reach, 0.505 + bob); float R = 0.098 * small, ro = length(o);
    col += TEAL * 0.35 * exp(-max(ro - R, 0.0) * 26.0) * hour * step(R, ro + px);
    if (ro < R + px * 2.0) {
        vec2 q = o / R; float z = sqrt(max(1.0 - dot(q, q), 0.0));
        vec2 onto = q * (1.0 + 0.55 * (1.0 - z));                  // the drawing bends over the ball
        float fd = flower(rot(-once(5.0)) * onto * 2.5), lw = 2.5 * px / R;
        float line = smoothstep(0.050 + lw, 0.030, fd);
        vec3 n = vec3(q, z);
        float l = max(dot(n, normalize(vec3(-0.62, 0.5, 0.6))), 0.0), rim = pow(1.0 - z, 3.0);
        vec3 b = mix(vec3(0.006, 0.055, 0.075), vec3(0.03, 0.30, 0.31), l);
        b += line * mix(vec3(0.05, 0.42, 0.40), vec3(0.62, 0.86, 0.66), l) * (0.35 + 0.65 * z) * 0.8;
        b += vec3(0.10, 0.62, 0.60) * rim * 0.5 + vec3(0.75, 0.28, 0.08) * 0.32 * pow(max(-n.y, 0.0), 2.0) + vec3(0.9, 0.95, 0.85) * 0.45 * pow(l, 40.0);
        col = mix(col, b * hour * 1.15, cover(ro - R, px));
    }
    o = p - vec2(-reach * 0.96, 0.475 - bob); R = 0.050 * small; ro = length(o);
    if (ro < R * 1.5) {
        vec2 q = o / R; float z = sqrt(max(1.0 - dot(q, q), 0.0));
        float wv = q.y * 3.1 + 0.42 * sin(q.x * 4.2 + once(30.0)) + 0.13 * sin(q.x * 9.0 - once(45.0));
        float k = fract(wv * 0.5), e = 0.03 + 2.0 * px / R;
        float red = smoothstep(0.0, e, k) * smoothstep(0.5 + e, 0.5, k), seam = smoothstep(0.075, 0.03, min(abs(k - 0.25 - 0.25 * sign(k - 0.25)), 1.0 - k));
        vec3 b = mix(vec3(0.018, 0.075, 0.30), vec3(0.46, 0.035, 0.025), red);
        b = mix(b, vec3(0.80, 0.62, 0.34), seam * 0.75);
        b *= 0.35 + 0.85 * max(dot(vec3(q, z), normalize(vec3(0.6, 0.5, 0.62))), 0.0);
        col = mix(col, b * hour * 1.25, cover(ro - R * 0.93, px));
        float ring = abs(ro - R) - 0.0045, ang = atan(o.y, o.x);
        vec3 gold = BRONZE * (1.1 + 1.6 * max(dot(o / max(ro, 1e-4), vec2(0.75, 0.6)), 0.0)) * (0.8 + 0.35 * cos(ang * 28.0));
        col = mix(col, gold * hour, cover(ring, px));
    }

    // ---- the far banks, behind the figure; the iron's shadow lies across all of the sea
    float shade = mix(0.92, 1.25, day) * mix(1.0, 0.72, max(uCloud * 0.6, uRain)), depth = max((0.345 - p.y) / 0.345, 0.0), thrown = 0.0;
    if (p.y < 0.46) {
        float spread = 0.40 + 0.95 * depth;
        vec2 g = rot(-turn) * vec2(p.x / spread, (depth - 0.62) * 0.95) / 0.50;
        thrown = smoothstep(0.060, 0.010, iron(g)) * smoothstep(1.12, 0.85, length(g)) * smoothstep(0.02, 0.16, depth);
    }
    float glow = exp(-p.x * p.x * 3.4) * (0.55 + 0.45 * smoothstep(1.3, 0.2, depth)) + 0.16;
    vec3 warm = mix(vec3(1.0), uSkyHorizon / max(luma(uSkyHorizon), 0.02), 0.15 * day);
    if (p.y < 0.42) {
        lay(col, bank(p, 0.0, 1.0, px, shade, glow, thrown));
        lay(col, bank(p, 0.20, 2.3, px, shade, glow, thrown));
        if (uTier > 0.5) lay(col, bank(p, 0.38, 3.1, px, shade, glow, thrown));
        col *= mix(vec3(1.0), warm, smoothstep(0.42, 0.3, p.y));
    }

    // ---- the figure: a robe, a veiled mask, a pointed headdress, the goggles
    float fl = length((p - FLAME) * vec2(1.0, 0.8));
    vec3 lamp = vec3(1.0, 0.42, 0.24) * flick * 0.030 / (0.020 + fl * fl * 3.2);         // the candle's light on what is near it
    vec2 whole = p; float pxWhole = px;
    p = (p - vec2(0.0, 0.30)) / 1.24 + vec2(0.0, 0.30); px /= 1.24;                       // the figure's own measure
    if (abs(p.x) < 0.40 && p.y < 0.60) {
        float x = abs(p.x), right = smoothstep(-0.02, 0.05, p.x), dw = p.x > 0.0 ? 1.0 : -1.0;
        // robe and veil in one fall of cloth: from the crown past the mask to wide round shoulders
        float fall = clamp((0.330 - p.y) / 0.25, 0.0, 1.0);
        float side = p.y > 0.330 ? 0.0865 + 0.012 * sin((p.y - 0.330) * 26.0) : 0.0865 + 0.012 * 0.0 + 0.205 * smoothstep(0.0, 0.62, fall) * sqrt(fall) + 0.07 * fall;
        float cloth = max((x - side) * 0.78, p.y - 0.470);
        if (cloth < 0.01) {
            float u = x / side;
            float folds = sin(u * 13.0 + 3.0 * fall + 1.8 * gnoise(vec2(p.x * 8.0, p.y * 4.0))) * smoothstep(0.42, 0.28, p.y);
            vec3 c = vec3(0.0050, 0.0058, 0.0150) * (1.0 + 0.55 * folds);
            float hem = smoothstep(0.0016 + px, 0.0016 - px, abs(x - 0.040 - 0.30 * max(0.318 - p.y, 0.0) - 0.9 * (0.318 - p.y) * (0.318 - p.y)));       // two gold bands down the front
            c = mix(c, BRONZE * (0.55 + 0.45 * cos(p.y * 700.0)), hem * smoothstep(0.32, 0.27, p.y) * 0.8);
            c += lamp * (0.050 + 0.040 * folds) * vec3(1.0, 0.55, 0.50);
            float edge = smoothstep(-0.0045, 0.0, cloth);
            c += (PALE * 0.42 * smoothstep(0.12, 0.40, p.y) + vec3(0.55, 0.13, 0.03) * 0.5 * fall) * edge;       // the disc behind it, the cloud beside it
            c += TEAL * 0.30 * smoothstep(-0.020, 0.0, cloth) * right;
            col = mix(col, c, cover(cloth, px * 1.4));
        }
        // the mask: smooth, symmetrical, nobody's face
        vec2 m = p - vec2(0.0, 0.392);
        float jaw = 0.072 - 0.030 * smoothstep(0.0, -0.085, m.y) * smoothstep(0.0, -0.085, m.y);
        float face = length(vec2(m.x / jaw, m.y / 0.092)) - 1.0;
        if (face < 0.05) {
            float z = sqrt(max(1.0 - min(dot(m / vec2(jaw, 0.092), m / vec2(jaw, 0.092)), 1.0), 0.0));
            float nose = exp(-x * x / 0.00006) * smoothstep(-0.052, -0.030, m.y) * smoothstep(0.02, -0.03, m.y);
            float under = exp(-(x * x / 0.00016 + pow(m.y + 0.0535, 2.0) / 0.000010));
            float lip = exp(-(x * x / 0.00022 + pow(m.y + 0.0675 + 2.2 * x * x, 2.0) / 0.0000036));
            float low = exp(-(x * x / 0.00018 + pow(m.y + 0.0735, 2.0) / 0.000012));
            vec3 c = vec3(0.024, 0.013, 0.012) * (0.25 + 0.75 * z);
            c += lamp * vec3(0.95, 0.52, 0.36) * 0.085 * (0.25 + 0.75 * smoothstep(0.02, -0.08, m.y)) * z;
            c += vec3(0.10, 0.045, 0.025) * (nose * 0.5 + low * 0.35);
            c *= 1.0 - 0.75 * lip - 0.55 * under;
            c += TEAL * 0.22 * smoothstep(0.35, 0.95, m.x / jaw) * z;
            col = mix(col, c, cover(face * jaw, px * 1.5));
        }
        // the crown: three gilded tiers that narrow like a bell, and a long needle
        float t = clamp((p.y - 0.440) / 0.150, 0.0, 1.0);
        float bell = 0.0895 * (1.0 - smoothstep(0.0, 0.62, t)) + 0.0165 * (1.0 - smoothstep(0.45, 1.0, t)) + 0.0010;
        float tier = fract(t * 5.0), lipped = bell * (1.0 + 0.10 * smoothstep(0.75, 1.0, tier) * step(t, 0.8)) + 0.0025 * smoothstep(0.8, 1.0, tier) * step(t, 0.8);
        float crown = max(x - lipped, max(p.y - 0.590, 0.440 + 0.55 * x * x - p.y)) * 0.8;
        if (crown < 0.006) {
            float u = clamp(p.x / max(lipped, 0.001), -1.0, 1.0), around = asin(u), z = sqrt(max(1.0 - u * u, 0.0));
            vec3 c = vec3(0.0075, 0.0085, 0.024) * (0.4 + z);
            float seam = smoothstep(0.80, 0.88, tier), petals = abs(sin(around * 7.0));
            float leaf = smoothstep(0.10, 0.04, abs(tier - 0.18 - 0.50 * petals));
            vec3 gold = BRONZE * (0.35 + 1.0 * z + 0.9 * pow(max(dot(vec2(u, z), vec2(0.35, 0.94)), 0.0), 18.0));
            c = mix(c, gold, max(seam, leaf * 0.65 * step(t, 0.6)) );
            c = mix(c, gold, step(0.6, t) * 0.8);
            float gem = length(vec2(around * lipped, (tier - 0.40) * 0.030)) - 0.0046 * step(t, 0.4);
            c = mix(c, vec3(0.03, 0.40, 0.38) + 0.5 * smoothstep(0.0015, 0.0, length(vec2(around * lipped + 0.0012, (tier - 0.46) * 0.030))), cover(gem, px) * step(t, 0.4));
            c += PALE * 0.45 * smoothstep(0.80, 1.0, abs(u)) * step(t, 0.7) + TEAL * 0.25 * smoothstep(0.5, 1.0, u);
            col = mix(col, c, cover(crown, px));
        }
        // the goggles: two great round lenses in ornate bronze, a bridge, a strap
        vec2 g = vec2(x - 0.0465, p.y - 0.4135);
        float rg = length(g), ag = atan(g.y, g.x);
        float strap = max(abs(g.y + 0.10 * max(x - 0.08, 0.0)) - 0.0105, max(0.05 - x, x - 0.0985));
        if (strap < 0.004) {
            vec3 c = BRONZE * 0.42 * (0.7 + 0.5 * cos(g.y * 420.0)) * (0.7 + 0.3 * step(0.5, fract(x * 160.0)));
            col = mix(col, c, cover(strap, px));
        }
        float bridge = max(abs(p.y - 0.4175 - 5.0 * x * x) - 0.0052, x - 0.014);
        col = mix(col, BRONZE * (1.4 + 90.0 * (p.y - 0.4175)), cover(bridge, px));
        const float RO = 0.0455, RI = 0.0325;
        if (rg < RO + 0.008) {
            float scal = RO + 0.0016 * cos(ag * 24.0);              // a scalloped outer edge
            float k = (rg - RI) / (RO - RI);                        // 0 at the glass .. 1 at the edge
            float roll = cos(k * 9.42) ;                            // three turned mouldings
            vec2 nn = g / max(rg, 1e-4) * vec2(dw, 1.0);
            float lit = 0.5 + 0.5 * dot(nn, normalize(vec2(0.12, 0.99))) * roll;
            vec3 c = BRONZE * (0.35 + 2.0 * lit * lit);
            c += vec3(1.0, 0.62, 0.28) * 0.55 * pow(lit, 14.0);
            c += lamp * vec3(0.9, 0.42, 0.20) * 0.22 * max(-nn.y * roll, 0.0);
            c *= 0.72 + 0.28 * smoothstep(0.0, 0.25, abs(fract(ag / TAU * 36.0) - 0.5)) * step(0.33, k) + 0.28 * step(k, 0.33);
            float stud = length(vec2((fract(ag / TAU * 12.0) - 0.5) * TAU / 12.0 * rg, rg - RO + 0.0052)) - 0.0021;
            c = mix(c, vec3(0.80, 0.52, 0.22) * (0.45 + 0.8 * lit), cover(stud, px));
            col = mix(col, c, cover(rg - scal, px));
            float glass = cover(rg - RI, px);
            if (glass > 0.0) {                                     // each lens is a night of its own
                vec2 q = g * vec2(dw, 1.0); float e = rg / RI;
                vec2 w = q * (1.0 + 0.5 * e * e);                  // it bulges
                float side = dw * 3.0;
                float s = sheet(rot(once(4.0) * dw) * w + side, 0.0062, 0.62, px * 0.9) + 0.9 * sheet(rot(once(7.0) * dw) * w + side + 7.0, 0.0115, 0.6, px);
                float neb = fbm(rot(once(4.0) * dw) * w * 55.0 + side, octaves(4));
                vec3 c2 = vec3(0.003, 0.007, 0.026) + vec3(0.018, 0.045, 0.13) * smoothstep(0.35, 0.8, neb) + vec3(0.09, 0.022, 0.07) * smoothstep(0.58, 0.85, neb);
                c2 += vec3(0.95, 0.96, 1.0) * s * 1.1;
                c2 *= 1.0 - 0.75 * smoothstep(0.80, 1.0, e);
                c2 += PALE * 0.35 * smoothstep(0.0035, 0.0, abs(length(q - vec2(0.0, -0.006)) - 0.0275)) * smoothstep(0.55, 1.0, q.y / 0.03);   // the disc's light along the top of the glass
                c2 += vec3(1.0, 0.45, 0.28) * 0.9 * flick * exp(-dot((q - vec2(0.0 - 0.10 * dw * 0.06, -0.021)) * vec2(1.0, 0.45), (q - vec2(-0.006 * dw, -0.021)) * vec2(1.0, 0.45)) / 0.0000035);   // and the candle in it
                col = mix(col, c2, glass);
            }
        }
    }

    p = whole; px = pxWhole;

    // ---- two quiet things at the edges, standing in the cloud: the horse at its window, and the gold hexagon
    if (p.y < 0.60) {
        float room = 0.5 * uAspect / S, own = 0.205 * mix(0.52, 1.0, smoothstep(0.30, 0.62, room)), out1 = min(0.66, room - 0.56 * own);
        stable(col, (p - vec2(-out1, 0.12 + 0.66 * own)) / own, px / own, flick, hour);
        relic(col, (p - vec2(min(0.67, room - 0.64 * own), 0.12 + 0.61 * own)) / own, px / own, hour);
    }

    // ---- the near banks, over the hem of the robe
    if (p.y < 0.30) {
        lay(col, bank(p, 0.60, 4.6, px, shade * 0.92, glow, thrown));
        lay(col, bank(p, 0.84, 5.2, px, shade * 0.74, glow, thrown));
    }

    // ---- the candle
    float near = length((p - FLAME) * vec2(1.0, 0.85));
    col += vec3(1.0, 0.30, 0.17) * flick * (0.17 * exp(-near * 15.0) + 0.06 * exp(-near * 5.0)) * (0.75 + 0.25 * uNight);
    vec2 c = p - vec2(0.0, 0.092);
    if (abs(c.x) < 0.03 && c.y > -0.09 && c.y < 0.15) {
        float drip = 0.0016 * vnoise(vec2(c.x * 330.0, 2.0)) * smoothstep(-0.03, 0.055, c.y);
        float lipY = 0.0615 + 0.0035 * cos(c.x * 210.0) * 0.6;
        float body = max(abs(c.x) - 0.0150 - drip, max(c.y - lipY, -0.075 - c.y));
        float foot = smoothstep(-0.066, -0.030, c.y + 0.012 * (vnoise(vec2(p.x * 60.0 + 4.0, 3.0 * cos(once(6.0)))) - 0.5));       // it stands in the cloud
        float u = c.x / 0.0166;
        float through = smoothstep(-0.03, 0.065, c.y);             // wax lets the flame's light down into it
        vec3 wax = vec3(0.60, 0.17, 0.19) * (0.42 + 0.58 * sqrt(max(1.0 - u * u, 0.0)));
        wax = mix(wax * 0.55, wax * 1.1 + vec3(0.55, 0.17, 0.10) * flick, through * through);
        col = mix(col, wax, cover(body, px) * foot);
        float wick = max(abs(c.x) - 0.0010, max(c.y - 0.075, 0.060 - c.y));
        col = mix(col, vec3(0.02, 0.008, 0.006), cover(wick, px));
        // the flame leans a little, and never the same way twice in a minute
        float hgt = 0.040 * (0.93 + 0.12 * (flick - 0.86) / 0.14), v = (c.y - 0.0665) / hgt;
        float lean = (0.0030 * sin(once(233.0)) + 0.0016 * sin(once(619.0)) + 0.004 * uWind.x) * v * v;
        float fw = 0.0078 * sqrt(max(v, 0.0)) * (1.0 - v) * 2.1;
        float fd = abs(c.x - lean) - fw;
        if (v > 0.0 && v < 1.0) {
            float inner = clamp(-fd / 0.0066, 0.0, 1.0);
            vec3 f = mix(vec3(1.0, 0.33, 0.10), vec3(1.0, 0.86, 0.56), smoothstep(0.05, 0.6, inner));
            f = mix(vec3(0.16, 0.13, 0.40), f, smoothstep(0.02, 0.26, v));
            col = mix(col, f * (0.95 + 0.25 * flick), cover(fd, 0.0011 + px));
        }
    }
    col += vec3(1.0, 0.50, 0.24) * 0.50 * flick * exp(-near * 62.0);

    // ---- weather, the grain of the canvas, and the frame's quiet corners
    float land = smoothstep(0.50, 0.25, uv.y);
    col = mix(col, fogColor(vec3(0.0, 0.05, 1.0)), uFog * (0.22 + 0.30 * land));
    float brush = vnoise(vec2(at.x * 95.0 + 6.0 * vnoise(at * 9.0), at.y * 420.0)) - 0.5;
    col *= 1.0 + 0.10 * brush;
    vec2 v = (uv - 0.5) * vec2(0.9, 0.8);
    col *= 1.0 - 0.75 * dot(v, v);
    return finish(max(col, 0.0), 1.0, uv);
}
