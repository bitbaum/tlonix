// Signed distances (after Inigo Quilez' catalogue, MIT) and the smooth operators that join them.
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// 2-D
float sdCircle(vec2 p, float r) { return length(p) - r; }
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdSegment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// distance to a segment and where along it (0 at a, 1 at b)
vec2 sdSegmentT(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return vec2(length(pa - ba * t), t); }
// a tapered capsule in 2-D: radius ra at a, rb at b
float sdTaper(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 pa = p - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * t) - mix(ra, rb, t); }
// 3-D
float sdSphere(vec3 p, float r) { return length(p) - r; }
float sdBox(vec3 p, vec3 b) { vec3 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0); }
float sdRoundBox(vec3 p, vec3 b, float r) { vec3 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
float sdCylinder(vec3 p, float r, float h) { vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float sdTorus(vec3 p, float R, float r) { return length(vec2(length(p.xz) - R, p.y)) - r; }
float sdEllipsoid(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-6); }
float sdPlane(vec3 p, float h) { return p.y - h; }
// Operators. k is the width of the blend, in the same units as the distances.
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / max(k, 1e-6); return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
// smooth union that also returns the blend factor in y (0: all a, 1: all b), for mixing materials
vec2 sminT(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / max(k, 1e-6), 0.0, 1.0); return vec2(mix(a, b, h) - k * h * (1.0 - h), h); }
float opRound(float d, float r) { return d - r; }
float opShell(float d, float t) { return abs(d) - t; }
// repeat space every c along one axis; returns the folded coordinate, and the cell index through `cell`
float opRep(float x, float c, out float cell) { cell = floor(x / c + 0.5); return x - c * cell; }
float opRep(float x, float c) { return x - c * floor(x / c + 0.5); }
