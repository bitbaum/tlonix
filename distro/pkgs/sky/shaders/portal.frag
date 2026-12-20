#version 440
// The way from one World to the next: the emblem's own circles, grown until
// they hold the screen.
//
// The emblem is a rotorelief: twelve circles, each four fifths the size of the
// one around it and set off-centre inside it, the offsets turning by the same
// angle every time. That rule has no last circle, so the figure can be entered:
// seen from ever closer, it is always the same figure. Here it is drawn by the
// rule (not from the picture), pinned at the point the circles close on, and
// enlarged until its third circle has passed the far corner of the screen.
//
//   a   the World that was, as it stood (or, with `whole`, the whole frame that was)
//   b   the World that comes (not used with `whole`: there it lies underneath)
//
// Outside the first circle: a. Inside the third: b. The two bands between
// show a third and two thirds of b, so the next World resolves through the
// rings. The circles themselves are drawn as hairlines, the first in moon
// gold. At p = 0 the emblem's bands and its star are drawn exactly where and
// as faintly as the wallpaper drew them, so nothing jumps when this takes
// over; at p = 1 nothing is left but b.
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float p;        // 0 .. 1, the journey
    float whole;    // 1: a is a whole frame and hides what is under it
    float on;       // 0: draw nothing (the first frame, while a is being taken)
    float unit;     // pixels to one unit of the emblem's own drawing (it is 100 wide)
    float turn;     // how far the emblem was turned when this began, radians
    float reach;    // pixels from the pin to the farthest corner
    float ink;      // how strongly the emblem was drawn when this began
    vec2 size;      // this item, in pixels
    vec2 pin;       // where the circles close, in pixels
};
layout(binding = 1) uniform sampler2D a;
layout(binding = 2) uniform sampler2D b;

// The emblem's numbers (art/emblem.svg), measured from the point its circles close on.
const vec2 FIRST = vec2(-13.787, -4.673);       // the outermost circle's centre
const float RADIUS = 47.0;                      // and its radius
const mat2 INWARD = mat2(0.65112, 0.46479, -0.46479, 0.65112);   // to the next circle: four fifths, turned 35.52 degrees
const vec2 STAR = vec2(-0.814, -0.949);         // the centre of the twelfth circle, where the star sits
const vec3 CREAM = vec3(0.925, 0.910, 0.875);
const vec3 GOLD = vec3(0.910, 0.753, 0.478);

void main() {
    vec2 at = qt_TexCoord0 * size;
    float e = 0.35 * p + 0.65 * p * p * (3.0 - 2.0 * p);
    // Enlarged at an even rate: each moment the figure is as much bigger than the moment before.
    float grown = exp(log(max(1.0, reach * 1.1 / (20.7 * unit))) * e);
    float s = unit * grown;
    float angle = turn - 1.5708 * e;                // and a quarter turn on the way, the way the emblem turns
    float co = cos(angle), si = sin(angle);
    vec2 q = mat2(co, -si, si, co) * (at - pin) / s;

    vec2 c = FIRST;
    float r = RADIUS;
    float through = 0.0, bands = 0.0, lines = 0.0, rim = 1e6, flip = 1.0;
    for (int k = 0; k < 40; k++) {
        float d = (length(q - c) - r) * s;          // pixels outside this circle
        float inside = clamp(0.5 - d, 0.0, 1.0);
        if (k < 3) through += inside / 3.0;
        if (k < 12) { bands += flip * inside; flip = -flip; }
        if (k == 0) rim = d;
        else if (k < 10) lines += exp(-d * d / 1.3) * 0.5 * pow(0.74, float(k)) * smoothstep(5.0, 60.0, r * s);
        c = INWARD * c;
        r *= 0.8;
    }

    float coming = smoothstep(0.02, 0.16, p) * (1.0 - smoothstep(0.72, 0.98, p));
    float leaving = 1.0 - smoothstep(0.0, 0.3, p);
    through = mix(through * smoothstep(0.0, 0.06, p), 1.0, smoothstep(0.94, 1.0, p));

    vec4 was = texture(a, qt_TexCoord0);
    vec4 col = whole > 0.5 ? was * (1.0 - through) : mix(was, texture(b, qt_TexCoord0), through);

    // The emblem as it was drawn, dissolving as it grows.
    float band = clamp(bands, 0.0, 1.0) * ink * leaving;
    col = col * (1.0 - band) + vec4(CREAM, 1.0) * band;
    vec2 t = abs(q - STAR);
    float star = pow(t.x, 0.537) + pow(t.y, 0.537) - 2.901;
    float starry = clamp(0.5 - star / max(fwidth(star), 1e-4), 0.0, 1.0) * ink * leaving;
    col = col * (1.0 - starry) + vec4(GOLD, 1.0) * starry;

    // The rings: light added, nothing covered.
    float first = exp(-rim * rim / 2.2) * 0.85 + exp(-abs(rim) / (5.0 + 0.012 * RADIUS * s)) * 0.22;
    col.rgb += (CREAM * lines + GOLD * first) * coming;

    fragColor = col * qt_Opacity * on;
}
