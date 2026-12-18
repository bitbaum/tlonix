#version 440
// Tlonix Sky: a living world over the place you are, drawn by one shader.
// The sky is coloured by the real solar elevation (twilight at the real hour),
// clouds morph and dissolve, the star field and Milky Way turn with sidereal
// time, the moon is lit for its phase, and an enchanted fir forest stands along
// the bottom, swaying in the real wind, mist breathing between its layers, glow
// motes drifting among the trees at night. Rain, snow and fog are the real ones.

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(binding = 3) uniform sampler2D moonTex;  // the painted moon
layout(binding = 4) uniform sampler2D figTex;   // a figure the clouds take today
layout(binding = 2) uniform sampler2D fgTex;    // the World: painted land, sky transparent
layout(binding = 1) uniform sampler2D skyTex;   // real stars, constellations, Milky Way, molecule

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 res;          // px
    float t;           // s, animation clock
    float sunElev;     // degrees
    vec2 sunPos;       // 0..1
    vec2 moonPos;      // 0..1
    float moonPhase;   // 0 new, .5 full
    float moonAlpha;
    float cloud;       // 0..1
    float rain;
    float snow;
    float wind;        // 0..1
    float fog;         // 0..1
    float sidereal;    // radians
    float motes;       // 0..1
    float world;       // 1: a painted World replaces the drawn forest
    float fgAspect;    // the World image's width / height
    float latRad;      // the viewer's latitude
};

const float D2R = 0.017453292;
vec3 eq(float raDeg, float decDeg) {
    float r = raDeg * D2R, d = decDeg * D2R;
    return vec3(cos(d) * cos(r), cos(d) * sin(r), sin(d));
}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
vec2 hash2(vec2 p) { float h = hash(p); return vec2(h, hash(p + h + 17.0)); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return v;
}
vec3 hex(float r, float g, float b) { return vec3(r, g, b) / 255.0; }

// Sky colours by solar elevation.
vec3 zenithAt(float e) {
    vec3 c = hex(3.0, 5.0, 12.0);
    c = mix(c, hex(10.0, 16.0, 40.0), smoothstep(-18.0, -10.0, e));
    c = mix(c, hex(26.0, 37.0, 80.0), smoothstep(-10.0, -4.0, e));
    c = mix(c, hex(51.0, 64.0, 110.0), smoothstep(-4.0, 0.0, e));
    c = mix(c, hex(84.0, 116.0, 164.0), smoothstep(0.0, 6.0, e));
    c = mix(c, hex(104.0, 145.0, 192.0), smoothstep(6.0, 25.0, e));
    return c;
}
vec3 horizonAt(float e) {
    vec3 c = hex(7.0, 10.0, 22.0);
    c = mix(c, hex(30.0, 26.0, 56.0), smoothstep(-18.0, -10.0, e));
    c = mix(c, hex(92.0, 54.0, 84.0), smoothstep(-10.0, -4.0, e));
    c = mix(c, hex(224.0, 122.0, 72.0), smoothstep(-4.0, 0.0, e));
    c = mix(c, hex(240.0, 184.0, 128.0), smoothstep(0.0, 5.0, e));
    c = mix(c, hex(233.0, 220.0, 196.0), smoothstep(5.0, 25.0, e));
    return c;
}

// One layer of fir silhouettes: > 0 inside the trees or the ground.
float firs(vec2 p, float S, float base, float width, float hgt, float seed, float sway, float gaps) {
    float x = p.x / (S * width);
    float best = -1.0;
    for (int k = -1; k <= 1; k++) {
        float cell = floor(x) + float(k);
        if (hash1(cell * 2.3 + seed * 5.0) < gaps) continue;            // clearings
        float hv = hash1(cell * 1.7 + seed);
        float h = hgt * (0.4 + 0.6 * hv) * (hash1(cell * 9.1 + seed) > 0.93 ? 1.45 : 1.0);   // the odd giant
        float cx = cell + 0.5 + (hash1(cell + seed * 3.1) - 0.5) * 0.5;
        float top = base - h;
        float rel = (p.y / S - top) / h;                     // 0 at the tip, 1 at the foot
        float lean = sway * sin(cell * 1.3 + seed) * (1.0 - clamp(rel, 0.0, 1.0));
        float dx = abs(x - cx - lean);
        float tier = fract(rel * 5.0 + hash1(cell) * 0.5);   // widening tiers of branches
        float halfw = (0.5 + 0.15 * hv) * rel * (0.78 + 0.22 * tier) + 0.03;
        if (rel > 0.0) best = max(best, halfw - dx);
    }
    float ground = p.y / S - (base + 0.004 * sin(p.x / S * 7.0 + seed));
    return max(best, ground > 0.0 ? 1.0 : -1.0);
}

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = uv * res;
    float S = res.y;
    float e = sunElev;
    float night = smoothstep(-3.0, -12.0, e);          // 0 day .. 1 full night
    float horizonY = 0.70;

    // ── sky ───────────────────────────────────────────────────────────
    float hy = clamp(uv.y / horizonY, 0.0, 1.0);
    vec3 col = mix(zenithAt(e), horizonAt(e), pow(hy, 1.6));
    vec2 sd = (uv - sunPos) * vec2(res.x / S, 1.0);
    float sdist = length(sd);
    vec3 sunCol = mix(hex(255.0, 150.0, 80.0), hex(255.0, 244.0, 222.0), smoothstep(0.0, 20.0, e));
    float low = 1.0 - smoothstep(0.0, 25.0, e);
    col += sunCol * (0.10 + 0.35 * low) * exp(-sdist * sdist * 9.0) * (1.0 - night) * (1.0 - cloud * 0.7);
    col = mix(col, sunCol, (1.0 - smoothstep(0.018, 0.024, sdist)) * step(-1.0, e) * (1.0 - cloud * 0.9) * 0.9);
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(lum) * vec3(0.96, 0.98, 1.02), cloud * 0.55);

    // ── night sky: stars and the Milky Way turn with sidereal time ────
    float clear = 1.0 - cloud * 0.92;
    if (night > 0.0) {
        vec2 pole = vec2(0.5 * res.x, 2.4 * S);
        float a = -sidereal;
        vec2 r = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p - pole);
        float band = 0.0;
        float sstep = S / 85.0;
        vec2 sc = floor(r / sstep);
        vec2 sj = hash2(sc);
        if (sj.x > 0.985) {
            vec2 sp = (sc + 0.2 + 0.6 * hash2(sc + 3.1)) * sstep;
            float d = length(r - sp);
            float tw = 0.6 + 0.4 * sin(t * (0.7 + sj.y * 2.0) + sj.y * 40.0);
            float b = (1.0 - smoothstep(0.0, 1.2 + sj.y * 1.4, d)) * tw;
            vec3 starCol = mix(hex(200.0, 215.0, 255.0), hex(255.0, 236.0, 210.0), sj.y);
            float appear = smoothstep(-4.0 - 8.0 * sj.y, -7.0 - 8.0 * sj.y, e);   // one by one
            col += starCol * b * 0.6 * appear * clear * (1.0 - smoothstep(0.75, 1.0, hy));
        }
        // The Milky Way, from real galactic coordinates: invert the screen
        // projection (south-facing, 180 degrees wide) to altitude/azimuth, then
        // to the equator, then measure the galactic latitude.
        float az = (90.0 + uv.x * 180.0) * D2R;
        float alt = (0.70 - uv.y) / 0.66 * 80.0 * D2R;
        float sinDec = sin(latRad) * sin(alt) + cos(latRad) * cos(alt) * cos(az);
        float dec = asin(clamp(sinDec, -1.0, 1.0));
        float H = atan(-sin(az) * cos(alt), cos(latRad) * sin(alt) - sin(latRad) * cos(alt) * cos(az));
        float ra = sidereal - H;
        vec3 q = vec3(cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec));
        vec3 gp = eq(192.85948, 27.12825), gc = eq(266.405, -28.936);
        vec3 gy = cross(gp, gc);
        float gb = asin(clamp(dot(q, gp), -1.0, 1.0));
        float gl = atan(dot(q, gy), dot(q, gc));
        vec2 gq = vec2(gl * 5.0, gb * 22.0);
        float core = 0.45 + 0.55 * pow(0.5 + 0.5 * cos(gl), 2.0);        // brighter toward Sagittarius
        float bandW = 0.16 + 0.05 * fbm(gq * 0.5 + 3.0);
        float glowMW = exp(-pow(gb / bandW, 2.0)) * core;
        float lane = smoothstep(0.45, 0.75, fbm(gq * 1.3 + 9.0)) * exp(-pow(gb / 0.05, 2.0));
        float cloudsMW = 0.55 + 0.45 * fbm(gq * 2.2);
        float mwv = glowMW * cloudsMW * (1.0 - 0.75 * lane) * smoothstep(-0.02, 0.12, alt);
        col += mix(hex(140.0, 155.0, 210.0), hex(230.0, 215.0, 195.0), core * cloudsMW) * mwv * 0.13 * night * clear;
        // fine star dust inside the band
        vec2 sd = floor(p / 2.0);
        col += vec3(0.8, 0.85, 1.0) * step(0.997 - mwv * 0.01, hash(sd)) * mwv * 0.5 * night * clear;
        vec4 real = texture(skyTex, uv);
        col += real.rgb * clear * (1.0 - smoothstep(0.9, 1.0, hy));
    }
    // Dream logic: the constellations never quite leave, even by day.
    if (night < 1.0 && e > -1.0) col += texture(skyTex, uv).rgb * 0.10 * (1.0 - cloud * 0.7) * step(uv.y, horizonY);

    // ── the moon, lit for its phase ──────────────────────────────────
    vec2 md = (p - moonPos * res) / (S * 0.042);
    float rr = dot(md, md);
    if (moonAlpha > 0.0 && rr < 1.0) {
        float z = sqrt(1.0 - rr);
        float ang = moonPhase * 6.2831853;
        vec3 L = normalize(vec3(sin(ang), 0.1, -cos(ang)));
        float lit = smoothstep(-0.06, 0.12, dot(vec3(md.x, -md.y, z), L));
        vec3 tex = texture(moonTex, md * vec2(0.5, 0.5) * 0.97 + 0.5).rgb;
        float maria = dot(tex, vec3(0.333));
        float edge = 1.0 - smoothstep(1.0 - 3.0 / (S * 0.042), 1.0, sqrt(rr));
        vec3 mc = tex * 1.08;
        vec3 lunar = mix(mix(col, vec3(1.0), 0.6) * maria, mc * (0.05 + 0.95 * lit), night);
        col = mix(col, lunar, edge * moonAlpha * mix(lit * 0.8, 1.0, night));
    }
    float fullness = 1.0 - abs(moonPhase - 0.5) * 2.0;
    col += hex(200.0, 210.0, 240.0) * exp(-rr * 0.06) * 0.06 * moonAlpha * night * (0.3 + 0.7 * fullness);

    // ── a faint iridescence that wanders the sky over minutes ─────────
    {
        vec2 iq = p / S * 0.35 + vec2(t * 0.0015, -t * 0.001);
        float w1 = fbm(iq + fbm(iq * 1.7 + t * 0.002) * 1.5);
        vec3 tint = 0.5 + 0.5 * cos(6.2831 * (w1 * 1.3 + vec3(0.0, 0.33, 0.67) + t * 0.0004));
        float amt = (0.035 + 0.025 * night) * (1.0 - fog) * (1.0 - smoothstep(0.6, 0.75, uv.y));
        col = mix(col, col * (0.85 + 0.45 * tint), amt * 2.0);
    }

    // ── clouds: morphing, dissolving, lit from the sun's side ─────────
    vec2 cq = p / S * vec2(0.8, 1.7) + vec2(t * (0.004 + wind * 0.025), 0.0);
    float warp = fbm(cq * 0.6 + vec2(t * 0.006, -t * 0.004));
    float cn = fbm(cq + 1.4 * warp);
    float cm = cloud * smoothstep(0.62 - cloud * 0.28, 0.9 - cloud * 0.15, cn) * (1.0 - smoothstep(0.55, 0.78, uv.y));
    vec3 cloudLit = mix(mix(hex(255.0, 252.0, 246.0), sunCol, low * 0.45), hex(52.0, 58.0, 76.0) + hex(60.0, 60.0, 70.0) * moonAlpha, night);
    vec3 cloudShade = cloudLit * mix(0.78, 0.55, night);
    float shade = smoothstep(0.0, 0.25, fbm(cq * 1.7 + 3.0) - 0.35);
    col = mix(col, mix(cloudLit, cloudShade, shade), cm * mix(0.75, 0.55, night));
    // A figure the clouds take today: barely there, made of the same cloud light.
    vec4 fig = texture(figTex, uv);
    if (fig.a > 0.0) {
        float fl = dot(fig.rgb, vec3(0.333));
        vec3 fc = mix(cloudShade, cloudLit, smoothstep(0.2, 0.8, fl));
        // The shape assembles out of the cloud and dissolves back into it.
        float soft = smoothstep(0.25, 0.75, fbm(cq * 2.5 + vec2(t * 0.01, 7.0)) + fig.a * 0.35);
        col = mix(col, fc, fig.a * soft * soft * smoothstep(0.12, 0.45, cloud) * mix(0.24, 0.14, night) * (1.0 - fog) * (1.0 - rain * 0.7));
    }

    // ── the enchanted forest, far to near ─────────────────────────────
    vec3 haze = horizonAt(e) * mix(1.0, 0.45, night);
    vec3 forest = mix(hex(24.0, 44.0, 36.0), hex(4.0, 7.0, 9.0), night);
    float sway = (0.02 + wind * 0.12) * sin(t * (0.5 + wind));
    float mistBase = clamp(fog + 0.18 + 0.25 * night * (1.0 - rain), 0.0, 1.0);
    vec3 mistCol = mix(mix(haze, vec3(0.95), 0.5), hex(60.0, 66.0, 84.0), night);
    // far .. near: base line, tree width, tree height, gaps
    vec4 L0 = vec4(horizonY + 0.012, 0.020, 0.055, 0.05);
    vec4 L1 = vec4(horizonY + 0.055, 0.032, 0.095, 0.15);
    vec4 L2 = vec4(horizonY + 0.14, 0.050, 0.17, 0.30);
    vec4 L3 = vec4(1.02, 0.085, 0.34, 0.45);
    if (world > 0.5) {
        // Cover the screen, anchored to the bottom so the horizon stays put.
        float sa = res.x / res.y;
        vec2 fuv = uv;
        if (sa > fgAspect) fuv.y = 1.0 - (1.0 - uv.y) * fgAspect / sa;
        else fuv.x = 0.5 + (uv.x - 0.5) * sa / fgAspect;
        // Breathing: the land sways a hair in the real wind.
        fuv.x += (0.0006 + wind * 0.0025) * sin(t * 0.6 + fuv.y * 9.0) * smoothstep(0.4, 1.0, 1.0 - fuv.y);
        vec4 f = texture(fgTex, fuv);
        // Relight the painting by the real sky: noon white, golden low sun,
        // blue hour, moonlit night.
        float lum = dot(f.rgb, vec3(0.299, 0.587, 0.114));
        vec3 dayLight = mix(vec3(1.0), sunCol * 1.15, smoothstep(25.0, 0.0, sunElev)) * (1.0 - cloud * 0.28);
        vec3 nightLight = hex(70.0, 88.0, 130.0) * 1.7 * (0.55 + 0.45 * moonAlpha);
        vec3 light = mix(dayLight, nightLight, night);
        vec3 lit = mix(f.rgb, vec3(lum), night * 0.6) * light;
        // Aerial perspective: the higher (farther) the land, the more it melts
        // into the real sky's horizon colour, so painting and sky are one air.
        float far = smoothstep(0.85, 0.35, fuv.y);
        lit = mix(lit, haze * mix(1.0, 0.6, night), far * mix(0.45, 0.25, night) + fog * 0.3);
        col = mix(col, lit, f.a);
        float m = exp(-pow((uv.y - horizonY - 0.03) / 0.06, 2.0)) * mistBase * 0.5;
        m *= 0.6 + 0.4 * noise(vec2(p.x / S * 1.5 + t * 0.02, t * 0.01));
        col = mix(col, mistCol, m * f.a);
    }
    // No world painted yet: a forest edge in three layers of air. Canopies
    // are clustered noise (soft crowns, ragged leaf edges), with the odd fir
    // standing above them; far layers dissolve into haze.
    for (int i = 0; i < 3 && world < 0.5; i++) {
        float fi = float(i);
        float depth = (fi + 1.0) / 3.0;
        float k = S / (1.0 + fi * 0.9);                       // nearer = larger
        float x = p.x / k + fi * 37.0;
        float base = horizonY + 0.015 + fi * 0.07;
        float crowns = fbm(vec2(x * 3.0, fi * 3.1)) * 0.7 + noise(vec2(x * 9.0, fi)) * 0.3;
        float canopy = base - (0.045 + 0.025 * fi) * (0.3 + crowns);
        float edge = (noise(vec2(p.x / k * 60.0, p.y / k * 60.0)) - 0.5) * 0.006 * (1.0 + fi);   // leaves
        float inside = smoothstep(canopy - 0.002, canopy + 0.002, uv.y + edge);
        if (i > 0) {      // the odd fir rising out of the nearer canopies
            float fir = firs(p + vec2(fi * 913.0, 0.0), S * (1.0 + fi * 0.3), canopy + 0.03,
                             0.03 + 0.02 * fi, 0.07 + 0.05 * fi, fi * 7.3, 0.0, 0.82);
            inside = max(inside, smoothstep(-0.03, 0.03, fir));
        }
        vec3 layer = mix(haze, forest, 0.22 + 0.78 * pow(depth, 1.2));
        layer *= 1.0 - 0.15 * smoothstep(canopy, canopy + 0.2, uv.y);
        layer += (night > 0.5 ? hex(26.0, 32.0, 48.0) * moonAlpha : sunCol * 0.05) * (1.0 - depth);
        col = mix(col, layer, inside);
        float m = exp(-pow((uv.y - base - 0.01) / 0.03, 2.0)) * mistBase * (1.0 - depth * 0.5);
        m *= 0.6 + 0.4 * noise(vec2(p.x / S * 2.0 + t * 0.02 * (1.0 + fi), fi + t * 0.01));
        col = mix(col, mistCol, m * 0.75);
    }
    vec3 fogCol = mix(hex(222.0, 224.0, 226.0), hex(34.0, 38.0, 48.0), night);
    col = mix(col, fogCol, fog * (0.25 + 0.5 * smoothstep(0.3, 0.95, uv.y)) * (0.85 + 0.15 * noise(p / S * 3.0 + t * 0.03)));

    // ── glow motes drifting among the trees at night ─────────────────
    if (motes > 0.0 && world > 0.5) {
        for (int i = 0; i < 18; i++) {
            float fi = float(i);
            vec2 home = vec2(hash1(fi * 3.7), 0.74 + 0.2 * hash1(fi * 5.1));
            vec2 drift = 0.035 * vec2(sin(t * (0.07 + 0.05 * hash1(fi)) + fi * 2.0), cos(t * (0.05 + 0.04 * hash1(fi + 9.0)) + fi));
            vec2 mp = (home + drift) * res;
            float d = length(p - mp) / S;
            float blink = pow(max(0.0, sin(t * (0.3 + 0.4 * hash1(fi + 2.0)) + fi * 4.0)), 3.0);
            col += hex(255.0, 206.0, 120.0) * exp(-d * d * 9000.0) * blink * motes * 0.9;
            col += hex(255.0, 180.0, 90.0) * exp(-d * d * 600.0) * blink * motes * 0.05;
        }
    }

    // ── rain and snow (the real ones) ─────────────────────────────────
    if (rain > 0.0) {
        vec3 dropCol = mix(hex(210.0, 220.0, 235.0), hex(150.0, 165.0, 190.0), night);
        float g = S / 60.0;
        float cw = g * 0.7;
        float slant = 0.05 + wind * 0.22;
        float colI = floor((p.x - p.y * slant) / cw);
        float hc = hash(vec2(colI, 7.0));
        float len = S * (0.05 + 0.04 * hc);
        float y = p.y + hc * S * 3.0 - t * S * (0.75 + 0.35 * hc);
        float cell = floor(y / (len * 3.2));
        float hd = hash(vec2(colI, cell));
        if (hd < rain * 0.22) {
            float ly = fract(y / (len * 3.2)) * 3.2;
            float lx = fract((p.x - p.y * slant) / cw) - 0.5;
            float dash = (1.0 - smoothstep(0.0, 0.9 / cw, abs(lx))) * smoothstep(0.0, 0.15, ly) * (1.0 - smoothstep(0.7, 1.0, ly));
            col = mix(col, dropCol, dash * 0.35);
        }
    }
    if (snow > 0.0) {
        float g = S / 60.0;
        vec2 sz = vec2(g * 1.6);
        vec2 fp = p + vec2(sin(t * 0.35 + p.y / S * 4.0) * g * 0.6 - t * wind * S * 0.05, -t * S * 0.045);
        vec2 cell = floor(fp / sz);
        vec2 h = hash2(cell);
        if (h.x < snow * 0.2) {
            vec2 l = (fract(fp / sz) - 0.2 - 0.6 * hash2(cell + 9.0)) * sz;
            float fl = 1.0 - smoothstep(g * 0.05, g * (0.1 + h.y * 0.08), length(l));
            col = mix(col, vec3(1.0, 0.99, 0.97), fl * 0.8 * (0.5 + 0.5 * h.y));
        }
    }

    // ── one image, not two: a single grade over sky and painting alike ──
    float Y = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(Y), col, 1.08);                                   // a touch richer
    col = col * col * (3.0 - 2.0 * col) * 0.25 + col * 0.75;         // gentle S-curve
    col += hex(8.0, 10.0, 22.0) * (1.0 - smoothstep(0.0, 0.25, Y));   // shadows lift to deep blue
    float vig = smoothstep(1.25, 0.35, length((uv - vec2(0.5, 0.55)) * vec2(1.0, 1.15)));
    col *= mix(0.82, 1.0, vig);
    col += (hash(p + fract(t)) - 0.5) * 0.018;              // shared grain: one surface
    fragColor = vec4(col, 1.0) * qt_Opacity;
}
