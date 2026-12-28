// The lit doorway. A terrace of brick houses with pale stone at every corner, seen from across the road:
// one white door stands in the light of its porch, a pale van is parked before it, a road cone at the
// kerb, and near us the trunk of a tree. Everything is a flat plane at its own distance, as a painter
// sets a street down: the road, what stands at the kerb, the garden walls, the fronts, the roofs.
#include <noise>
#include <sdf>
#include <light>
#include <post>

const float EYE = 1.6, ZT = 5.5, ZV = 17.7, ZC = 18.5, ZK = 19.0, ZL = 20.3, ZW = 22.6, ZF = 26.0, ZR = 31.0;
const float HW = 7.6, DX = 4.0, UB = 4.75, EAVES = 8.0, RIDGE = 11.0, AIR = 0.0016;
const vec3 SODIUM = vec3(1.5, 0.8, 0.28), PORCH = vec3(1.25, 1.1, 0.84);
const vec3 BRICK = vec3(0.47, 0.33, 0.18), STONE = vec3(0.68, 0.61, 0.45), PAINT = vec3(0.8, 0.78, 0.72);
const vec3 SNOW = vec3(0.8, 0.83, 0.88);
const vec3 LAMP1 = vec3(DX - 14.45, 5.5, ZL), OURS = vec3(DX + 1.0, 7.5, 6.8), DOORLIGHT = vec3(DX + 1.1, 2.95, ZF - 0.4);

float evening() { return smoothstep(4.0, -5.0, uSunElev); }
float cov(float d, float px) { return clamp(0.5 - d / px, 0.0, 1.0); }
// in a tall frame the door and the van come to the middle
float shiftX() { return mix(5.6, 0.0, smoothstep(0.75, 1.3, uAspect)); }

// ---- the light of the street itself ----------------------------------------------------------------
float spot(vec3 p, vec3 n, vec3 at, float power) { vec3 l = at - p; float d2 = dot(l, l); return power * max(dot(n, l) * inversesqrt(d2) + 0.1, 0.0) / (4.0 + d2); }
vec3 street(vec3 p, vec3 n) {
    float e = evening();
    if (e <= 0.0) return vec3(0.0);
    vec3 s = SODIUM * (spot(p, n, LAMP1, 40.0) + spot(p, n, OURS, 80.0));      // one across the road, one over our heads
    s += PORCH * spot(p, n, DOORLIGHT, 7.0) * smoothstep(ZF, ZF - 1.0, p.z);
    return s * e;
}
vec3 shade(vec3 alb, vec3 n, vec3 p, float sh, float ao) {
    return alb * (skyLight(n) * 1.1 * ao + uKeyColor * max(dot(n, uKeyDir), 0.0) * sh + street(p, n) * mix(ao, 1.0, 0.4));
}
// a ledge that stands `depth` out of the wall throws its shadow this far below itself
float ledge(float below, float depth, float ky, float px) { return below > 0.0 ? cov(below - depth * ky, px * 2.0) : 0.0; }

// ---- a house front ---------------------------------------------------------------------------------
// The houses stand in pairs, mirrored, so two doors meet at one party wall and two bays at the next.
// u: metres from the wall where the doors meet. id: which house. side: -1 the left of a pair, 1 the right.
float house(float x, out float id, out float side) {
    float xr = x - DX, cell = floor(xr / (2.0 * HW) + 0.5), lx = xr - 2.0 * HW * cell;
    side = lx < 0.0 ? -1.0 : 1.0; id = cell * 2.0 + step(0.0, lx);
    return abs(lx);
}
// how high the front stands at u: the eaves, and a gable over the bay
float crest(float u) { return EAVES + max(0.0, (1.9 - abs(u - UB)) * 1.25); }

// One sash window. key 0..1 says what is behind the glass: a lit blind, a drawn blind, or a dark room;
// lamp is a light somebody has just switched on in there.
void sash(vec2 q, vec2 c, vec2 b, float px, float key, float lamp, vec3 refl, inout vec3 alb, inout vec3 add) {
    vec2 r = q - c; float d = sdBox(r, b), k = cov(d, px);
    if (k <= 0.0) return;
    float frame = max(cov(-d - 0.07, px), max(cov(abs(r.y) - 0.035, px), cov(abs(r.x) - 0.02, px) * step(0.3, b.x)));
    frame = max(frame, 1.0 - cov(d + 0.07, px));
    float v = (r.y + b.y) / (2.0 * b.y), e = evening();
    float hem = 0.13 + 0.03 * abs(sin(q.x * 16.0)), blind = step(key, 0.5) * smoothstep(hem - 0.01, hem + 0.01, v);
    float lit = step(key, 0.3) * e, drape = smoothstep(0.55, 0.7, abs(r.x) / b.x) * (1.0 - blind);
    vec3 g = mix(vec3(0.025), vec3(0.5, 0.45, 0.36), blind * 0.8);
    g = mix(g, vec3(0.22, 0.2, 0.17), drape * 0.8);
    float weave = 0.82 + 0.3 * vnoise(q * vec2(3.0, 9.0) + key * 40.0);
    vec3 glow = vec3(0.95, 0.55, 0.17) * 0.62 * weave * blind * lit;
    glow += vec3(1.0, 0.9, 0.68) * 0.9 * lit * step(key, 0.5) * smoothstep(0.02, 0.05, v) * (1.0 - blind) * (0.6 + 0.4 * abs(sin(q.x * 16.0)));
    glow += vec3(1.0, 0.66, 0.3) * lamp * e * (1.0 - blind) * (0.2 + 0.4 * drape + 0.35 * exp(-dot(r, r) * 2.0));
    alb = mix(alb, mix(g, PAINT, frame), k);
    add = mix(add, (glow + refl) * (1.0 - frame), k);
}

// The colour of the front at (x, y), with what glows there (add), what the key light is worth (sh) and how open it is (ao).
vec3 front(vec2 q, float px, vec3 refl, out vec3 add, out float sh, out float ao) {
    float id, side, u = house(q.x, id, side), y = q.y, e = evening();
    add = vec3(0.0); sh = 1.0; ao = 1.0;
    float kz = max(-uKeyDir.z, 0.3), ku = uKeyDir.x / kz * side, ky = max(uKeyDir.y, 0.0) / kz;
    // brick, laid in courses, weathered from the eaves down
    vec2 bq = q / vec2(0.225, 0.075); float row = floor(bq.y); bq.x += 0.5 * mod(row, 2.0);
    float near = smoothstep(0.09, 0.015, px), tone = mix(0.5, hash12(vec2(floor(bq.x), row)), near);
    vec3 alb = BRICK * (0.84 + 0.3 * tone) * (0.86 + 0.28 * fbm(q * 0.33, 4));
    alb *= 1.0 - 0.3 * smoothstep(0.5, 0.82, fbm(vec2(q.x * 2.1, y * 0.2) + 5.0, 4));
    vec3 stone = STONE * (0.88 + 0.22 * fbm(q * 1.7 + 9.0, 3));
    float k;
    // the foot of the wall, the band between the floors with its row of teeth, the cornice with its own
    alb = mix(alb, stone * 0.72, cov(y - 0.5, px));
    alb = mix(alb, stone, cov(abs(y - 3.68) - 0.1, px));
    alb = mix(alb, stone, cov(max(abs(y - 3.5) - 0.06, abs(mod(q.x, 0.26) - 0.13) - 0.065), px));
    sh *= 1.0 - 0.6 * ledge(3.58 - y, 0.16, ky, px);
    alb = mix(alb, stone, cov(abs(y - 7.75) - 0.25, px));
    alb = mix(alb, stone, cov(max(abs(y - 7.36) - 0.09, abs(mod(q.x, 0.34) - 0.17) - 0.09), px));
    sh *= 1.0 - 0.65 * ledge(7.5 - y, 0.42, ky, px);
    ao *= 1.0 - 0.3 * smoothstep(0.9, 0.0, 7.5 - y) * step(y, 7.5);
    // the gable: a pale board along each slope, and one small window under the point
    float top = crest(u), slope = (top - y) * 0.62;
    if (y > EAVES) { alb = mix(alb, stone, cov(slope - 0.17, px)); ao = 1.0; }
    sash(q, vec2(q.x - (u - UB), 8.72), vec2(0.36, 0.52), px, hash12(vec2(id, 5.0)) * 0.7 + 0.3, 0.0, refl, alb, add);
    // the rain pipe at the wall the bays share
    alb = mix(alb, vec3(0.05), cov(abs(u - HW + 0.1) - 0.045, px) * step(y, EAVES));

    // upstairs: one window over the door, a pair over the bay, each in stone with its blocks long and short
    for (int i = 0; i < 2; i++) {
        float cu = i == 0 ? 1.1 : UB, hw = i == 0 ? 0.52 : 1.3, du = abs(u - cu) - hw - 0.2, dy = abs(y - 5.65) - 1.3;
        float tooth = fract(y / 0.62) < 0.5 ? 0.3 : 0.13;
        alb = mix(alb, stone, cov(max(du - tooth, dy), px));
        alb = mix(alb, stone * 1.06, cov(max(abs(u - cu) - hw - 0.42, abs(y - 4.3) - 0.08), px));
        sh *= 1.0 - 0.55 * ledge(4.22 - y, 0.14, ky, px) * step(abs(u - cu), hw + 0.42);
        sh *= 1.0 - 0.5 * ledge(6.95 - y, 0.1, ky, px) * step(abs(u - cu), hw) * step(5.6, y);
    }
    float xo = q.x - u * side;                                                  // world x of this house's door wall
    float key1 = hash12(vec2(id, 1.0)), key2 = hash12(vec2(id, 2.0)), key3 = hash12(vec2(id, 3.0)), lamp = 0.0;
    if (id == 0.0) { key1 = 0.1; key2 = 0.2; key3 = 0.15; }                      // the neighbours are in, behind their blinds
    if (id == 1.0) { key1 = 0.4; key2 = 0.9; key3 = 0.8;                         // and here somebody goes upstairs for a while
        lamp = smoothstep(700.0, 745.0, uTime) * (1.0 - smoothstep(2450.0, 2495.0, uTime)); }
    sash(q, vec2(xo + 1.1 * side, 5.65), vec2(0.52, 1.1), px, key1, 0.0, refl, alb, add);
    sash(q, vec2(xo + (UB - 0.68) * side, 5.65), vec2(0.52, 1.1), px, key2, lamp, refl, alb, add);
    sash(q, vec2(xo + (UB + 0.68) * side, 5.65), vec2(0.52, 1.1), px, key2, lamp, refl, alb, add);

    // the bay: stone, three windows, a small slate roof of its own, and the shadow it throws along the wall
    float bx = abs(u - UB), hb = 1.75;
    if (y < 4.0) {
        float lean = cov(max(bx - hb - 0.12 + (y - 3.5) * 0.55, abs(y - 3.74) - 0.24), px);
        float body = cov(max(bx - hb, y - 3.5), px);
        float past = (u - UB) * sign(ku) < 0.0 ? bx - hb : -1.0;
        sh *= 1.0 - 0.6 * step(0.0, past) * cov(past - 0.9 * abs(ku), px * 2.0) * step(y, 3.5);
        alb = mix(alb, stone, body);
        alb = mix(alb, mix(vec3(0.15, 0.15, 0.17), SNOW, uSnowCover * 0.9), lean);
        if (body > 0.0) {
            float canted = step(1.15, bx), toward = sign(u - UB) * side;
            float turn = max(dot(normalize(vec3(toward * 0.7, 0.0, -0.7)), uKeyDir), 0.0) / max(-uKeyDir.z, 0.08);
            sh = mix(sh, sh * clamp(turn, 0.0, 1.5), canted * body);
            ao *= 1.0 - 0.18 * canted * body;
            sh *= 1.0 - 0.5 * ledge(3.42 - y, 0.2, ky, px);
            sash(q, vec2(xo + UB * side, 2.1), vec2(0.66, 0.95), px, key3, 0.0, refl, alb, add);
            sash(q, vec2(xo + (UB - 1.45) * side, 2.1), vec2(0.2, 0.95), px, key3, 0.0, refl, alb, add);
            sash(q, vec2(xo + (UB + 1.45) * side, 2.1), vec2(0.2, 0.95), px, key3, 0.0, refl, alb, add);
            alb = mix(alb, stone * 1.06, cov(max(bx - hb - 0.06, abs(y - 1.06) - 0.07), px));
        }
    }

    // the door: three steps, a stone frame, a light over it; one of them is white, and lit
    float dxu = abs(u - 1.1);
    if (dxu < 1.2 && y < 3.7) {
        alb = mix(alb, stone, cov(max(dxu - 0.84, y - 3.34), px));
        alb = mix(alb, stone * 1.05, cov(max(dxu - 0.98, abs(y - 3.42) - 0.08), px));
        float steps = cov(max(dxu - 0.98, y - 0.5), px);
        alb = mix(alb, stone * (0.92 - 0.3 * cov(abs(fract(y / 0.167) - 0.5) - 0.42, px / 0.167)), steps);
        float open = cov(max(dxu - 0.56, max(0.5 - y, y - 3.05)), px);
        if (open > 0.0) {
            bool mine = id == 1.0; float h = hash11(id + 7.0);
            vec3 leaf = mine ? PAINT : id == 0.0 ? vec3(0.05, 0.09, 0.2) : h < 0.5 ? vec3(0.04, 0.05, 0.075) : vec3(0.1, 0.045, 0.03);
            vec2 pr = vec2(abs(u - 1.1) - 0.26, y < 1.42 ? y - 0.98 : y - 2.0);
            float groove = cov(abs(sdBox(pr, vec2(0.17, y < 1.42 ? 0.3 : 0.44))) - 0.014, px);
            leaf *= 1.0 - 0.3 * groove;
            leaf = mix(leaf, vec3(0.3, 0.25, 0.12), cov(max(abs(u - 1.1) - 0.11, abs(y - 1.5) - 0.022), px));
            float fan = cov(abs(y - 2.84) - 0.17, px), bar = cov(abs(y - 2.63) - 0.045, px);
            vec3 inside = mix(leaf, vec3(0.03), fan); inside = mix(inside, PAINT * 0.9, bar);
            alb = mix(alb, inside, open);
            sh = mix(sh, sh * 0.25, open); ao = mix(ao, 0.75, open);
            vec3 own = vec3(0.0);
            if (mine) own = leaf * (1.0 - fan) * PORCH * (0.35 + 2.3 * exp(-(2.6 - y) * 0.75)) + fan * vec3(1.3, 1.2, 0.98) * 1.7;
            else own = fan * (h < 0.45 || id == 0.0 ? vec3(0.9, 0.52, 0.18) * 0.3 : vec3(0.0)) + fan * refl;
            add = mix(add, own * e, open);
        }
        // the light spills onto the frame and the steps
        if (id == 1.0) add += alb * PORCH * e * (1.0 - open) * 0.9 * exp(-max(dxu - 0.56, 0.0) * 3.2) * exp(-max(y - 3.05, 0.0) * 2.5) * (0.35 + 0.65 * smoothstep(0.0, 1.2, y));
    }
    // snow lies on what faces up: the sills and the band
    alb = mix(alb, SNOW, uSnowCover * 0.85 * max(cov(abs(y - 3.82) - 0.045, px), cov(abs(y - 4.42) - 0.045, px) * step(min(abs(u - 1.1) - 0.94, abs(u - UB) - 1.72), 0.0)));
    return alb;
}
// The whole front as a ray meets it: lit, with its glow. a is how much of the pixel it covers.
vec4 terrace(vec3 ro, vec3 rd) {
    float t = (ZF - ro.z) / rd.z; vec3 p = ro + rd * t;
    float id, side, u = house(p.x, id, side), px = pixelCone(t), a = cov(p.y - crest(u), px) * step(0.0, p.y);
    if (a <= 0.0) return vec4(0.0);
    vec3 refl = skyColor(normalize(vec3(rd.x, abs(rd.y) + 0.06, -rd.z))) * 0.1, add; float sh, ao;
    vec3 alb = front(p.xy, px, refl, add, sh, ao);
    ao *= 0.72 + 0.28 * smoothstep(0.0, 1.6, p.y);
    return vec4(aerial(shade(alb, vec3(0.0, 0.0, -1.0), p, sh, ao) + add, rd, t, AIR), a);
}

// ---- behind the fronts: slate, and the stacks ----------------------------------------------------------
vec4 roof(vec3 ro, vec3 rd) {
    float s = (RIDGE - EAVES) / (ZR - ZF), den = rd.y - s * rd.z;
    if (den > -1e-5) return vec4(0.0);
    float t = (EAVES - s * ZF - ro.y + s * ro.z) / den; vec3 p = ro + rd * t;
    float px = pixelCone(t), a = cov((p.z - ZR) * s, px) * step(ZF - 0.5, p.z);
    if (a <= 0.0) return vec4(0.0);
    float along = (p.z - ZF) * 1.17, course = fract(along / 0.27);
    vec3 alb = vec3(0.17, 0.17, 0.19) * (0.8 + 0.4 * hash12(vec2(floor(p.x / 0.3 + 0.5 * mod(floor(along / 0.27), 2.0)), floor(along / 0.27))) * smoothstep(0.12, 0.02, px));
    alb *= 0.85 + 0.3 * fbm(p.xz * 0.4, 3) - 0.12 * smoothstep(0.7, 1.0, course) * smoothstep(0.1, 0.03, px);
    alb = mix(alb, vec3(0.24, 0.13, 0.08), cov(RIDGE - 0.16 - p.y, px));           // the ridge tiles
    alb = mix(alb, SNOW, uSnowCover * 0.92 * smoothstep(0.25, 0.6, fbm(p.xz * 0.6 + 3.0, 3) + uSnowCover * 0.5));
    vec3 n = normalize(vec3(0.0, 1.0, -s));
    return vec4(aerial(shade(alb, n, p, 1.0, 1.0), rd, t, AIR), a);
}
vec4 stacks(vec3 ro, vec3 rd) {
    float t = (ZR + 0.2 - ro.z) / rd.z; vec3 p = ro + rd * t; float px = pixelCone(t);
    if (p.y < RIDGE - 0.4 || p.y > 13.4) return vec4(0.0);
    float cell = floor((p.x - DX) / HW + 0.5), xs = p.x - DX - HW * cell, wide = mod(cell, 2.0) < 0.5 ? 0.86 : 0.5;
    float body = cov(max(abs(xs) - wide, p.y - 12.5), px), cap = cov(max(abs(xs) - wide - 0.08, abs(p.y - 12.58) - 0.12), px);
    float pots = cov(max(max(abs(mod(xs + 0.21, 0.42) - 0.21) - 0.1, abs(xs) - wide + 0.04), abs(p.y - 12.95) - 0.27), px);
    float a = max(body, max(cap, pots));
    if (a <= 0.0) return vec4(0.0);
    vec3 alb = BRICK * 0.8 * (0.8 + 0.35 * fbm(p.xy * 0.9, 3));
    alb = mix(alb, vec3(0.4, 0.21, 0.12), pots * (1.0 - body)); alb = mix(alb, STONE * 0.85, cap);
    alb = mix(alb, SNOW, uSnowCover * 0.8 * cov(abs(p.y - 12.7) - 0.04, px) * cap);
    return vec4(aerial(shade(alb, vec3(0.0, 0.0, -1.0), p, 1.0, 0.9), rd, t, AIR), a);
}
// one fire is lit: its smoke leans with the wind and turns slowly on itself
vec4 smoke(vec3 ro, vec3 rd) {
    float t = (ZR + 0.3 - ro.z) / rd.z; vec3 p = ro + rd * t;
    float h = p.y - 13.2;
    if (h < 0.0 || h > 9.0) return vec4(0.0);
    float th = uTime * 6.2831853 / 600.0, x = p.x - DX + 0.3 - uWind.x * (1.2 * h + 0.12 * h * h) - 0.25 * sin(h * 0.9 + th);
    float wide = 0.16 + 0.3 * h, dens = exp(-x * x / (wide * wide)) * exp(-h * 0.33) * smoothstep(0.0, 0.5, h);
    dens *= 0.35 + 0.9 * fbm(vec2(x, h) * vec2(1.3, 0.7) + 1.5 * vec2(cos(th), sin(th)), 4);
    vec3 col = (uAmbient * 0.9 + uKeyColor * 0.12 + SODIUM * 0.02 * evening()) * vec3(0.8, 0.78, 0.76);
    return vec4(col, clamp(dens * 0.42, 0.0, 0.5));
}

// ---- before the houses: the garden walls, the lamp --------------------------------------------------------
vec4 gardens(vec3 ro, vec3 rd) {
    float t = (ZW - ro.z) / rd.z; vec3 p = ro + rd * t; float y = p.y, px = pixelCone(t);
    if (y > 1.95 || y < 0.0) return vec4(0.0);
    float id, side, u = house(p.x, id, side);
    float pu = min(abs(u - 0.3), abs(u - 1.9));
    float pier = cov(max(pu - 0.17, y - 1.35), px), capk = cov(max(pu - 0.22, abs(y - 1.41) - 0.06), px);
    float ball = cov(length(vec2(pu, y - 1.64)) - 0.16, px);
    float low = max(cov(max(u - 0.13, y - 0.95), px), cov(max(2.07 - u, y - 0.55), px));
    bool hedged = side < 0.0;
    float green = hedged ? cov(max(2.12 - u, y - 1.24 - 0.1 * vnoise(vec2(p.x * 3.0, 2.0))), px) * step(0.5, y) : 0.0;
    float rail = hedged ? 0.0 : step(2.07, u) * step(0.55, y) * max(cov(abs(mod(u, 0.14) - 0.07) - 0.011 - 0.012 * smoothstep(1.24, 1.3, y), px) * step(y, 1.36), cov(abs(y - 1.26) - 0.02, px));
    float a = max(max(pier, max(capk, ball)), max(low, max(green, rail)));
    if (a <= 0.0) return vec4(0.0);
    vec3 alb = vec3(0.5, 0.39, 0.22) * (0.78 + 0.4 * fbm(p.xy * 1.6, 3));
    alb = mix(alb, BRICK * 0.9 * (0.8 + 0.4 * fbm(p.xy * 1.3 + 4.0, 3)), low * (1.0 - pier));
    alb = mix(alb, vec3(0.028), rail * (1.0 - low));
    alb = mix(alb, vec3(0.085, 0.1, 0.05) * (0.5 + 1.1 * fbm(p.xy * 5.0, 4)), green * (1.0 - pier));
    alb = mix(alb, STONE, max(capk, ball));
    float topk = max(cov(abs(y - 1.49) - 0.035, px) * capk, hedged ? cov(abs(y - 1.26) - 0.07, px) * green : cov(abs(y - 0.57) - 0.03, px) * low);
    alb = mix(alb, SNOW, uSnowCover * 0.85 * topk);
    vec3 n = normalize(vec3(0.0, ball * (y - 1.64) * 5.0 + 0.1, -1.0));
    float ao = 0.6 + 0.4 * smoothstep(0.0, 0.8, y);
    return vec4(aerial(shade(alb, n, p, 1.0, ao), rd, t, AIR), a);
}
vec4 lamp(vec3 ro, vec3 rd) {
    float t = (ZL - ro.z) / rd.z; vec3 p = ro + rd * t; vec2 q = p.xy - vec2(LAMP1.x - 0.55, 0.0); float px = pixelCone(t);
    if (abs(q.x) > 1.2 || q.y > 6.0 || q.y < 0.0) return vec4(0.0);
    float post = cov(max(abs(q.x) - 0.05 - 0.03 * smoothstep(1.2, 0.9, q.y), q.y - 5.9), px);
    float arm = cov(sdSegment(q, vec2(0.0, 5.8), vec2(0.55, 5.74)) - 0.028, px);
    float globe = cov(length(q - vec2(0.55, 5.5)) - 0.2, px), a = max(post, max(arm, globe));
    if (a <= 0.0) return vec4(0.0);
    vec3 col = shade(vec3(0.05, 0.055, 0.05), vec3(0.0, 0.0, -1.0), p, 1.0, 1.0);
    col = mix(col, shade(vec3(0.72, 0.7, 0.64), vec3(0.0, 0.3, -0.95), p, 1.0, 1.0) * (1.0 - evening()) + SODIUM * 2.4 * evening(), globe);
    return vec4(aerial(col, rd, t, AIR), a);
}

// ---- at the kerb: a van, a cone ------------------------------------------------------------------------------
vec4 van(vec3 ro, vec3 rd) {
    float t = (ZV - ro.z) / rd.z; vec3 p = ro + rd * t; vec2 q = p.xy - vec2(DX + 1.3, 0.0); float px = pixelCone(t);
    if (q.x < -0.3 || q.x > 4.6 || q.y > 2.3 || q.y < 0.0) return vec4(0.0);
    vec2 w = vec2(abs(q.x - 2.15) - 1.3, q.y - 0.34);                          // the two wheels, as one
    float body = sdBox(q - vec2(2.15, 1.18), vec2(1.8, 0.45)) - 0.34;
    body = max(body, 0.42 - length(w)); body = max(body, 0.36 - q.y);
    float lid = sdBox(q - vec2(2.45, 1.99), vec2(1.45, 0.045)) - 0.05;
    float bump = sdBox(vec2(abs(q.x - 2.15) - 2.17, q.y - 0.52), vec2(0.045, 0.065)) - 0.02;
    float tyre = length(w) - 0.34, shell = min(body, min(lid, bump)), a = cov(min(shell, tyre), px);
    if (a <= 0.0) return vec4(0.0);
    float e = evening();
    vec3 alb = vec3(0.66, 0.64, 0.57) * (q.y < 1.12 ? 0.92 : 1.0) * (0.92 + 0.14 * fbm(q * 2.5, 3));
    alb *= 1.0 - 0.3 * smoothstep(0.75, 0.36, q.y);                              // the road's dust
    alb *= 1.0 - 0.5 * cov(abs(q.y - 1.13) - 0.012, px);
    alb *= 1.0 - 0.45 * max(cov(abs(q.x - 0.5) - 0.012, px), cov(abs(q.x - 1.4) - 0.012, px)) * step(0.5, q.y) * step(q.y, 1.9);
    alb = mix(alb, vec3(0.42, 0.42, 0.4), cov(bump, px));
    vec3 add = vec3(0.0);
    // windows: the cab, two along the side, a small one at the back; in the back ones a string of small lights
    float gl = 1e3;
    gl = min(gl, sdBox(q - vec2(0.93, 1.52), vec2(0.27, 0.2)) - 0.06);
    gl = min(gl, sdBox(q - vec2(1.95, 1.52), vec2(0.4, 0.2)) - 0.06);
    gl = min(gl, sdBox(q - vec2(3.02, 1.52), vec2(0.4, 0.2)) - 0.06);
    gl = min(gl, sdBox(q - vec2(3.86, 1.52), vec2(0.12, 0.2)) - 0.06);
    float glass = cov(gl, px);
    alb = mix(alb, vec3(0.3, 0.3, 0.28), cov(abs(gl) - 0.022, px));
    alb = mix(alb, vec3(0.02), glass);
    if (glass > 0.0) {
        add += skyColor(normalize(vec3(rd.x, abs(rd.y) + 0.1, -rd.z))) * 0.14 * glass;
        float drawn = smoothstep(3.3, 3.45, q.x) * step(q.x, 3.6);
        add += vec3(0.5, 0.33, 0.16) * 0.1 * drawn * glass * e;
        for (int i = 0; i < 7; i++) {
            vec2 c = vec2(2.72 + 0.17 * float(i), 1.62 - 0.1 * abs(sin(float(i) * 1.9)) - 0.012 * float(i));
            add += vec3(1.0, 0.72, 0.36) * 1.5 * exp(-dot(q - c, q - c) / 0.0009) * glass * e;
        }
    }
    float wheel = cov(tyre, px) * (1.0 - cov(body, px));
    alb = mix(alb, mix(vec3(0.03), vec3(0.5, 0.5, 0.47), cov(length(w) - 0.16, px)), wheel);
    float roofk = cov(abs(min(body, lid)) - 0.05, px) * smoothstep(1.85, 1.95, q.y);
    alb = mix(alb, SNOW, uSnowCover * 0.9 * roofk);
    vec3 n = normalize(vec3(0.0, mix(-0.35, 0.75, smoothstep(0.5, 2.0, q.y)), -1.0));
    float ao = 0.55 + 0.45 * smoothstep(0.3, 1.0, q.y);
    return vec4(aerial(shade(alb, n, p, 1.0, ao) + add, rd, t, AIR), a);
}
vec4 cone(vec3 ro, vec3 rd) {
    float t = (ZC - ro.z) / rd.z; vec3 p = ro + rd * t; vec2 q = p.xy - vec2(DX - 1.5, 0.0); float px = pixelCone(t);
    if (abs(q.x) > 0.4 || q.y > 0.85 || q.y < 0.0) return vec4(0.0);
    float wide = mix(0.19, 0.035, clamp((q.y - 0.05) / 0.7, 0.0, 1.0));
    float body = cov(max(abs(q.x) - wide, max(q.y - 0.75, 0.05 - q.y)), px), foot = cov(sdBox(q - vec2(0.0, 0.03), vec2(0.27, 0.03)), px);
    float a = max(body, foot);
    if (a <= 0.0) return vec4(0.0);
    vec3 alb = mix(vec3(0.86, 0.27, 0.04), vec3(0.82, 0.8, 0.74), cov(abs(q.y - 0.43) - 0.1, px));
    alb = mix(vec3(0.03), alb, body);
    vec3 n = normalize(vec3(q.x / wide * 0.8 * body, 0.25, -1.0));
    return vec4(aerial(shade(alb, n, p, 1.0, 0.6 + 0.4 * smoothstep(0.0, 0.3, q.y)), rd, t, AIR), a);
}

// ---- nearest of all: the trunk of a tree on our side of the road --------------------------------------------
vec4 tree(vec3 ro, vec3 rd) {
    float t = (ZT - ro.z) / rd.z; vec3 p = ro + rd * t; float px = pixelCone(t);
    float tx = ro.x + 0.64 * uAspect * uFov * ZT;
    vec2 a = vec2(tx, -0.4), b = vec2(tx + 1.45, 9.0), pa = p.xy - a, ba = b - a;
    float along = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0), r = mix(0.27, 0.19, along);
    float across = (pa.x * ba.y - pa.y * ba.x) / length(ba) / r, k = cov((abs(across) - 1.0) * r, px);
    if (k <= 0.0) return vec4(0.0);
    vec2 g = vec2(across * 1.6, along * 9.0);
    float bark = fbm(g * vec2(3.0, 0.9) + 2.0, 5), crack = smoothstep(0.5, 0.7, fbm(g * vec2(7.0, 1.2) + 8.0, 4));
    vec3 alb = mix(vec3(0.15, 0.13, 0.11), vec3(0.27, 0.24, 0.2), bark) * (1.0 - 0.5 * crack);
    alb = mix(alb, SNOW, uSnowCover * 0.5 * smoothstep(0.2, 0.9, -across) * smoothstep(0.4, 0.7, bark));
    vec3 n = normalize(vec3(across * 0.95, 0.0, -sqrt(max(1.0 - across * across, 0.02))));
    return vec4(alb * (skyLight(n) * 0.9 + uKeyColor * max(dot(n, uKeyDir), 0.0) + street(p, n) * 0.3), k);     // it stands against the light
}

// ---- the ground: road, kerb, pavement, and the paths to the doors -----------------------------------------
vec3 ground(vec3 ro, vec3 rd, float t, out float mirror) {
    vec3 p = ro + rd * t; float px = pixelCone(t) / max(-rd.y, 0.02), pz = pixelCone(t) / max(-rd.y, 0.05);
    float road = cov(p.z - ZK + 0.02, pz), kerb = cov(abs(p.z - ZK - 0.14) - 0.14, pz), garden = cov(ZW - p.z, pz);
    float id, side, u = house(p.x, id, side);
    float patches = fbm(p.xz * vec2(0.22, 0.5), 4), grit = vnoise(p.xz * 9.0) * smoothstep(0.08, 0.01, px);
    vec3 alb = vec3(0.105, 0.1, 0.095) * (0.8 + 0.5 * patches + 0.25 * grit);
    alb = mix(alb, alb * 1.45, smoothstep(0.55, 0.75, fbm(p.xz * vec2(0.08, 0.9) + 11.0, 3)) * 0.5);      // where the wheels run
    alb *= 1.0 - 0.3 * smoothstep(1.2, 0.0, ZK - p.z);                                                  // the gutter
    float dash = step(mod(p.x - DX + 14.0, 30.0), 21.0);
    alb = mix(alb, vec3(0.62, 0.61, 0.57) * (0.8 + 0.3 * patches), cov(abs(p.z - 11.6) - 0.075, pz) * dash * (0.75 + 0.25 * grit));
    vec3 flag = vec3(0.36, 0.34, 0.31) * (0.85 + 0.3 * fbm(p.xz * 0.7 + 2.0, 3));
    flag *= 1.0 - 0.22 * max(cov(abs(fract(p.x / 0.9 + 0.5 * floor(p.z / 0.62)) - 0.5) - 0.485, px / 0.9), cov(abs(fract(p.z / 0.62) - 0.5) - 0.48, pz / 0.62)) * smoothstep(0.2, 0.04, px);
    alb = mix(flag, alb, road);
    alb = mix(alb, vec3(0.45, 0.43, 0.39) * (0.85 + 0.3 * patches), kerb);
    vec3 bed = mix(vec3(0.09, 0.08, 0.06), vec3(0.4, 0.37, 0.32) * (0.8 + 0.3 * patches), cov(abs(u - 1.1) - 0.62, px));
    alb = mix(alb, bed, garden);
    // snow settles, less where the wheels run; rain darkens and makes a mirror of the low places
    float lie = uSnowCover * smoothstep(0.2, 0.55, patches + uSnowCover * 0.6 - 0.25 * road * smoothstep(3.5, 1.0, abs(p.z - 13.5)));
    mirror = uWet * (1.0 - lie) * (0.1 + 0.55 * smoothstep(0.42, 0.62, fbm(p.xz * vec2(0.3, 0.7) + 6.0, 3))) * mix(0.5, 1.0, road);
    alb *= 1.0 - 0.4 * uWet;
    alb = mix(alb, SNOW, lie * 0.95);
    // under the van and the cone it is darker
    vec2 v = (p.xz - vec2(DX + 3.45, ZV)) / vec2(2.5, 1.0);
    float ao = 1.0 - 0.75 * exp(-dot(v, v) * 1.4) - 0.5 * exp(-dot(p.xz - vec2(DX - 1.5, ZC), p.xz - vec2(DX - 1.5, ZC)) * 9.0);
    ao *= 1.0 - 0.35 * smoothstep(1.0, 0.0, ZW - p.z) * (1.0 - garden);
    vec3 n = vec3(0.0, 1.0, 0.0);
    // the van's shadow, thrown by whichever light is the key
    vec3 toKey = uKeyDir / max(uKeyDir.y, 0.08); vec2 on = p.xz + toKey.xz * 1.0;
    float shv = 1.0 - 0.7 * smoothstep(0.3, -0.1, max(abs(on.x - DX - 3.45) - 2.2, abs(on.y - ZV) - 0.85)) * step(0.02, uKeyDir.y);
    return shade(alb, n, p, shv, ao);
}

float halo(vec3 rd, vec3 ro, vec3 at, float size) { return exp(-length(rd - normalize(at - ro)) / size); }

vec4 world(vec2 uv) {
    vec3 rd = camRay(uv), ro = vec3(shiftX(), EYE, 0.0);
    float zg = rd.y < -1e-4 ? -EYE / rd.y * rd.z : 1e6, e = evening();
    vec4 acc = vec4(0.0);
    if (ZT < zg) acc = tree(ro, rd);
    if (acc.a < 0.995 && ZV < zg) acc = wOver(acc, van(ro, rd));
    if (acc.a < 0.995 && ZC < zg) acc = wOver(acc, cone(ro, rd));
    if (acc.a < 0.995 && ZL < zg) acc = wOver(acc, lamp(ro, rd));
    if (acc.a < 0.995 && ZW < zg) acc = wOver(acc, gardens(ro, rd));
    if (acc.a < 0.995) {
        if (zg <= ZF) {
            float t = zg / rd.z, mirror; vec3 col = ground(ro, rd, t, mirror);
            if (mirror > 0.01) {                                                  // wet: the fronts and their lights stand in the road
                vec3 p = ro + rd * t, rr = normalize(vec3(rd.x + 0.012 * (vnoise(p.xz * 6.0) - 0.5), -rd.y, rd.z));
                vec4 up = terrace(p, rr); vec3 seen = mix(skyDir(rr), up.rgb, up.a);
                seen += SODIUM * 1.6 * e * exp(-abs(rd.x / rd.z - (LAMP1.x - ro.x) / LAMP1.z) * 30.0) * smoothstep(ZK, 8.0, p.z);
                col = mix(col, seen, mirror * fresnel(-rd.y, 0.35));
            }
            acc = wOver(acc, vec4(aerial(col, rd, t, AIR), 1.0));
        } else {
            acc = wOver(acc, terrace(ro, rd));
            if (acc.a < 0.995) acc = wOver(acc, roof(ro, rd));
            if (acc.a < 0.995) acc = wOver(acc, stacks(ro, rd));
            if (acc.a < 0.995) acc = wOver(acc, smoke(ro, rd));
        }
    }
    // what the lamp and the porch light do to the air, more when it is damp
    float damp = max(uFog, uRain * 0.6);
    vec3 glow = SODIUM * (0.08 + 0.3 * damp) * halo(rd, ro, LAMP1, 0.012 + 0.04 * damp);
    glow += PORCH * (0.1 + 0.2 * damp) * halo(rd, ro, vec3(DX + 1.1, 2.6, ZF), 0.02 + 0.04 * damp);
    glow *= e;
    float a = clamp(acc.a + luma(glow), 0.0, 1.0);
    return finish(a > 0.001 ? (acc.rgb * acc.a + glow) / a : vec3(0.0), a, uv);
}
