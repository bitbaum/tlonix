// The look of the sky, in numbers: one place for every constant the site's sky and the desktop wallpaper share.
// docs/sky-spec.md says what each one means. Change a value here and both should follow.
const SKY = Object.freeze({
  stars: {
    // as the eye sees a dark sky: magnitude 1 and brighter plainly bright, 2 to 3 easily seen, 4 to 5 faint, 6 barely
    radius: (mag) => Math.max(0.7, 2.1 - 0.36 * mag), // CSS px: Sirius 2.6, Vega 2.1, a 3 star 1, 4 and fainter 0.7
    alpha: (mag) => Math.max(0.15, Math.min(1, 1 - (mag - 1) * 0.155)), // 1 at mag 1; 0.69 at 3; 0.38 at 5; 0.15 at 6.5
    pointFrom: 4.5, // fainter than this, a star is one whole device pixel
    // twilight: a star appears once the sky's darkness (0 to 1) passes this, fading in over `fade`: the brightest first
    appear: (mag) => Math.min(0.9, Math.max(0.02, 0.08 + 0.12 * mag)), fade: 0.08,
    haloBelowMag: 1.5, haloRadius: 4.5, haloAlpha: 0.35, // the brightest get a small soft halo in their own colour
    colour: [242, 245, 255],
    // scintillation: more air (low altitude), more shimmer; two sines, so it never repeats visibly
    twinkle: (alt) => 0.04 + 0.22 * Math.max(0, 1 - alt * 2.5),
    twinkleSpeed: [0.6, 2.2], twinkleBeat: 0.37,
  },
  lines: {
    nightAlpha: 0.16, hotNight: 0.55, hotDay: 0.28, dayAlpha: 0, width: 0.7,
    endFade: 0.2, // each segment fades to 20% at its stars
    colour: [214, 222, 245],
  },
  mol: {
    // atoms keep the star curve they were tuned with, so the molecules stay quieter than the figures
    atomRadius: (mag) => 0.75 + Math.max(0, 2.4 - mag) * 0.55,
    atomAlpha: (mag) => Math.max(0.25, Math.min(1, (3.6 - mag) / 3.6)),
    // in the sky a molecule is a constellation of its own: bonds are the figures' lines (same width, colour and
    // alpha, hot when pointed at), atoms are stars of a figure's brightness, by element.
    skyMag: (el) => (el === "C" ? 2.2 : el === "P" || el === "S" || el === "Cl" || el === "Br" ? 1.5 : 1.8),
    nightAlpha: 0.55, dayAlpha: 0.08, hotAlpha: 0.95, // the margins' faint ones (molecules.js, below the sky)
    // atoms are drawn exactly as faint stars: carbon as a magnitude-4.2 star, other atoms as magnitude 3,
    // phosphorus, sulphur, chlorine and bromine as 2.6; the stars' colour, radius and a twinkle; no rings, no glow, no accent
    bondWidth: 0.65, bondAlpha: 0.34, twinkle: 0.12,
    small: 1.35, smallExt: 6, // one that reaches less than 6 bonds from its middle is drawn a third larger, or it is a speck
    lineGain: 1.6, // its bonds against the figures' lines: they are short, and it is the bonds that say what it is
    apart: 44, // px kept free between two of them, the names included
    nameAlpha: 0.42, // its name under it, always, as quiet as the figure (the wallpaper: Molecules.qml, nameAlpha)
    tremor: 0.35, // thermal motion: each atom wanders 0.35 px at its own frequency
    // in three dimensions: one turn in 2.5 to 5.5 minutes about an axis that wanders; the near side a little larger
    // (perspective) and the far side a little dimmer (depthDim)
    turnSeconds: [150, 330], perspective: 0.12, depthDim: 0.45,
    // coming and going: a visit lasts 2.5 to 7 minutes, fading in and out over its first and last 14%,
    // drifting 18-45% of the free width; then 15 to 75 s of empty sky in that lane; never more than two at once
    visitSeconds: [150, 420], fade: 0.14, travel: [0.18, 0.45], gapSeconds: [15, 75], atOnce: 2,
    firstOdds: [1, 0.3], // the chance that the first, and a second, is already there when the page opens
    marginOdds: 0.75, // the chance that a margin slot (beside a section, in the footer) holds one
  },
  milkyWay: { alpha: 0.5, blur: 10, warp: 0.24 },
  dusk: { starsFrom: 0.2, starsFull: 0.9 }, // S.dark at which the bright stars appear and all are out
});
