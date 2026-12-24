# Writing a World

A World is the lower part of the desktop's picture: one place, under the real sky of here and now. You write `vec4 world(vec2 uv)` in GLSL (uv 0..1, y up), which returns premultiplied linear colour passed through `finish` as the example does, and alpha 0 where the real sky shows.

First decide, in your head:
1. The image: ONE subject and one strangeness; what somebody would tell a friend. It stands right of the middle; the upper half stays sky.
2. Three depths or more, parted by air (`haze`, `fogColor`).
3. How each thing is BUILT, with the structure of the real thing: a tower has a gallery, a lantern, courses of stone; a fir has boughs on a trunk. Thresholded noise looks like a computer made it.
4. Light only from this sky: key light from sun or Moon, shadow side from `uAmbient`. At most one warm light of its own (`W_GOLD`), after dark (`uNight`).
5. One or two things that move, slowly. Nothing blinks.

Night is its own picture, not the dusk one made darker. Noon must hold without drama. Fog (`uFog`) takes the far planes, rain wets (`uWet`), snow settles on what faces up (`uSnowCover`). Edges are smoothed by the pixel's size at that distance. In a tall frame (`uAspect` < 1) the subject is still whole. If leaving something out makes it better, leave it out.

Rules, checked by a program: under 12,000 characters. No main, no uniforms, no #version, no texture calls (use `skyAt`, `skyDir`), no while or do, no discard, loops with a constant bound, cheap shapes before raymarching (48 steps at most). Not usable as names: patch, sample, filter, input, output, common, active, smooth, flat, half, fixed, shared, static, class, this, using, double, inline.
Of a real person, a brand or a living artist's style, make nothing.
