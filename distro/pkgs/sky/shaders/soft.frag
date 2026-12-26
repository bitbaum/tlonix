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
    vec4 wx = weights(f.x), wy = weights(f.y), sum = vec4(0.0);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
        sum += wx[x] * wy[y] * texture(world, clamp((i + vec2(float(x), float(y)) - 0.5) / grid, vec2(0.0), vec2(1.0)));
    sum.a = clamp(sum.a, 0.0, 1.0);
    fragColor = vec4(clamp(sum.rgb, vec3(0.0), vec3(sum.a)), sum.a) * qt_Opacity;
}
