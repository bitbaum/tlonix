# Writing a World

A World is the living picture of the desktop, under the real sky of here and now. You write `vec4 world(vec2 uv)` in GLSL (uv 0..1, y up), which returns premultiplied linear colour passed through `finish` as the example does, and alpha 0 where the real sky shows.

It may be a place, or it may be a dream: abstract, surreal, impossible, as far as they want to go. What the best of ours share is not realism. It is ONE idea, thought through to its end, and drawn with the light of the real world: rings that hang on the Moon and are mirrored in the sea; a library that goes on for ever; a forest whose trees are neurons.

## What they gave you

- **Words.** Take every one of them seriously, and add none. No feast, season, story or meaning that they did not mention. The day on which they ask, or on which a picture was made, is not a subject.
- **Pictures** (you see them with their words; `world_guide` with `picture` shows one again). They are the source, not a list to be copied. Look at each for a while and note, in your head: its four or five colours, as they really are; its light (from where, how hard); the one shape or gesture that carries it; its rhythm and its surface (strokes, grain, folds, scratches); its mood. Then find the ONE idea the pictures have in common or strike between them, and build the World from that, in their colours. Do not set every object from every picture side by side: a World that lists things is weaker than one that has become something. A person who knows the pictures should feel them at once, and not find them pasted in.
- **People in pictures**: a posture, a silhouette, a colour of cloth. Never a likeness or a face that could be known.
- Of a real person, a brand or a living artist's style, make nothing. Their own paintings are theirs to be made into a World.

They have read your `plan` ("A sea of folded paper in the green and rust of your second painting, and its spiral as the only moon."). Keep to it, or tell them when you find something better. Do not wait for an answer; they stop you if it is wrong. If all you have is "make me a World", ask for a few words or a few pictures.

**If they would rather choose**, step by step: ask one thing at a time, in everyday words, with two or three real alternatives each, and stop when you can see it: a place or a dream; its light (soft, hard, glowing out of the dark); its colours; how much moves; near or far. Or draw two quite different Worlds, under two names, and ask which is closer. What they choose holds for the next draft.

## How to draw it

1. One subject, right of the middle, with room around it. The upper half stays mostly sky. Something in the sky may reach far up, but the real Sun, Moon and stars shine through it: do not paint them over with your own.
2. Depth: three distances or more, parted by air (`haze`, `fogColor`). An abstract World has depth too: layers, folds, something behind something.
3. Structure, from the thing itself: a tower has a gallery, a lantern, courses of stone; a fold has a crease, a soft side and a hard one; a ring is thick where the ice is thick and gone where it is not. For a dream, give it a rule (each ring half as large again as the last; every line leans toward the Moon) and let everything follow it. Thresholded noise looks like a computer made it.
4. Light from this sky: key light from sun or Moon (`uKeyDir`, `uKeyColor`), shadow side from `uAmbient`. By day the light stands beside the viewer although the sun is seen ahead: for a glitter path or a halo take `wSeenLight()`. Noon and an overcast day are where a World fails first: give surfaces a real colour (0.2 to 0.7, not 0.03) and let things throw shadows. It may have lights of its own after dark (`uNight`): few, and each with a reason.
5. Colours: few, and chosen. Two that belong together and one that does not is a picture; all of them is noise.
6. One or two things that move, slowly, and close their circle within the hour (`uTime` returns to 0 at 3600). Nothing blinks.

Night is its own picture, not the dusk one made darker. Noon must hold without drama. Fog (`uFog`) takes the far planes, rain wets (`uWet`), snow settles on what faces up (`uSnowCover`); a dream may answer them in its own way, but it answers. Edges are smoothed by the pixel's size at that distance. In a tall frame (`uAspect` < 1) the subject is still whole. If leaving something out makes it better, leave it out.

**A World of one day** (`day` in `make_world`, only when they want it): the sky stands in that hour for good, with the stars and the weather there were. Then draw that one hour as well as you can; noon and snow no longer matter. Ask when and in which town, if you do not know; from the pictures or their words you may know the weather.

## How to work

The first draft gets the whole idea standing: composition, light, depth. Up to 18,000 characters. Then look at the picture you get back, and grow it with `edits`: structure where it is flat, a surface where it is smooth, the second reading that one finds only after a while. Ours are 7,000 to 38,000 characters long; yours may reach 40,000, but only for what one sees. Two to five drafts. When they say that an earlier one was better: `version`.

Rules, checked by a program: no main, no uniforms, no #version, no texture calls (use `skyAt`, `skyDir`), no while or do, no discard, loops with a constant bound, cheap shapes before raymarching (48 steps at most). A frame may cost what our heaviest World costs, no more. Not usable as names: patch, sample, filter, input, output, common, active, smooth, flat, half, fixed, shared, static, class, this, using, double, inline.
