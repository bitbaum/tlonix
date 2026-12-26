// Colour. A World computes in linear light and hands back display sRGB. The same 2.2 curve is used
// both ways, so a sky pixel that is read, reflected whole and written back comes out unchanged.
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toSRGB(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// the brand's two lights, linear: moon gold #E8C07A and cool phosphor #7FE0D0
const vec3 W_GOLD = vec3(0.807, 0.527, 0.195);
const vec3 W_PHOSPHOR = vec3(0.212, 0.745, 0.631);
// One layer on another: a over b, colours not premultiplied, coverage in w.
vec4 wOver(vec4 a, vec4 b) { float k = a.a + b.a * (1.0 - a.a); return vec4((a.rgb * a.a + b.rgb * b.a * (1.0 - a.a)) / max(k, 1e-4), k); }
