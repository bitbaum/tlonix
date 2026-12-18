.pragma library
// Bright stars (J2000: RA deg, Dec deg, magnitude) and constellation figures.
// Placed by real alt/az for the viewer's place and sidereal time, so the sky
// on the desktop is the sky outside.
var STARS = {
    // Orion
    betelgeuse: [88.79, 7.41, 0.5], rigel: [78.63, -8.20, 0.1], bellatrix: [81.28, 6.35, 1.6],
    saiph: [86.94, -9.67, 2.1], alnitak: [85.19, -1.94, 1.8], alnilam: [84.05, -1.20, 1.7],
    mintaka: [83.00, -0.30, 2.2], meissa: [83.78, 9.93, 3.4],
    // Taurus
    aldebaran: [68.98, 16.51, 0.9], elnath: [81.57, 28.61, 1.7], alcyone: [56.87, 24.11, 2.9],
    zetatau: [84.41, 21.14, 3.0], ain: [67.15, 19.18, 3.5], gammatau: [64.95, 15.63, 3.6],
    // Gemini
    castor: [113.65, 31.89, 1.6], pollux: [116.33, 28.03, 1.1], alhena: [99.43, 16.40, 1.9],
    mebsuta: [100.98, 25.13, 3.0], wasat: [110.03, 21.98, 3.5], tejat: [95.74, 22.51, 2.9],
    // Auriga
    capella: [79.17, 46.00, 0.1], menkalinan: [89.88, 44.95, 1.9], mahasim: [89.93, 37.21, 2.6],
    hassaleh: [74.25, 33.17, 2.7], epsaur: [75.49, 43.82, 3.0],
    // Canis Major / Minor
    sirius: [101.29, -16.72, -1.46], mirzam: [95.67, -17.96, 2.0], adhara: [104.66, -28.97, 1.5],
    wezen: [107.10, -26.39, 1.8], aludra: [111.02, -29.30, 2.4], procyon: [114.83, 5.22, 0.4],
    gomeisa: [111.79, 8.29, 2.9],
    // Cassiopeia, Perseus
    caph: [2.29, 59.15, 2.3], schedar: [10.13, 56.54, 2.2], gammacas: [14.18, 60.72, 2.2],
    ruchbah: [21.45, 60.24, 2.7], segin: [28.60, 63.67, 3.4], mirfak: [51.08, 49.86, 1.8],
    algol: [47.04, 40.96, 2.1],
    // Andromeda, Pegasus
    alpheratz: [2.10, 29.09, 2.1], mirach: [17.43, 35.62, 2.1], almach: [30.97, 42.33, 2.1],
    markab: [346.19, 15.21, 2.5], scheat: [345.94, 28.08, 2.4], algenib: [3.31, 15.18, 2.8],
    // Ursa Major, Polaris
    dubhe: [165.93, 61.75, 1.8], merak: [165.46, 56.38, 2.4], phecda: [178.46, 53.69, 2.4],
    megrez: [183.86, 57.03, 3.3], alioth: [193.51, 55.96, 1.8], mizar: [200.98, 54.93, 2.2],
    alkaid: [206.89, 49.31, 1.9], polaris: [37.95, 89.26, 2.0],
    // Summer triangle, Cygnus
    deneb: [310.36, 45.28, 1.25], sadr: [305.56, 40.26, 2.2], albireo: [292.68, 27.96, 3.1],
    gienah: [311.55, 33.97, 2.5], deltacyg: [296.24, 45.13, 2.9], vega: [279.23, 38.78, 0.03],
    altair: [297.70, 8.87, 0.8],
    // Leo
    regulus: [152.09, 11.97, 1.4], algieba: [154.99, 19.84, 2.0], denebola: [177.26, 14.57, 2.1],
    // Boötes, Virgo, Scorpius (for other seasons)
    arcturus: [213.92, 19.18, -0.05], spica: [201.30, -11.16, 1.0], antares: [247.35, -26.43, 1.0],
};
var LINES = [
    ["betelgeuse", "meissa"], ["meissa", "bellatrix"], ["betelgeuse", "alnitak"], ["bellatrix", "mintaka"],
    ["mintaka", "alnilam"], ["alnilam", "alnitak"], ["alnitak", "saiph"], ["mintaka", "rigel"],
    ["aldebaran", "zetatau"], ["ain", "elnath"], ["gammatau", "aldebaran"], ["gammatau", "ain"],
    ["castor", "mebsuta"], ["mebsuta", "tejat"], ["pollux", "wasat"], ["wasat", "alhena"], ["castor", "pollux"],
    ["capella", "menkalinan"], ["menkalinan", "mahasim"], ["mahasim", "elnath"], ["elnath", "hassaleh"],
    ["hassaleh", "epsaur"], ["epsaur", "capella"],
    ["sirius", "mirzam"], ["sirius", "wezen"], ["wezen", "adhara"], ["wezen", "aludra"], ["procyon", "gomeisa"],
    ["caph", "schedar"], ["schedar", "gammacas"], ["gammacas", "ruchbah"], ["ruchbah", "segin"], ["mirfak", "algol"],
    ["markab", "scheat"], ["scheat", "alpheratz"], ["alpheratz", "algenib"], ["algenib", "markab"],
    ["alpheratz", "mirach"], ["mirach", "almach"],
    ["dubhe", "merak"], ["merak", "phecda"], ["phecda", "megrez"], ["megrez", "dubhe"], ["megrez", "alioth"],
    ["alioth", "mizar"], ["mizar", "alkaid"],
    ["deneb", "sadr"], ["sadr", "albireo"], ["gienah", "sadr"], ["sadr", "deltacyg"],
    ["regulus", "algieba"], ["regulus", "denebola"],
];

// Equatorial -> horizontal. lstDeg: local sidereal time in degrees.
function altaz(raDeg, decDeg, latDeg, lstDeg) {
    var d2r = Math.PI / 180;
    var H = (lstDeg - raDeg) * d2r, dec = decDeg * d2r, lat = latDeg * d2r;
    var alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    var y = -Math.sin(H) * Math.cos(dec);
    var x = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H);
    var az = Math.atan2(y, x) / d2r;             // from north, east positive
    return [alt / d2r, (az + 360) % 360];
}

// A point on the galactic equator (b = 0) at longitude l, in RA/Dec degrees.
function galactic(lDeg) {
    var d2r = Math.PI / 180, raN = 192.85948, decN = 27.12825 * d2r, lN = 122.93192;
    var dl = (lN - lDeg) * d2r;
    var dec = Math.asin(Math.cos(decN) * Math.cos(dl));
    var ra = raN + Math.atan2(Math.sin(dl), -Math.sin(decN) * Math.cos(dl)) / d2r;
    return [(ra + 360) % 360, dec / d2r];
}
