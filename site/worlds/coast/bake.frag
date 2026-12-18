// The seahorse coast, baked once: how far every point of the sea plane is from the Mandelbrot set
// (outside it), and how deep it lies in it (inside), in a map laid out the way the eye sees:
// azimuth across, the logarithm of distance up. A texel near the eye covers a hand's breadth, one
// at the horizon a headland, so one texture holds the stones underfoot and the far coast alike.
// The eye stands over the seahorse valley and looks out along the chain of spirals.
//
// KEEP IN STEP with world.frag: EYE_C, HEADING, SCALE, PHI, R0, R1, CUT, CUT_ABS.
const vec2 EYE_C = vec2(-0.77903, 0.14525);   // where the eye stands, in the plane of c
const float HEADING = -0.50;                  // radians from +imaginary toward +real
const float SCALE = 0.0075;                   // c-plane units per world unit (the eye's height)
const float PHI = 0.95;                       // half the azimuth the map covers
const float R0 = 1.2, R1 = 320.0;             // nearest and farthest ground distance, world units
const float CUT = 0.010;                      // the shallowest bud that is built, as a fraction of its distance from the eye
const float CUT_ABS = 0.04;                   // and in world units

vec2 coMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 coDiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-20); }
vec2 coSqrt(vec2 z) { float r = length(z); return vec2(sqrt(max(0.5 * (r + z.x), 0.0)), (z.y < 0.0 ? -1.0 : 1.0) * sqrt(max(0.5 * (r - z.x), 0.0))); }

vec4 bake(vec2 uv) {
    float phi = (uv.x * 2.0 - 1.0) * PHI, r = R0 * pow(R1 / R0, uv.y);
    vec2 xz = r * vec2(sin(phi), cos(phi));
    vec2 fwd = vec2(sin(HEADING), cos(HEADING)), right = vec2(fwd.y, -fwd.x);
    vec2 c = EYE_C + SCALE * (xz.x * right + xz.y * fwd);
    float dE = 0.0, dI = 0.0;                                             // distance outside, depth inside (c-plane units)
    // the two great components, exactly: depth from the multiplier of the attracting cycle
    vec2 w = coSqrt(vec2(1.0, 0.0) - 4.0 * c), lam = vec2(1.0, 0.0) - w;
    float rho2 = dot(c + vec2(1.0, 0.0), c + vec2(1.0, 0.0));
    if (dot(lam, lam) < 1.0) dI = (1.0 - dot(lam, lam)) * length(w) * 0.5;
    else if (rho2 < 0.0625) dI = 0.0;                                     // the great disc: world.frag builds it exactly, from its circle
    else {
        vec2 z = vec2(0.0), dz = vec2(0.0);
        float m2 = 0.0;
        bool esc = false;
        for (int i = 0; i < 1000; i++) {
            dz = 2.0 * coMul(z, dz) + vec2(1.0, 0.0);
            z = coMul(z, z) + c;
            m2 = dot(z, z);
            if (m2 > 1.0e6) { esc = true; break; }
        }
        if (esc) dE = sqrt(m2 / dot(dz, dz)) * 0.5 * log(m2);             // the distance estimate
        else {
            // inside a bud: find the cycle's period, polish a point of it by Newton, and take the
            // interior distance estimate from the derivatives around the cycle
            vec2 z0 = z; int p = 0;
            for (int k = 1; k <= 128; k++) { z = coMul(z, z) + c; if (dot(z - z0, z - z0) < 1.0e-6) { p = k; break; } }
            if (p > 0) {
                vec2 wz = z0;
                for (int it = 0; it < 3; it++) {
                    vec2 zz = wz, d1 = vec2(1.0, 0.0);
                    for (int k = 0; k < 128; k++) { if (k >= p) break; d1 = 2.0 * coMul(zz, d1); zz = coMul(zz, zz) + c; }
                    wz -= coDiv(zz - wz, d1 - vec2(1.0, 0.0));
                }
                vec2 zz = wz, d_z = vec2(1.0, 0.0), d_c = vec2(0.0), d_zz = vec2(0.0), d_cz = vec2(0.0);
                for (int k = 0; k < 128; k++) {
                    if (k >= p) break;
                    d_cz = 2.0 * (coMul(zz, d_cz) + coMul(d_z, d_c));
                    d_zz = 2.0 * (coMul(d_z, d_z) + coMul(zz, d_zz));
                    d_c = 2.0 * coMul(zz, d_c) + vec2(1.0, 0.0);
                    d_z = 2.0 * coMul(zz, d_z);
                    zz = coMul(zz, zz) + c;
                }
                float a = dot(d_z, d_z);
                if (a < 1.0) dI = (1.0 - a) / max(length(d_cz + coDiv(coMul(d_zz, d_c), vec2(1.0, 0.0) - d_z)), 1e-9);
                if (!(dI >= 0.0 && dI < 0.3)) dI = 0.0;
                // An estimate can lie where the cycle is all but neutral. A true one promises that a
                // disc a quarter its size is inside the set: ask four points of that disc.
                if (dI > 0.0) {
                    for (int q = 0; q < 4; q++) {
                        vec2 cq = c + 0.22 * dI * (q == 0 ? vec2(1.0, 0.0) : q == 1 ? vec2(-1.0, 0.0) : q == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
                        vec2 zq = vec2(0.0); bool out2 = false;
                        for (int i = 0; i < 600; i++) { zq = coMul(zq, zq) + cq; if (dot(zq, zq) > 16.0) { out2 = true; break; } }
                        if (out2) { dI = 0.0; break; }
                    }
                }
            }
        }
    }
    // both as fractions of the distance from the eye, square-rooted: fine near zero, where the shore is
    float k = 1.0 / (SCALE * r);
    if (dI * k < CUT || dI < CUT_ABS * SCALE) dI = 0.0;                   // a bud too small for the map to hold, or to be worth a dome, is not built
    // the third channel only says "a dome stands here": its coarse mips tell a ray how far it may stride
    return vec4(sqrt(clamp(dE * k, 0.0, 1.0)), sqrt(clamp(dI * k, 0.0, 1.0)), dI > 0.0 ? 1.0 : 0.0, 1.0);
}
