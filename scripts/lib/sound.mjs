// The site's own small player (site/js/music.js) runs on @bitbaum/soundkit, as
// Klangy does. It is a script, not a module the app bundles, so the package is
// made into one file for it here: only what the player calls, 22 KB instead of
// the whole package's 420 KB. A name the package does not have fails the build.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

export async function bundleSound(outfile) {
  const player = readFileSync(join(ROOT, "site/js/music.js"), "utf8");
  const used = [...new Set([...player.matchAll(/\bsk\.([A-Za-z]+)/g)].map((m) => m[1]))].sort();
  await build({
    stdin: {
      contents: `export { ${used.join(", ")} } from "@bitbaum/soundkit";`,
      resolveDir: ROOT,
    },
    banner: {
      js: "/* @bitbaum/soundkit with @bitbaum/listkit, MIT: js/vendor/kits.LICENSE.txt. Made by scripts/lib/sound.mjs. */",
    },
    bundle: true,
    format: "esm",
    minify: true,
    legalComments: "none",
    logLevel: "warning",
    outfile,
  });
}
