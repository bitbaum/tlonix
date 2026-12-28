#version 440
// A picture with fewer pixels than the screen, put on it without steps. The
// graphics card's own way of enlarging joins each pixel to the next with
// straight lines, and the eye finds every joint. This weighs sixteen of them
// with curves that have no joints: soft as mist (keen 0, a B-spline), or
// keeping its edges (keen 1, Catmull and Rom's).
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float keen;
    vec2 grid;      // the picture's own size, in pixels
};
layout(binding = 1) uniform sampler2D world;

vec4 weights(float t) {
    float t2 = t * t, t3 = t2 * t, s = 1.0 - t;
    vec4 soft = vec4(s * s * s, 3.0 * t3 - 6.0 * t2 + 4.0, -3.0 * t3 + 3.0 * t2 + 3.0 * t + 1.0, t3) / 6.0;
    vec4 crisp = 0.5 * vec4(-t3 + 2.0 * t2 - t, 3.0 * t3 - 5.0 * t2 + 2.0, -3.0 * t3 + 4.0 * t2 + t, t3 - t2);
    return mix(soft, crisp, keen);
}
void main() {
    vec2 p = qt_TexCoord0 * grid - 0.5, i = floor(p), f = p - i;
    // The two in the middle are always weighed with the same sign, so the graphics card joins them in one
    // reading, taken between them: nine readings for the sixteen.
    vec4 a = weights(f.x), b = weights(f.y), sum = vec4(0.0);
    vec3 wx = vec3(a.x, a.y + a.z, a.w), wy = vec3(b.x, b.y + b.z, b.w);
    vec3 px = i.x + vec3(-0.5, 0.5 + a.z / wx.y, 2.5), py = i.y + vec3(-0.5, 0.5 + b.z / wy.y, 2.5);
    for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++)
        sum += wx[x] * wy[y] * texture(world, clamp(vec2(px[x], py[y]) / grid, vec2(0.0), vec2(1.0)));
    sum.a = clamp(sum.a, 0.0, 1.0);
    fragColor = vec4(clamp(sum.rgb, vec3(0.0), vec3(sum.a)), sum.a) * qt_Opacity;
}
