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
    nightAlpha: 0.21, hotNight: 0.55, hotDay: 0.28, dayAlpha: 0, width: 0.7,
    endFade: 0.2, // each segment fades to 20% at its stars
    colour: [214, 222, 245],
  },
  mol: {
    // a molecule is a constellation of its own (molecules.js; the wallpaper: Molecules.qml): bonds are the figures'
    // lines (same width, colour and alpha, hot when pointed at), atoms are stars of a figure's brightness, by element
    mag: (el) => (el === "C" ? 2.2 : el === "P" || el === "S" || el === "Cl" || el === "Br" ? 1.5 : 1.8),
    lineGain: 1.1, // its bonds against the figures' lines: they are short, and it is the bonds that say what it is
    unit: [22, 34], unitLeast: 13, // a bond in px, by the window's size; one that would be drawn smaller waits for a larger window
    sizes: [1, 0.8, 0.65], // tried one after the other: a smaller gap takes a smaller figure
    tilt: 0.6, // radians: how far from upright it may stand
    clear: 16, // px kept free all round it, of figures, planets, the Moon and words: it never overlaps one
    tries: 160, // how many places are looked at for the widest gap
    staySeconds: [600, 1200], fadeSeconds: 12, gapSeconds: [60, 180], // it stays 10 to 20 minutes, one at a time
  },
  milkyWay: { alpha: 0.5, blur: 10, warp: 0.24 },
  dusk: { starsFrom: 0.2, starsFull: 0.9 }, // S.dark at which the bright stars appear and all are out
});
