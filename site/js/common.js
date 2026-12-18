// Everything every page shares: the header, the footer, the section index, reveal on scroll,
// copyable commands, and images that fail quietly. The header and footer are written here once,
// so nine pages cannot drift apart.
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

const REPO = "https://github.com/bitbaum/tlonix";
// The menu: three groups, each item a page, a line, and a small drawn sign.
const GLYPH = {
  worlds: '<circle cx="10" cy="10" r="6.5"/><path d="M3.5 11.5c3-1.6 10-1.6 13 0"/>',
  guide: '<path d="M10 3.5c.6 3.6 2.9 5.9 6.5 6.5-3.6.6-5.9 2.9-6.5 6.5-.6-3.6-2.9-5.9-6.5-6.5 3.6-.6 5.9-2.9 6.5-6.5z"/>',
  hardware: '<rect x="5" y="5" width="10" height="10" rx="1.5"/><path d="M8 2.5v2.5M12 2.5v2.5M8 15v2.5M12 15v2.5M2.5 8H5M2.5 12H5M15 8h2.5M15 12h2.5"/>',
  orbis: '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5c-2.6 2.2-2.6 10.8 0 13M10 3.5c2.6 2.2 2.6 10.8 0 13M3.5 10h13"/>',
  layers: '<path d="M10 3.5 17 7l-7 3.5L3 7zM3 10.5 10 14l7-3.5M3 14l7 3.5 7-3.5"/>',
  paper: '<path d="M5.5 2.5h6l3 3v12h-9zM11.5 2.5v3h3M8 9.5h4.5M8 12.5h4.5"/>',
  manual: '<path d="M4 4.5c2.5-1 4.5-1 6 .5 1.5-1.5 3.5-1.5 6-.5v11c-2.5-1-4.5-1-6 .5-1.5-1.5-3.5-1.5-6-.5zM10 5v11"/>',
  mission: '<path d="M10 17V4M10 4.5h6l-1.5 2.5L16 9.5h-6"/>',
  code: '<path d="M7.5 6 3.5 10l4 4M12.5 6l4 4-4 4"/>',
  road: '<path d="M4 17c0-5 12-3 12-8 0-3-3-5.5-6-5.5"/><circle cx="10" cy="3.5" r="1"/>',
  hand: '<path d="M10 4v12M4 10h12"/>',
};
const MENU = [
  { name: "Explore", items: [
    { href: "worlds.html", label: "Worlds", line: "The real sky, and the lands beneath it", g: "worlds" },
    { href: "guide.html", label: "The guide", line: "Virgil, who changes nothing without your yes", g: "guide" },
    { href: "hardware.html", label: "Hardware", line: "Open machines, a home node, a robot base", g: "hardware" },
    { href: "orbis.html", label: "The Orbis", line: "Machines that check each other's work", g: "orbis" },
  ] },
  { name: "Understand", items: [
    { href: "technology.html", label: "How it works", line: "Layers, generations, the store", g: "layers" },
    { href: "whitepaper.html", label: "White paper", line: "Architecture, trust model, threat model", g: "paper" },
    { href: "manual.html", label: "Manual", line: "Install, keys, configuration, help", g: "manual" },
    { href: "mission.html", label: "Mission", line: "Why, in what order, and who pays", g: "mission" },
  ] },
  { name: "Join", items: [
    { href: REPO, label: "GitHub", line: "Read the code; star it to follow", g: "code" },
    { href: "mission.html#roadmap", label: "Roadmap", line: "What comes next, and what is only an idea", g: "road" },
    { href: `${REPO}/issues`, label: "Contribute", line: "Questions, ideas, bugs", g: "hand" },
  ] },
];
const here = location.pathname.split("/").pop() || "index.html";

// The logo, inline so it takes the page's ink and accent (img/brand/*.svg are the same drawings).
const WORDMARK = `<svg class="wordmark" viewBox="-75 -700 4905 775" fill="currentColor" aria-hidden="true"><path d="M199.0 -605C268.0 -605 281.0 -599 281.0 -544V-81C281.0 -23 266.0 -12 187.0 -12C183.0 -12 183.0 0 187.0 0C224.0 0 269.0 -2 320.0 -2C373.0 -2 417.0 0 454.0 0C457.0 0 457.0 -12 454.0 -12C373.0 -12 361.0 -23 361.0 -81V-542C361.0 -597 372.0 -605 442.0 -605C528.0 -605 571.0 -565 580.0 -461C580.0 -458 591.0 -457 591.0 -461C591.0 -493 596.0 -608 601.0 -650C601.0 -655 590.0 -655 589.0 -650C582.0 -629 559.0 -625 513.0 -625C461.0 -625 413.0 -622 320.0 -622C245.0 -622 176.0 -623 119.0 -625C100.0 -625 64.0 -627 64.0 -647C64.0 -654 52.0 -653 52.0 -647C52.0 -601 43.0 -496 38.0 -461C38.0 -457 50.0 -458 50.0 -460C73.0 -562 116.0 -605 199.0 -605ZM1051.0 -85V-543C1051.0 -600 1062.0 -613 1132.0 -613C1135.0 -613 1135.0 -625 1132.0 -625C1099.0 -625 1058.0 -622 1011.0 -622C965.0 -622 922.0 -625 890.0 -625C887.0 -625 887.0 -613 890.0 -613C960.0 -613 972.0 -601 972.0 -544V-81C972.0 -23 960.0 -12 890.0 -12C887.0 -12 887.0 0 890.0 0H1356.0C1367.0 0 1371.0 -4 1371.0 -15C1371.0 -61 1376.0 -122 1380.0 -161C1380.0 -165 1369.0 -165 1369.0 -162C1352.0 -79 1295.0 -23 1209.0 -23H1124.0C1062.0 -23 1051.0 -32 1051.0 -85ZM1980.0 12C2170.0 12 2331.0 -133 2331.0 -319C2331.0 -480 2212.0 -636 2015.0 -636C1853.0 -636 1663.0 -529 1663.0 -312C1663.0 -136 1788.0 12 1980.0 12ZM2015.0 -10C1861.0 -10 1754.0 -156 1754.0 -347C1754.0 -511 1834.0 -612 1974.0 -612C2137.0 -612 2240.0 -477 2240.0 -291C2240.0 -110 2142.0 -10 2015.0 -10ZM2722.0 -114C2722.0 -45 2696.0 -12 2638.0 -12C2635.0 -12 2635.0 0 2638.0 0L2736.0 -2C2771.0 -2 2800.0 0 2827.0 0C2830.0 0 2830.0 -12 2827.0 -12C2773.0 -12 2748.0 -45 2748.0 -114V-541L3217.0 15C3218.0 16 3228.0 16 3228.0 13V-510C3228.0 -579 3255.0 -613 3310.0 -613C3313.0 -613 3313.0 -625 3310.0 -625C3283.0 -625 3249.0 -622 3216.0 -622C3181.0 -622 3152.0 -625 3125.0 -625C3122.0 -625 3122.0 -613 3125.0 -613C3179.0 -613 3203.0 -579 3203.0 -510V-123L2830.0 -573C2798.0 -612 2799.0 -625 2782.0 -625C2768.0 -625 2740.0 -623 2708.0 -623L2635.0 -625C2632.0 -625 2632.0 -613 2635.0 -613C2662.0 -613 2688.0 -603 2722.0 -569ZM3758.0 -81V-542C3758.0 -599 3769.0 -613 3839.0 -613C3842.0 -613 3842.0 -625 3839.0 -625C3806.0 -625 3766.0 -622 3717.0 -622C3671.0 -622 3629.0 -625 3595.0 -625C3592.0 -625 3592.0 -613 3595.0 -613C3665.0 -613 3678.0 -601 3678.0 -544V-81C3678.0 -23 3665.0 -12 3595.0 -12C3592.0 -12 3592.0 0 3595.0 0C3629.0 0 3671.0 -2 3717.0 -2C3766.0 -2 3805.0 0 3839.0 0C3842.0 0 3842.0 -12 3839.0 -12C3768.0 -12 3758.0 -23 3758.0 -81ZM4515.0 0C4550.0 0 4590.0 -2 4644.0 -2L4743.0 0C4746.0 0 4746.0 -12 4743.0 -12C4691.0 -12 4658.0 -32 4624.0 -83L4456.0 -339L4576.0 -503C4631.0 -578 4684.0 -613 4726.0 -613C4730.0 -613 4730.0 -625 4726.0 -625C4695.0 -625 4679.0 -622 4644.0 -622C4590.0 -622 4563.0 -625 4527.0 -625C4523.0 -625 4523.0 -613 4527.0 -613C4591.0 -613 4598.0 -573 4551.0 -506L4445.0 -355L4302.0 -573C4282.0 -604 4297.0 -613 4339.0 -613C4343.0 -613 4343.0 -625 4339.0 -625C4304.0 -625 4257.0 -622 4202.0 -622C4177.0 -622 4148.0 -625 4123.0 -625C4120.0 -625 4120.0 -613 4123.0 -613C4166.0 -613 4197.0 -593 4233.0 -538L4394.0 -292L4265.0 -116C4213.0 -45 4160.0 -12 4118.0 -12C4114.0 -12 4114.0 0 4118.0 0C4150.0 0 4165.0 -2 4201.0 -2C4255.0 -2 4281.0 0 4318.0 0C4322.0 0 4322.0 -12 4318.0 -12C4254.0 -12 4244.0 -49 4290.0 -114L4405.0 -276L4552.0 -51C4573.0 -20 4557.0 -12 4515.0 -12C4512.0 -12 4512.0 0 4515.0 0Z"/></svg>`;
const MARK = `<svg class="mark" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><path d="M24.07 83.34 L25.25 84.10 L26.52 84.85 L27.81 85.56 L29.12 86.22 L30.45 86.84 L31.79 87.40 L33.16 87.92 L34.53 88.38 L35.92 88.80 L37.32 89.16 L38.73 89.48 L40.14 89.74 L41.56 89.96 L42.98 90.12 L44.41 90.23 L45.83 90.29 L47.25 90.30 L48.66 90.26 L50.07 90.17 L51.47 90.03 L52.87 89.85 L54.25 89.61 L55.61 89.33 L56.97 88.99 L58.30 88.61 L59.62 88.19 L60.92 87.72 L62.20 87.20 L63.45 86.65 L64.68 86.05 L65.89 85.40 L67.06 84.72 L68.21 84.00 L69.33 83.24 L70.42 82.44 L71.48 81.61 L72.50 80.75 L73.49 79.84 L74.45 78.91 L75.36 77.95 L76.24 76.96 L77.08 75.94 L77.89 74.89 L78.65 73.83 L79.37 72.73 L80.05 71.62 L80.68 70.48 L81.28 69.33 L81.83 68.16 L82.33 66.98 L82.80 65.78 L83.22 64.57 L83.59 63.35 L83.92 62.12 L84.20 60.89 L84.44 59.65 L84.63 58.41 L84.78 57.16 L84.88 55.92 L84.94 54.67 L84.95 53.43 L84.92 52.19 L84.85 50.96 L84.73 49.74 L84.56 48.53 L84.36 47.33 L84.11 46.14 L83.82 44.96 L83.49 43.80 L83.12 42.66 L82.71 41.54 L82.26 40.43 L81.78 39.35 L81.25 38.29 L80.70 37.25 L80.10 36.24 L79.48 35.25 L78.82 34.29 L78.12 33.36 L77.40 32.46 L76.65 31.59 L75.87 30.75 L75.07 29.94 L74.23 29.16 L73.38 28.42 L72.50 27.71 L71.60 27.04 L70.68 26.41 L69.74 25.81 L68.79 25.25 L67.82 24.73 L66.83 24.24 L65.84 23.79 L64.83 23.38 L63.81 23.02 L62.78 22.69 L61.75 22.40 L60.71 22.14 L59.67 21.93 L58.62 21.76 L57.58 21.63 L56.53 21.54 L55.49 21.48 L54.45 21.47 L53.42 21.49 L52.40 21.55 L51.38 21.65 L50.37 21.79 L49.37 21.96 L48.39 22.17 L47.42 22.42 L46.46 22.70 L45.52 23.02 L44.60 23.36 L43.69 23.75 L42.81 24.16 L41.95 24.60 L41.11 25.08 L40.29 25.58 L39.50 26.11 L38.73 26.67 L37.99 27.26 L37.28 27.87 L36.59 28.50 L35.94 29.16 L35.31 29.84 L34.72 30.53 L34.16 31.25 L33.62 31.98 L33.13 32.73 L32.66 33.50 L32.23 34.28 L31.83 35.07 L31.47 35.87 L31.14 36.68 L30.85 37.50 L30.60 38.33 L30.38 39.16 L30.19 39.99 L30.05 40.83 L29.94 41.66 L29.86 42.50 L29.83 43.33 L29.83 44.16 L29.86 44.98 L29.94 45.80 L30.05 46.61 L30.19 47.41 L30.37 48.20 L30.59 48.97 L30.85 49.73 L31.14 50.48 L31.46 51.21 L31.82 51.91 L32.22 52.60 L32.64 53.26 L33.11 53.90 L33.61 54.52 L34.14 55.10 L34.70 55.66 L35.30 56.18 L35.93 56.67 L36.60 57.12 L37.29 57.53 L38.02 57.89 L38.78 58.21 L39.57 58.48 L40.39 58.69 L41.24 58.84 L42.12 58.93 L43.03 58.95 L43.96 58.88 L44.92 58.73 L45.89 58.48 L46.89 58.13 L47.90 57.65 L48.95 57.02 L50.04 56.21 L51.30 55.02 L53.23 52.76 L54.97 50.71 L55.44 50.29 L55.81 50.02 L56.11 49.84 L56.36 49.72 L56.59 49.65 L56.80 49.59 L57.00 49.56 L57.19 49.55 L57.39 49.55 L57.59 49.57 L57.79 49.61 L58.00 49.67 L58.21 49.74 L58.42 49.83 L58.64 49.94 L58.86 50.07 L59.08 50.22 L59.30 50.39 L59.52 50.58 L59.73 50.79 L59.94 51.02 L60.15 51.27 L60.34 51.54 L60.53 51.83 L60.70 52.13 L60.87 52.46 L61.02 52.80 L61.16 53.15 L61.28 53.52 L61.39 53.91 L61.48 54.31 L61.56 54.72 L61.62 55.15 L61.66 55.58 L61.68 56.03 L61.68 56.48 L61.66 56.94 L61.61 57.41 L61.55 57.88 L61.47 58.36 L61.36 58.84 L61.23 59.33 L61.08 59.82 L60.91 60.30 L60.71 60.79 L60.49 61.27 L60.25 61.75 L59.99 62.23 L59.70 62.70 L59.39 63.17 L59.06 63.63 L58.71 64.08 L58.33 64.52 L57.93 64.95 L57.51 65.37 L57.07 65.78 L56.61 66.18 L56.13 66.56 L55.63 66.92 L55.11 67.27 L54.57 67.60 L54.01 67.92 L53.44 68.21 L52.85 68.49 L52.25 68.74 L51.62 68.98 L50.99 69.19 L50.34 69.38 L49.68 69.55 L49.01 69.69 L48.33 69.81 L47.64 69.91 L46.94 69.97 L46.23 70.02 L45.51 70.03 L44.79 70.02 L44.06 69.99 L43.33 69.92 L42.60 69.83 L41.87 69.71 L41.13 69.56 L40.40 69.38 L39.67 69.18 L38.94 68.94 L38.22 68.68 L37.50 68.39 L36.79 68.07 L36.08 67.72 L35.38 67.35 L34.70 66.94 L34.02 66.51 L33.36 66.05 L32.71 65.57 L32.07 65.05 L31.45 64.52 L30.84 63.95 L30.26 63.36 L29.69 62.75 L29.14 62.11 L28.61 61.45 L28.10 60.77 L27.61 60.06 L27.15 59.33 L26.71 58.59 L26.30 57.82 L25.91 57.03 L25.55 56.23 L25.22 55.41 L24.92 54.57 L24.64 53.72 L24.39 52.86 L24.18 51.98 L23.99 51.09 L23.84 50.19 L23.72 49.28 L23.63 48.36 L23.57 47.44 L23.55 46.51 L23.56 45.57 L23.60 44.63 L23.68 43.69 L23.79 42.75 L23.94 41.80 L24.12 40.86 L24.33 39.92 L24.58 38.99 L24.87 38.06 L25.19 37.14 L25.54 36.23 L25.93 35.32 L26.35 34.43 L26.80 33.54 L27.29 32.67 L27.81 31.82 L28.36 30.98 L28.95 30.16 L29.57 29.35 L30.22 28.57 L30.89 27.80 L31.60 27.06 L32.34 26.34 L33.10 25.64 L33.90 24.97 L34.72 24.33 L35.56 23.71 L36.43 23.12 L37.32 22.56 L38.24 22.03 L39.18 21.53 L40.14 21.06 L41.12 20.62 L42.12 20.22 L43.13 19.85 L44.16 19.52 L45.21 19.22 L46.27 18.96 L47.34 18.74 L48.42 18.56 L49.52 18.41 L50.62 18.30 L51.72 18.23 L52.84 18.20 L53.96 18.21 L55.08 18.25 L56.20 18.34 L57.32 18.47 L58.44 18.64 L59.56 18.85 L60.68 19.10 L61.78 19.39 L62.89 19.71 L63.98 20.08 L65.06 20.49 L66.13 20.94 L67.18 21.43 L68.23 21.96 L69.25 22.52 L70.26 23.12 L71.31 23.80 L75.93 16.66 L74.75 15.90 L73.48 15.15 L72.19 14.44 L70.88 13.78 L69.55 13.16 L68.21 12.60 L66.84 12.08 L65.47 11.62 L64.08 11.20 L62.68 10.84 L61.27 10.52 L59.86 10.26 L58.44 10.04 L57.02 9.88 L55.59 9.77 L54.17 9.71 L52.75 9.70 L51.34 9.74 L49.93 9.83 L48.53 9.97 L47.13 10.15 L45.75 10.39 L44.39 10.67 L43.03 11.01 L41.70 11.39 L40.38 11.81 L39.08 12.28 L37.80 12.80 L36.55 13.35 L35.32 13.95 L34.11 14.60 L32.94 15.28 L31.79 16.00 L30.67 16.76 L29.58 17.56 L28.52 18.39 L27.50 19.25 L26.51 20.16 L25.55 21.09 L24.64 22.05 L23.76 23.04 L22.92 24.06 L22.11 25.11 L21.35 26.17 L20.63 27.27 L19.95 28.38 L19.32 29.52 L18.72 30.67 L18.17 31.84 L17.67 33.02 L17.20 34.22 L16.78 35.43 L16.41 36.65 L16.08 37.88 L15.80 39.11 L15.56 40.35 L15.37 41.59 L15.22 42.84 L15.12 44.08 L15.06 45.33 L15.05 46.57 L15.08 47.81 L15.15 49.04 L15.27 50.26 L15.44 51.47 L15.64 52.67 L15.89 53.86 L16.18 55.04 L16.51 56.20 L16.88 57.34 L17.29 58.46 L17.74 59.57 L18.22 60.65 L18.75 61.71 L19.30 62.75 L19.90 63.76 L20.52 64.75 L21.18 65.71 L21.88 66.64 L22.60 67.54 L23.35 68.41 L24.13 69.25 L24.93 70.06 L25.77 70.84 L26.62 71.58 L27.50 72.29 L28.40 72.96 L29.32 73.59 L30.26 74.19 L31.21 74.75 L32.18 75.27 L33.17 75.76 L34.16 76.21 L35.17 76.62 L36.19 76.98 L37.22 77.31 L38.25 77.60 L39.29 77.86 L40.33 78.07 L41.38 78.24 L42.42 78.37 L43.47 78.46 L44.51 78.52 L45.55 78.53 L46.58 78.51 L47.60 78.45 L48.62 78.35 L49.63 78.21 L50.63 78.04 L51.61 77.83 L52.58 77.58 L53.54 77.30 L54.48 76.98 L55.40 76.64 L56.31 76.25 L57.19 75.84 L58.05 75.40 L58.89 74.92 L59.71 74.42 L60.50 73.89 L61.27 73.33 L62.01 72.74 L62.72 72.13 L63.41 71.50 L64.06 70.84 L64.69 70.16 L65.28 69.47 L65.84 68.75 L66.38 68.02 L66.87 67.27 L67.34 66.50 L67.77 65.72 L68.17 64.93 L68.53 64.13 L68.86 63.32 L69.15 62.50 L69.40 61.67 L69.62 60.84 L69.81 60.01 L69.95 59.17 L70.06 58.34 L70.14 57.50 L70.17 56.67 L70.17 55.84 L70.14 55.02 L70.06 54.20 L69.95 53.39 L69.81 52.59 L69.63 51.80 L69.41 51.03 L69.15 50.27 L68.86 49.52 L68.54 48.79 L68.18 48.09 L67.78 47.40 L67.36 46.74 L66.89 46.10 L66.39 45.48 L65.86 44.90 L65.30 44.34 L64.70 43.82 L64.07 43.33 L63.40 42.88 L62.71 42.47 L61.98 42.11 L61.22 41.79 L60.43 41.52 L59.61 41.31 L58.76 41.16 L57.88 41.07 L56.97 41.05 L56.04 41.12 L55.08 41.27 L54.11 41.52 L53.11 41.87 L52.10 42.35 L51.05 42.98 L49.96 43.79 L48.70 44.98 L46.77 47.24 L45.03 49.29 L44.56 49.71 L44.19 49.98 L43.89 50.16 L43.64 50.28 L43.41 50.35 L43.20 50.41 L43.00 50.44 L42.81 50.45 L42.61 50.45 L42.41 50.43 L42.21 50.39 L42.00 50.33 L41.79 50.26 L41.58 50.17 L41.36 50.06 L41.14 49.93 L40.92 49.78 L40.70 49.61 L40.48 49.42 L40.27 49.21 L40.06 48.98 L39.85 48.73 L39.66 48.46 L39.47 48.17 L39.30 47.87 L39.13 47.54 L38.98 47.20 L38.84 46.85 L38.72 46.48 L38.61 46.09 L38.52 45.69 L38.44 45.28 L38.38 44.85 L38.34 44.42 L38.32 43.97 L38.32 43.52 L38.34 43.06 L38.39 42.59 L38.45 42.12 L38.53 41.64 L38.64 41.16 L38.77 40.67 L38.92 40.18 L39.09 39.70 L39.29 39.21 L39.51 38.73 L39.75 38.25 L40.01 37.77 L40.30 37.30 L40.61 36.83 L40.94 36.37 L41.29 35.92 L41.67 35.48 L42.07 35.05 L42.49 34.63 L42.93 34.22 L43.39 33.82 L43.87 33.44 L44.37 33.08 L44.89 32.73 L45.43 32.40 L45.99 32.08 L46.56 31.79 L47.15 31.51 L47.75 31.26 L48.38 31.02 L49.01 30.81 L49.66 30.62 L50.32 30.45 L50.99 30.31 L51.67 30.19 L52.36 30.09 L53.06 30.03 L53.77 29.98 L54.49 29.97 L55.21 29.98 L55.94 30.01 L56.67 30.08 L57.40 30.17 L58.13 30.29 L58.87 30.44 L59.60 30.62 L60.33 30.82 L61.06 31.06 L61.78 31.32 L62.50 31.61 L63.21 31.93 L63.92 32.28 L64.62 32.65 L65.30 33.06 L65.98 33.49 L66.64 33.95 L67.29 34.43 L67.93 34.95 L68.55 35.48 L69.16 36.05 L69.74 36.64 L70.31 37.25 L70.86 37.89 L71.39 38.55 L71.90 39.23 L72.39 39.94 L72.85 40.67 L73.29 41.41 L73.70 42.18 L74.09 42.97 L74.45 43.77 L74.78 44.59 L75.08 45.43 L75.36 46.28 L75.61 47.14 L75.82 48.02 L76.01 48.91 L76.16 49.81 L76.28 50.72 L76.37 51.64 L76.43 52.56 L76.45 53.49 L76.44 54.43 L76.40 55.37 L76.32 56.31 L76.21 57.25 L76.06 58.20 L75.88 59.14 L75.67 60.08 L75.42 61.01 L75.13 61.94 L74.81 62.86 L74.46 63.77 L74.07 64.68 L73.65 65.57 L73.20 66.46 L72.71 67.33 L72.19 68.18 L71.64 69.02 L71.05 69.84 L70.43 70.65 L69.78 71.43 L69.11 72.20 L68.40 72.94 L67.66 73.66 L66.90 74.36 L66.10 75.03 L65.28 75.67 L64.44 76.29 L63.57 76.88 L62.68 77.44 L61.76 77.97 L60.82 78.47 L59.86 78.94 L58.88 79.38 L57.88 79.78 L56.87 80.15 L55.84 80.48 L54.79 80.78 L53.73 81.04 L52.66 81.26 L51.58 81.44 L50.48 81.59 L49.38 81.70 L48.28 81.77 L47.16 81.80 L46.04 81.79 L44.92 81.75 L43.80 81.66 L42.68 81.53 L41.56 81.36 L40.44 81.15 L39.32 80.90 L38.22 80.61 L37.11 80.29 L36.02 79.92 L34.94 79.51 L33.87 79.06 L32.82 78.57 L31.77 78.04 L30.75 77.48 L29.74 76.88 L28.69 76.20Z"/><circle cx="26.38" cy="79.77" r="4.25"/><circle cx="73.62" cy="20.23" r="4.25"/><path d="M84.00 9.00 C85.44 15.56 85.44 15.56 92.00 17.00 C85.44 18.44 85.44 18.44 84.00 25.00 C82.56 18.44 82.56 18.44 76.00 17.00 C82.56 15.56 82.56 15.56 84.00 9.00Z" fill="var(--star, currentColor)"/></svg>`;
const PLAYER = `<div class="player mini" data-player hidden>
  <button type="button" class="pl-play" aria-pressed="false"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="pl-name">Music</span></button>
  <button type="button" class="pl-next">next piece</button>
  <p class="pl-credit"></p>
</div>`;

/* ------------------------------------------------------------------ the header, its menu, and the footer */
(function chrome() {
  const cur = (href) => (href === here ? ' aria-current="page"' : "");
  const groups = MENU.map((g, i) => `<div class="mm-col" data-group="${i}"><span class="label">${esc(g.name)}</span><ul>${g.items.map((it) => `<li><a href="${it.href}"${cur(it.href)}><svg class="glyph" viewBox="0 0 20 20" aria-hidden="true">${GLYPH[it.g]}</svg><span><b>${esc(it.label)}</b><small>${esc(it.line)}</small></span></a></li>`).join("")}</ul></div>`).join("");
  document.body.insertAdjacentHTML("afterbegin", `
<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"></div>
<header class="top">
  <div class="wrap">
    <a class="brand" href="index.html"><span class="sr" data-os></span>${MARK}${WORDMARK}</a>
    <nav class="nav" aria-label="Sections">${MENU.map((g, i) => `<button type="button" class="nav-g" data-open="${i}" aria-expanded="false" aria-controls="menu">${esc(g.name)}</button>`).join("")}</nav>
    <button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu"><span class="bars" aria-hidden="true"><i></i><i></i></span><span class="menu-label">Menu</span></button>
  </div>
  <nav class="menu" id="menu" aria-label="All pages" hidden><div class="wrap mm">${groups}</div></nav>
</header>
<nav class="index" aria-label="On this page"></nav>`);
  document.body.insertAdjacentHTML("beforeend", `
<footer>
  <div class="wrap">
    <div class="foot-top">
      <div class="foot-brand"><span class="foot-logo"><span class="emblem" aria-hidden="true"></span>${WORDMARK}</span><p class="foot-line">Every version of you can come back.</p>${PLAYER}</div>
      <nav class="foot-cols" aria-label="Footer">${MENU.map((g) => `<div><span class="label">${esc(g.name)}</span><ul>${g.items.map((it) => `<li><a href="${it.href}">${esc(it.label)}</a></li>`).join("")}</ul></div>`).join("")}</nav>
    </div>
    <div class="foot-small">
      <span>Built on NixOS and KDE Plasma; not affiliated with either.</span>
      <span>Fonts, pictures and music are served from this site · no trackers, no cookies · rev. 2026-12-18</span>
      <span>Drawings and the night sky: made by this page, in your browser. Desktop stills: rendered by the wallpaper's own preview tool.</span>
      <details class="foot-music"><summary>Music: nine recordings, free to share</summary><ul data-music-credits></ul><p>Details in <a href="audio/CREDITS.txt">audio/CREDITS.txt</a>.</p></details>
      <span class="quiet">Privacy is necessary for an open society in the electronic age.</span>
      <span class="quiet">height 0 · 2009-01-03 18:15:05 UTC</span>
    </div>
  </div>
</footer>`);
  window.applyBrandText?.();

  const header = $(".top"), menu = $("#menu"), openers = $$(".menu-btn, .nav-g");
  const setOpen = (open, group) => {
    menu.hidden = !open;
    openers.forEach((b) => b.setAttribute("aria-expanded", String(open && (b.classList.contains("menu-btn") || b.dataset.open === group))));
    $$(".mm-col", menu).forEach((c) => c.classList.toggle("lit", open && c.dataset.group === group));
    document.documentElement.classList.toggle("menu-open", open);
  };
  openers.forEach((b) => b.addEventListener("click", () => {
    const g = b.dataset.open;
    setOpen(menu.hidden || (g != null && b.getAttribute("aria-expanded") !== "true"), g);
  }));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setOpen(false); $(".menu-btn").offsetParent ? $(".menu-btn").focus() : $(".nav-g").focus(); } });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  document.addEventListener("pointerdown", (e) => { if (!menu.hidden && !header.contains(e.target)) setOpen(false); });
})();

/* ------------------------------------------------------------------ small popovers (weather, what is playing): one button, one panel */
$$("[aria-controls].dk-btn, .pl-info").forEach((btn) => {
  const pop = document.getElementById(btn.getAttribute("aria-controls"));
  if (!pop) return;
  const set = (open) => { pop.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", () => set(pop.hidden));
  document.addEventListener("pointerdown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) set(false); });
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { set(false); btn.focus(); } });
});

/* ------------------------------------------------------------------ an image that cannot load steps aside; its frame stays, drawn */
(function quietImages() {
  const fail = (img) => { img.hidden = true; img.parentElement?.classList.add("img-missing"); };
  $$("img").forEach((img) => {
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) fail(img);
    else img.addEventListener("error", () => fail(img), { once: true });
  });
})();

/* ------------------------------------------------------------------ header, progress, section index */
(function scrolling() {
  const header = $(".top"), progress = $(".progress"), index = $(".index");
  const sections = $$("main > section[data-index]");
  index.innerHTML = sections.map((s, i) => `<a href="#${s.id}"><span>${esc(s.dataset.index)}</span>${String(i + 1).padStart(2, "0")}</a>`).join("");
  const firstScreen = $("main > .hero, main > .band-top");
  let ticking = false, lastY = scrollY;
  function onScroll() {
    ticking = false;
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight, edge = (firstScreen?.offsetHeight ?? innerHeight) * 0.7;
    header.classList.toggle("solid", y > edge);
    // the header steps aside while you read down, and returns the moment you look back up
    if (Math.abs(y - lastY) > 6) { header.classList.toggle("away", y > lastY && y > edge && document.documentElement.classList.contains("menu-open") === false); lastY = y; }
    index.classList.toggle("show", y > edge && sections.length > 2);
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  // the side index on wide pages, or the manual's own contents, marks where you are
  const toc = $(".toc");
  const marked = toc ? $$(".prose > section[id]") : sections;
  const links = toc ? $$("a", toc) : $$("a", index);
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && links.forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === `#${e.target.id}` ? "true" : "false"))),
    { rootMargin: "-30% 0px -60% 0px" },
  );
  marked.forEach((s) => io.observe(s));
})();

/* ------------------------------------------------------------------ reveal on scroll; principle lines light one by one */
(function reveal() {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -8% 0px" },
  );
  $$(".reveal").forEach((el) => io.observe(el));
  const lineIO = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("lit", e.isIntersecting)), { rootMargin: "-32% 0px -32% 0px" });
  $$(".line").forEach((el) => lineIO.observe(el));
})();

/* ------------------------------------------------------------------ a command is a control: click (or Enter) copies it */
$$("code.check").forEach((el) => {
  el.tabIndex = 0;
  el.title = "Copy";
  const copy = () => {
    const text = el.textContent.replace(/\s+#.*$/, "").trim(); // the comment after # is for reading, not for pasting
    (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => {
      el.dataset.copied = "";
      setTimeout(() => delete el.dataset.copied, 1600);
    }, () => getSelection().selectAllChildren(el));
  };
  el.addEventListener("click", copy);
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") copy(); });
});

/* ------------------------------------------------------------------ architecture: row ↔ plate (technology) */
(function architecture() {
  const rows = $$(".layers li");
  if (!rows.length) return;
  const light = (n) => $$(".layers li, .arch-fig .plate").forEach((el) => el.classList.toggle("on", el.dataset.layer === n));
  rows.forEach((li) => {
    li.addEventListener("pointerenter", () => light(li.dataset.layer));
    li.addEventListener("focusin", () => light(li.dataset.layer));
  });
  light("4"); // the guide, lit by default
})();

/* ------------------------------------------------------------------ the change loop: one step at a time, only on screen */
(function loop() {
  const fig = $("#loop");
  if (!fig) return;
  const nodes = $$(".node", fig), steps = $$("#loop-steps li"), arc = $(".arc", fig), n = $("#loop-n");
  const C = 785.4;
  let i = 0, timer = null;
  function show(k) {
    nodes.forEach((el, j) => el.classList.toggle("on", j === k));
    steps.forEach((el, j) => el.classList.toggle("on", j === k));
    arc.style.strokeDashoffset = String(C * (1 - (k + 1) / 7));
    n.textContent = k < 5 ? "n" : k === 5 ? "n+1" : "n";
  }
  show(reduceMotion ? 6 : 0);
  if (reduceMotion) { arc.style.strokeDashoffset = "0"; return; }
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting) timer = setInterval(() => show((i = (i + 1) % 7)), 2600);
  }).observe(fig);
  steps.forEach((el, k) => el.addEventListener("pointerenter", () => { i = k; show(k); }));
})();

/* ------------------------------------------------------------------ today's world: a different one each day, the same for everyone that day */
(function todayWorld() {
  const worlds = $$(".world[data-w]"), out = $("#today-world");
  if (!worlds.length || !out) return;
  const d = siteMoment().date, day = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const pick = worlds[(Math.imul(day, 2654435761) >>> 0) % worlds.length];
  pick.classList.add("today");
  out.innerHTML = `If you woke your computer today, it would open onto <a href="#${pick.id}">${esc($(".wname", pick).textContent)}</a>. Tomorrow, somewhere else.`;
  out.hidden = false;
})();
