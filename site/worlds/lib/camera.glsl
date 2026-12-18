// The standard camera: a shift lens. The horizon is a straight line at uHorizon and verticals stay
// vertical (no keystoning), so a World lines up with the host's sky at any aspect ratio.
// View space: x right, y up, z into the screen; the eye is at the origin unless the World moves it.
vec3 camRay(vec2 uv) {
    return normalize(vec3((uv.x - 0.5) * 2.0 * uAspect * uFov, (uv.y - uHorizon) * 2.0 * uFov, 1.0));
}
// The inverse: where in the frame a direction lands. z is positive when it is in front of the eye.
vec3 camProject(vec3 d) {
    float z = max(d.z, 1e-4);
    return vec3(0.5 + d.x / z / (2.0 * uAspect * uFov), uHorizon + d.y / z / (2.0 * uFov), d.z);
}
// Distance along the ray to the horizontal plane y = h (eye at `ro`); negative when it is missed.
float planeHit(vec3 ro, vec3 rd, float h) {
    float t = (h - ro.y) / rd.y;
    return abs(rd.y) < 1e-6 ? -1.0 : t;
}
// How large one pixel is, in world units, at distance t along a ray: for filtering detail by distance.
float pixelCone(float t) { return t * 2.0 * uFov / uResolution.y; }
