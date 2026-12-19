import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // ESLint 10 removed the `context.getFilename()` that eslint-plugin-react's
    // version `detect` still calls. Pin the version so `detect` never runs;
    // keep it in step with `react` in package.json.
    settings: { react: { version: "19.3.0" } },
  },
  {
    rules: {
      // Nothing a visitor typed may reach the log: not an address, not a
      // question. console.error/warn/info stay for operational lines (counts,
      // which vendor answered); console.log is how a request body ends up in
      // journald.
      "no-console": ["error", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // Build and check scripts talk to a terminal, not to a server's log.
    files: ["scripts/**"],
    rules: { "no-console": "off" },
  },
  // site/ is the site agent's (checked by scripts/check-assets.mjs); public/ is
  // its staged copy. distro/ is the Nix side: QML and its scripts, checked by
  // .github/workflows/distro.yml, not JavaScript this app runs. guide/ is
  // Virgil, its own package with its own checks (.github/workflows/guide.yml).
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "drizzle/**",
    "site/**",
    "public/**",
    "client/**",
    "browser-check/**",
    "distro/**",
    "guide/**",
  ]),
]);

export default eslintConfig;
