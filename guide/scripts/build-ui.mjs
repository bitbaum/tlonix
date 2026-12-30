// Build the window: one script, one stylesheet, the fonts and the World
// previews, into dist/. Fonts come from the paths in TLONIX_GUIDE_FONT_SANS
// and TLONIX_GUIDE_FONT_SERIF (the Nix package passes Inter and Cormorant);
// without them the window falls back to the system's faces.
import { build } from "esbuild";
import { copyFile, cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");
await rm(out, { recursive: true, force: true });
await mkdir(join(out, "fonts"), { recursive: true });
await mkdir(join(out, "worlds"), { recursive: true });

// A checkout of chatkit in place of the released one, to try both together.
const kit = process.env.TLONIX_GUIDE_CHATKIT;
const at = (p) => join(root, "node_modules", p);
const alias = kit && { "@bitbaum/chatkit/styles.css": join(kit, "styles.css"), "@bitbaum/chatkit/react": join(kit, "src/react/index.ts"), "@bitbaum/chatkit": join(kit, "src/index.ts"), react: at("react"), "react-dom": at("react-dom") };

await build({
  ...(alias ? { alias, nodePaths: [join(kit, "../../../../../packages/chatkit/node_modules"), join(kit, "node_modules")] } : {}),
  entryPoints: { app: join(root, "ui/main.tsx"), own: join(root, "ui/own.tsx"), pdf: join(root, "ui/pdf.ts") },
  outdir: out,
  bundle: true,
  minify: true,
  format: "iife",
  target: "chrome110",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".woff2": "file", ".svg": "file" },
  logLevel: "warning",
  legalComments: "none",
  external: ["fonts/*"],
});
await copyFile(join(root, "ui/index.html"), join(out, "index.html"));
// The windows of Loki and OrangeCat, with their icons.
await copyFile(join(root, "ui/own.html"), join(out, "own.html"));
await mkdir(join(out, "icons"), { recursive: true });
for (const id of ["loki", "orangecat"]) await copyFile(join(root, `icons/${id}.svg`), join(out, `icons/${id}.svg`));

// What reads a PDF fetches at the first one (chatkit/pdf): its worker, letters
// and picture decoders. Without the sandbox for a PDF's own programs: none runs.
await mkdir(join(out, "pdfjs"), { recursive: true });
await copyFile(at("pdfjs-dist/legacy/build/pdf.worker.min.mjs"), join(out, "pdfjs/pdf.worker.min.mjs"));
for (const dir of ["wasm", "cmaps", "standard_fonts", "iccs"]) await cp(at(`pdfjs-dist/${dir}`), join(out, "pdfjs", dir), { recursive: true, filter: (p) => !p.includes("quickjs") });

const fonts = { "sans.ttf": process.env.TLONIX_GUIDE_FONT_SANS, "serif-italic.otf": process.env.TLONIX_GUIDE_FONT_SERIF };
for (const [name, src] of Object.entries(fonts)) if (src) await copyFile(src, join(out, "fonts", name));

// The Worlds' preview pictures, from the site's own World folders in this repository.
const worlds = process.env.TLONIX_GUIDE_WORLDS || join(root, "../site/worlds");
for (const id of await readdir(worlds).catch(() => [])) {
  const p = join(worlds, id, "preview.jpg");
  if (await stat(p).catch(() => null)) await copyFile(p, join(out, "worlds", `${id}.jpg`));
}
console.log(`built ${out}`);
