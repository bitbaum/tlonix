// Neuron forest, the bake: four trees grown once per day, as a distance field.
// Each tree is a neuron: a soma at the foot, basal dendrites creeping out as roots, an apical trunk,
// and an arbor that forks by the rules dendrites follow: at every fork the cross-section is shared
// (da Vinci's rule: the two children's areas sum to the parent's), the thinner child turns away more,
// branches wander, and each path has a length it may not exceed. The tree is walked depth-first with
// a small stack; a subtree is skipped when the pixel is farther away than the subtree can reach.
//
// Output, per texel of a 2x2 atlas (one tree per quarter):
//   r  distance to the nearest branch's centre line, as a fraction of RANGE (0..1)
//   g  that branch's radius, as a fraction of RMAX
//   b  arc length from the soma to the nearest point, as a fraction of ARCMAX: signals travel along it
//   a  the identity of the path the point lies on (a path runs from a fork to a tip), 0..1
//
// Every choice the tree makes comes from xh(): integer arithmetic only, so it is the same on every
// GPU and the site and the desktop grow the same forest on the same day. (A float hash fed with
// float sums differs in its last bits between GL implementations, and a tree is a chaotic thing: one
// bit at the trunk is another crown.) Path ids are whole numbers below 4096 for the same reason.
float xh(float a, float b, float c) {
    uint x = uint(a) * 0x9E3779B1u + uint(b) * 0x85EBCA77u + uint(c) * 0xC2B2AE3Du;
    x ^= x >> 15; x *= 0x2C1B3C6Du; x ^= x >> 12; x *= 0x297A2D39u; x ^= x >> 15;
    return float(x >> 8) * (1.0 / 16777216.0);
}

const float RANGE = 0.06, RMAX = 0.03, ARCMAX = 1.6;
const float RMIN = 0.0011;                    // the finest twig: about one texel
const int STACK = 28;

vec4 bake(vec2 uv) {
    vec2 g = uv * 2.0, cell = floor(g), p = fract(g);
    float tree = cell.x + 2.0 * cell.y;
    float ts = (tree + 4.0 * floor(uSeed * 4096.0)) * 16.0;      // a whole number: the tree and the day; the low four bits are left for a salt
    // species: how tall the trunk is before the arbor opens, and how lopsided the forks are
    float tall = tree < 0.5 ? 0.44 : tree < 1.5 ? 0.2 : tree < 2.5 ? 0.52 : 0.14;
    float lean = (xh(1.0, 0.0, ts) - 0.5) * 0.25;

    // node: start (xy), heading (radians from straight up, + to the right), cross-section area
    vec4 sA[STACK];
    // node: arc so far, path id, remaining length this path may run, kind (0 arbor, 1 root) + generation/64
    vec4 sB[STACK];
    int sp = 0;
    vec2 foot = vec2(0.5, 0.085);
    float A0 = 0.021 * 0.021 * (0.8 + 0.4 * xh(2.0, 0.0, ts));
    sA[0] = vec4(foot, lean, A0);                    sB[0] = vec4(0.0, 123.0, 0.78, 0.0);
    sA[1] = vec4(foot + vec2(0.0, 0.01), 1.9, A0 * 0.2);      sB[1] = vec4(0.0, 1270.0, 0.1, 1000.0);
    sA[2] = vec4(foot + vec2(0.0, 0.01), -1.95, A0 * 0.2);    sB[2] = vec4(0.0, 2335.0, 0.11, 1000.0);
    sA[3] = vec4(foot, 2.5, A0 * 0.1);                        sB[3] = vec4(0.0, 2990.0, 0.07, 1000.0);
    sA[4] = vec4(foot, -2.4, A0 * 0.1);                       sB[4] = vec4(0.0, 3727.0, 0.08, 1000.0);
    sp = 5;

    float best = 1e9, bD = RANGE, bR = 0.0, bArc = 0.0, bId = 0.0;
    for (int it = 0; it < 5000; it++) {
        if (sp <= 0) break;
        sp--;
        vec4 a = sA[sp], b = sB[sp];
        vec2 pos = a.xy; float ang = a.z, area = a.w;
        float arc = b.x, id = b.y, left = b.z;
        float root = b.w >= 1000.0 ? 1.0 : 0.0, gen = b.w - 1000.0 * root;
        float r = min(sqrt(area), RMIN * 0.8 + left * 0.035);
        // nothing below this node can come nearer than what we already have: skip the whole subtree
        if (length(p - pos) - left - r > min(best + RMAX, RANGE)) continue;
        float h = xh(id, gen, ts);
        float trunkish = root < 0.5 ? smoothstep(tall, tall * 0.6, arc) : 0.0;        // still climbing the trunk
        // the length of this stretch, to the next fork: long on the trunk, long and thin at the tips
        float len = mix(0.05, 0.085, h) * mix(1.0, 1.9, trunkish) * (0.8 + 0.5 * smoothstep(0.004, RMIN, r));
        if (root > 0.5) len *= 1.1;
        len = min(len, left);
        float rEnd = min(r * mix(0.97, 0.985, trunkish), RMIN * 0.8 + (left - len) * 0.035);
        // walk it in six bends; the curvature drifts from one value to another, so limbs curve rather than kink
        vec2 q = pos; float th = ang;
        float k0 = xh(id, gen, ts + 1.0) - 0.5, k1 = xh(id, gen, ts + 2.0) - 0.5;
        float bendy = mix(0.5, 0.1, trunkish) * (root > 0.5 ? 0.6 : 1.0) * (0.3 + 0.9 * smoothstep(0.007, RMIN, r));   // thick limbs hold their line, twigs wander
        for (int k = 0; k < 6; k++) {
            float fk = float(k);
            th += mix(k0, k1, fk / 5.0) * bendy;
            if (root < 0.5) {
                float out2 = sign(q.x - 0.5 + 0.0001) * mix(1.05, 0.5, smoothstep(0.3, 0.95, q.y));   // out, then up
                th += (out2 - th) * 0.05 * (1.0 - trunkish);
                th += (lean - th) * 0.18 * trunkish;
                // stay inside the quarter: turn back from its edges, bow under its top
                th -= 0.4 * smoothstep(0.84, 0.97, q.x) * step(0.0, th) - 0.4 * smoothstep(0.16, 0.03, q.x) * step(th, 0.0);
                th += sign(th + 0.001) * 0.33 * smoothstep(0.8, 0.95, q.y);
            } else {
                th += (sign(th) * 1.52 - th) * 0.16;                                                   // roots settle along the ground
            }
            vec2 d = vec2(sin(th), cos(th));
            vec2 n = q + d * (len / 6.0);
            if (root > 0.5) n.y = max(n.y, 0.03 + 0.015 * xh(id, fk, ts + 3.0));
            vec2 pa = p - q, ba = n - q;
            float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
            float dist = length(pa - ba * t);
            float rad = mix(r, rEnd, (fk + t) / 6.0);
            if (dist - rad < best) { best = dist - rad; bD = dist; bR = rad; bArc = arc + len * (fk + t) / 6.0; bId = id; }
            q = n;
        }
        float arc2 = arc + len, left2 = left - len;
        if (left2 <= 0.004 || q.x < 0.02 || q.x > 0.98 || q.y > 0.985) continue;
        float area2 = rEnd * rEnd;
        if (rEnd <= RMIN * 1.05 || sp > STACK - 3 || (root > 0.5 && gen >= 2.0)) {
            // a terminal dendrite: one unforked thread to the end of its length
            if (left2 > 0.01 && rEnd > RMIN * 0.7) { sA[sp] = vec4(q, th, area2 * 0.8); sB[sp] = vec4(arc2, id, min(left2, 0.11 * h + 0.03), gen + 1.0 + 1000.0 * root); sp++; }
            continue;
        }
        // fork. On the trunk one child carries on and the other is a lateral; in the arbor they are nearer to equals.
        float h2 = xh(id, gen, ts + 4.0), h3 = xh(id, gen, ts + 5.0);
        float share = mix(mix(0.5, 0.74, h2), mix(0.84, 0.92, h2), trunkish);
        if (tree > 2.5 && gen < 0.5 && root < 0.5) share = 0.56;
        float open = mix(0.75, 1.35, h3) * mix(1.0, 0.9, trunkish);
        float side = xh(id, gen, ts + 6.0) < 0.5 ? -1.0 : 1.0;
        if (trunkish > 0.5) side = mod(gen, 2.0) < 0.5 ? -1.0 : 1.0;                                  // laterals alternate up the trunk
        float lateralLeft = min(left2, mix(0.3, 0.27, trunkish) * (0.7 + 0.6 * h3) + 0.22 * (1.0 - share));
        float newId = 1.0 + floor(xh(id, gen, ts + 7.0) * 4094.0);
        // Rall's rule, loosened: r^2.3 is shared, so the children together are a little thicker than the parent
        float rl = rEnd * pow(1.0 - share, 1.0 / 2.3), rm = rEnd * pow(share, 1.0 / 2.3);
        lateralLeft = min(lateralLeft, 0.1 + 4.2 * sqrt(rl) * (0.7 + 0.6 * h3));
        sA[sp] = vec4(q, th + side * open * share, rl * rl);          sB[sp] = vec4(arc2, newId, lateralLeft, gen + 1.0 + 1000.0 * root); sp++;
        sA[sp] = vec4(q, th - side * open * (1.0 - share), rm * rm);  sB[sp] = vec4(arc2, id, left2, gen + 1.0 + 1000.0 * root); sp++;
    }
    // the soma: a swelling at the foot
    vec2 sd = (p - foot + vec2(0.0, 0.004)) / vec2(0.034, 0.03);
    float soma = (length(sd) - 1.0) * 0.03;
    if (soma < best) { bD = max(soma + 0.03, 0.0); bR = 0.03; bArc = 0.0; bId = 123.0; }
    return vec4(clamp(bD / RANGE, 0.0, 1.0), clamp(bR / RMAX, 0.0, 1.0), clamp(bArc / ARCMAX, 0.0, 1.0), bId / 4096.0);
}
