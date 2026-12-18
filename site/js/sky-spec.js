// The look of the sky, in numbers: one place for every constant the site's sky and the desktop wallpaper share.
// docs/sky-spec.md says what each one means. Change a value here and both should follow.
const SKY = Object.freeze({
  stars: {
    faintest: 3.6, // the faintest magnitude drawn
    radius: (mag) => 0.75 + Math.max(0, 2.4 - mag) * 0.55, // CSS px
    alpha: (mag) => Math.max(0.25, Math.min(1, (3.6 - mag) / 3.6)),
    haloBelowMag: 1.5, haloRadius: 6, haloAlpha: 0.22, // brightest stars get a soft halo, radius in star radii
    colour: [242, 245, 255],
    // scintillation: more air (low altitude), more shimmer; two sines, so it never repeats visibly
    twinkle: (alt) => 0.04 + 0.22 * Math.max(0, 1 - alt * 2.5),
    twinkleSpeed: [0.6, 2.2], twinkleBeat: 0.37,
  },
  lines: {
    nightAlpha: 0.12, hotNight: 0.38, hotDay: 0.2, dayAlpha: 0, width: 0.6,
    endFade: 0.2, // each segment fades to 20% at its stars
    colour: [214, 222, 245],
  },
  mol: {
    // a molecule is drawn as a constellation of its own and is never brighter than one:
    // bonds land at the lines' alpha (0.25 x 0.45 ~= 0.11), atoms at a faint star's (0.45 / 0.32)
    nightAlpha: 0.45, dayAlpha: 0.06, hotAlpha: 0.9,
    // atoms are drawn exactly as faint stars: carbon as a magnitude-4.2 star, other atoms as magnitude 3,
    // with the stars' colour, radius and a twinkle; no rings, no glow, no accent
    bondWidth: 0.5, twinkle: 0.12,
    tremor: 0.35, tremorHz: [0.2, 0.47], // thermal motion: each atom wanders 0.35 px at its own frequency
    breathe: 0.008, turn: 0.0175, turnPeriod: 240 * 2 * Math.PI, // a 0.8% breath, a degree of turn over ~25 min
  },
  milkyWay: { alpha: 0.5, blur: 10, warp: 0.24 },
  dusk: { starsFrom: 0.2, starsFull: 0.9 }, // S.dark at which the bright stars appear and all are out
});
